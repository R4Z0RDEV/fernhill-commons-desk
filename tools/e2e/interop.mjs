// End-to-end interoperability check in real headless Chrome, for the MVP spec's
// section 6 checks, on two local origins:
//   Commons Desk      http://127.0.0.1:8080/   (served by the reference serve_site.mjs)
//   Neighbor Exchange http://localhost:8081/   (served by the reference serve_site.mjs)
//   scripted router   http://127.0.0.1:8791/v1 (OpenAI-compatible, CORS, for the BYOK path)
//
// Chrome can reach loopback only: every other host resolves to nothing and goes to a
// closed proxy port (see chrome_launcher.mjs), so a pass also shows that the sites need
// no CDN, font host or other third party, and that the keyless path works offline.
//
//   node tools/e2e/interop.mjs [--chrome <path>] [--out <folder>] [--screenshots <folder>]
//
// It writes a report (report.json, summary.txt) and the servers' and router's request
// logs to --out (default: a new temp folder). Exit 0 when every case passed, 1 when one
// failed, 2 when it could not start.
//
// cdp_client.mjs and chrome_launcher.mjs are copied unchanged from the agentic-web
// repository's tests/linking/chrome/ (Apache-2.0).
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { CdpClient } from "./cdp_client.mjs";
import { ChromeLauncher } from "./chrome_launcher.mjs";
import { SITES, VENDOR } from "../sites.mjs";

const A = "http://127.0.0.1:8080";
const B = "http://localhost:8081";
const ROUTER_PORT = 8791;
const ROUTER = `http://127.0.0.1:${ROUTER_PORT}/v1`;
const DEVTOOLS_PORT = 9792;
const KEY = "sk-test-not-a-real-key-e2e";
const VISITOR_MODEL = "visitor/test-model";
const PRIVATE = { neighborhood: "Eastside", firstName: "Zephyrine", phone: "555-0177" };
const COOKIE = "nsweb_byok_profiles_v1";

/**
 * A scripted OpenAI-compatible router. It records each request's origin, whether it
 * carried the expected key, the model, the tools offered and who asked, never the key.
 *
 * Script: a caller that is offered the partner tool calls it; a partner that is offered
 * the exchange's shared read calls it; after a tool result, each answers with a marker and
 * the start of that result, so the final answer shows the whole chain.
 */
class ScriptedRouter {
  constructor(logFile) {
    this.logFile = logFile;
    this.requests = [];
    this.server = http.createServer(this.handle.bind(this));
  }

  async start() {
    this.server.listen(ROUTER_PORT, "127.0.0.1");
    await new Promise((resolve) => this.server.once("listening", resolve));
  }

  async stop() {
    await new Promise((resolve) => this.server.close(resolve));
    await writeFile(this.logFile, this.requests.map((request) => JSON.stringify(request)).join("\n") + "\n");
  }

  cors(request, response) {
    response.setHeader("Access-Control-Allow-Origin", request.headers.origin || "*");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "content-type, authorization");
  }

  handle(request, response) {
    this.cors(request, response);
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    if (request.method === "GET" && request.url === "/v1/models") {
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ data: [{ id: VISITOR_MODEL }] }));
      return;
    }
    if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
      response.writeHead(404).end();
      return;
    }
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const payload = JSON.parse(body);
      const tools = (payload.tools || []).map((tool) => tool.function.name);
      const last = payload.messages.at(-1);
      const who = tools.includes("website_find_volunteer_help") ? "partner" : "caller";
      this.requests.push({
        time: Date.now(),
        origin: request.headers.origin || null,
        keyMatches: request.headers.authorization === `Bearer ${KEY}`,
        authorizationSent: request.headers.authorization !== undefined,
        model: payload.model,
        who: who,
        tools: tools,
        lastRole: last.role,
        bodyHasPrivateValues: [PRIVATE.firstName, PRIVATE.phone, "demo-customer-token-123"].some((value) => body.includes(value)),
        bodyHasKey: body.includes(KEY),
      });
      let reply;
      if (last.role === "tool") {
        reply = { content: `${who.toUpperCase()}_FINAL: ${String(last.content).slice(0, 240)}` };
      } else if (who === "caller" && tools.includes("fernhill_neighbor_exchange") && /TWICE/.test(String(last.content))) {
        reply = { tools: [
          { tool: "fernhill_neighbor_exchange", args: { request: "Volunteer ride on Monday?" } },
          { tool: "fernhill_neighbor_exchange", args: { request: "Volunteer ride on Tuesday?" } },
        ] };
      } else if (who === "caller" && tools.includes("fernhill_neighbor_exchange")) {
        reply = { tool: "fernhill_neighbor_exchange", args: { request: "Volunteer ride on Monday with a Vietnamese speaker?" } };
      } else if (who === "partner") {
        reply = { tool: "website_find_volunteer_help", args: { query: "ride on Monday, Vietnamese speaker", day: "mon" } };
      } else {
        reply = { content: "NO_SCRIPT" };
      }
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      const send = (chunk) => response.write(`data: ${JSON.stringify({ model: "scripted-router", ...chunk })}\n\n`);
      if (reply.tool || reply.tools) {
        (reply.tools || [reply]).forEach((entry, index) => {
          send({ choices: [{ index: 0, delta: { tool_calls: [{ index, id: `call_${this.requests.length}_${index}`, type: "function", function: { name: entry.tool, arguments: JSON.stringify(entry.args) } }] }, finish_reason: null }] });
        });
        send({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] });
      } else {
        send({ choices: [{ index: 0, delta: { content: reply.content }, finish_reason: "stop" }] });
      }
      response.end("data: [DONE]\n\n");
    });
  }
}

/**
 * Drives one browser tab over CDP.
 */
class Tab {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.problems = [];
    cdp.onEvent((event) => {
      if (event.sessionId !== sessionId) {
        return;
      }
      if (event.method === "Runtime.exceptionThrown") {
        this.problems.push(`exception: ${event.params.exceptionDetails?.exception?.description || event.params.exceptionDetails?.text}`);
      } else if (event.method === "Log.entryAdded" && ["error"].includes(event.params.entry.level)) {
        this.problems.push(`log ${event.params.entry.source}: ${event.params.entry.text} ${event.params.entry.url || ""}`.trim());
      } else if (event.method === "Runtime.consoleAPICalled" && event.params.type === "error") {
        this.problems.push(`console.error: ${event.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ")}`);
      }
    });
  }

  static async open(cdp) {
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const tab = new Tab(cdp, sessionId);
    for (const domain of ["Page", "Runtime", "Log"]) {
      await cdp.send(`${domain}.enable`, {}, sessionId);
    }
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "window.__cspViolations = []; document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(e.violatedDirective + ' ' + e.blockedURI));",
    }, sessionId);
    return tab;
  }

  async eval(expression) {
    return this.cdp.evaluate(this.sessionId, expression);
  }

  /**
   * Serve replacement bodies for some URLs while fn runs (CDP Fetch interception on this
   * page's requests), with the CORS header a real host would send.
   *
   * :param overrides: URL → body.
   * :param fn: The async work to run.
   */
  async withResponses(overrides, fn) {
    const handler = (event) => {
      if (event.method !== "Fetch.requestPaused" || event.sessionId !== this.sessionId) {
        return;
      }
      const url = event.params.request.url.split("?")[0];
      const body = overrides[url];
      if (body === undefined) {
        void this.cdp.send("Fetch.continueRequest", { requestId: event.params.requestId }, this.sessionId).catch(() => {});
        return;
      }
      void this.cdp.send("Fetch.fulfillRequest", {
        requestId: event.params.requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }, { name: "Cache-Control", value: "no-store" }],
        body: Buffer.from(body).toString("base64"),
      }, this.sessionId).catch(() => {});
    };
    this.cdp.onEvent(handler);
    await this.cdp.send("Fetch.enable", { patterns: Object.keys(overrides).map((url) => ({ urlPattern: `${url}*` })) }, this.sessionId);
    try {
      return await fn();
    } finally {
      await this.cdp.send("Fetch.disable", {}, this.sessionId).catch(() => {});
      this.cdp.offEvent(handler);
    }
  }

  async goto(url) {
    this.problems = [];
    await this.cdp.send("Page.navigate", { url }, this.sessionId);
    await this.until(`document.readyState === "complete"`, 20000);
  }

  async until(expression, timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await this.eval(expression)) {
          return true;
        }
      } catch {
        // The page may be navigating.
      }
      await sleep(150);
    }
    throw new Error(`Timed out waiting for: ${expression}`);
  }

  /**
   * Send a chat message and run the turn, answering each consent card with `decision`.
   *
   * :return: {cards: [card text], consentAt: [times], answer: final bot text}
   */
  async chat(message, decision, dialogDecision = null) {
    await this.until(`!!document.querySelector("#ns-send") && document.querySelector(".ns-inputbar")?.dataset.turnActive !== "true"`);
    const before = await this.eval(`document.querySelectorAll("#ns-msgs .ns-msg.bot").length`);
    await this.eval(`{ const input = document.querySelector("#ns-input"); input.value = ${JSON.stringify(message)}; document.querySelector("#ns-send").click(); "sent"; }`);
    const cards = [];
    const consentAt = [];
    const dialogs = [];
    let sawActive = false;
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      const state = JSON.parse(await this.eval(`JSON.stringify({
        turn: document.querySelector(".ns-inputbar")?.dataset.turnActive || null,
        consent: document.querySelector(".ns-consent:not(.ns-action-window) .ns-consent-actions")?.closest(".ns-consent")?.innerText || null,
        dialog: document.querySelector("dialog[open]")?.innerText || null,
      })`));
      sawActive ||= state.turn === "true";
      if (state.consent) {
        cards.push(state.consent);
        consentAt.push(Date.now());
        await this.eval(`{ let done = false; for (const b of document.querySelectorAll(".ns-consent:not(.ns-action-window) .ns-consent-actions button")) { if (!done && b.dataset.d === ${JSON.stringify(decision)}) { b.click(); done = true; } } done; }`);
      } else if (state.dialog) {
        if (!dialogDecision) {
          throw new Error(`Unexpected dialog: ${state.dialog}`);
        }
        dialogs.push(state.dialog);
        await this.eval(`{ const d = document.querySelector("dialog[open]"); const b = ${JSON.stringify(dialogDecision)} === "confirm" ? d.querySelector("button:not(.assistant-decline)") : d.querySelector("button.assistant-decline"); b.click(); true; }`);
      } else if (sawActive && state.turn === "false") {
        break;
      }
      await sleep(120);
    }
    await this.until(`document.querySelectorAll("#ns-msgs .ns-msg.bot").length > ${before}`, 10000).catch(() => {});
    const answer = await this.eval(`[...document.querySelectorAll("#ns-msgs .ns-msg.bot")].at(-1)?.innerText || ""`);
    return { cards, consentAt, dialogs, answer };
  }

  async trace() {
    return JSON.parse(await this.eval(`JSON.stringify(window.__nsweb.trace.events)`));
  }

  async screenshot(file) {
    const { data } = await this.cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }, this.sessionId);
    await writeFile(file, Buffer.from(data, "base64"));
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function portFree(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect(port, host);
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(true));
  });
}

async function readLog(file) {
  try {
    return (await readFile(file, "utf8")).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

/**
 * The checks, with a report.
 */
class Interop {
  constructor(options) {
    this.options = options;
    this.results = [];
    this.children = [];
  }

  check(id, name, ok, detail = "") {
    this.results.push({ id, name, ok: !!ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"} ${id} ${name}${detail ? ` — ${detail}` : ""}`);
  }

  async startServers() {
    for (const [key, site] of Object.entries(SITES)) {
      if (!await portFree(site.local.port, "127.0.0.1")) {
        throw new Error(`Port ${site.local.port} is in use. Stop the other server first.`);
      }
      const child = spawn(process.execPath, [
        path.join(VENDOR, "scripts", "serve_site.mjs"), site.dir,
        "--host", site.local.host, "--port", String(site.local.port), "--open-as", site.local.openAs,
        "--log", path.join(this.options.out, `${key}.requests.jsonl`),
      ], { stdio: "ignore" });
      this.children.push(child);
    }
    for (const base of [A, B]) {
      const deadline = Date.now() + 10000;
      for (;;) {
        try {
          if ((await fetch(`${base}/agent-manifest.json`)).ok) {
            break;
          }
        } catch {
          // Not up yet.
        }
        if (Date.now() > deadline) {
          throw new Error(`${base} did not start.`);
        }
        await sleep(150);
      }
    }
  }

  log(key) {
    return readLog(path.join(this.options.out, `${key}.requests.jsonl`));
  }

  async run() {
    await mkdir(this.options.out, { recursive: true });
    await this.startServers();
    this.router = new ScriptedRouter(path.join(this.options.out, "router.requests.jsonl"));
    await this.router.start();
    const binary = ChromeLauncher.locate(this.options.chrome);
    if (!binary) {
      throw new Error("Chrome not found. Pass --chrome <path> or set CHROME.");
    }
    this.profile = await mkdtemp(path.join(os.tmpdir(), "fernhill-e2e-profile-"));
    this.chrome = new ChromeLauncher(binary, DEVTOOLS_PORT, this.profile, path.join(this.options.out, "chrome.log"));
    await this.chrome.start();
    this.cdp = await CdpClient.connect(DEVTOOLS_PORT);
    const tab = await Tab.open(this.cdp);
    try {
      await this.casePageLoads(tab, A, "Commons Desk", 5);
      await this.casePageLoads(tab, B, "Neighbor Exchange", 3);
      await this.caseKeylessAtoB(tab);
      await this.caseDecline(tab);
      await this.caseVisibleFailures(tab);
      await this.caseCallback(tab);
      await this.caseKeylessBtoA(tab);
      await this.caseBridgeDirect(tab);
      await this.caseAccessibility(tab);
      await this.caseByok(tab);
    } finally {
      await this.stop();
    }
    const failed = this.results.filter((result) => !result.ok);
    const summary = `${this.results.length - failed.length}/${this.results.length} checks passed\n` + this.results.map((r) => `${r.ok ? "PASS" : "FAIL"} ${r.id} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`).join("\n") + "\n";
    await writeFile(path.join(this.options.out, "summary.txt"), summary);
    await writeFile(path.join(this.options.out, "report.json"), JSON.stringify(this.results, null, 2));
    console.log(`\n${summary.split("\n")[0]}. Report and request logs: ${this.options.out}`);
    return failed.length === 0;
  }

  async stop() {
    try {
      this.cdp?.close();
    } catch {
      // Already closed.
    }
    await this.chrome?.stop().catch(() => this.chrome.forceKill?.());
    await this.router?.stop().catch(() => {});
    for (const child of this.children) {
      child.kill("SIGTERM");
    }
    if (this.profile) {
      await rm(this.profile, { recursive: true, force: true });
    }
  }

  /**
   * I2 (keyless): the page boots its network on the published default router, offline,
   * under its Content-Security-Policy with Trusted Types, with no errors; the rule-based
   * finder works with no AI.
   */
  async casePageLoads(tab, base, name, actions) {
    await tab.goto(`${base}/`);
    await tab.until(`/connected/.test(document.querySelector("#assistant-status")?.textContent || "")`, 20000);
    const status = await tab.eval(`document.querySelector("#assistant-status").textContent`);
    this.check("I2", `${name}: network boots in the browser on the keyless default router`, /rule-based router in your browser/.test(status), status);
    const router = await tab.eval(`window.__nsweb.engine.top.llm.baseUrl + " publisherFunded=" + window.__nsweb.engine.publisherFundedLLM + " sw=" + !!navigator.serviceWorker.controller`);
    this.check("I2", `${name}: the published default router (in-browser rule router) is active and controls the page`, router === `${base}/rule-router/v1 publisherFunded=true sw=true`, router);
    const connected = await tab.eval(`document.querySelector(".ns-action-status summary")?.textContent || ""`);
    await tab.eval(`window.scrollTo({ top: 0, behavior: "instant" })`);
    this.check("I3", `${name}: ${actions} site actions registered with the runtime`, connected === `${actions} website actions connected`, connected);
    const csp = await tab.eval(`JSON.stringify({ meta: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]'), violations: window.__cspViolations })`);
    const parsed = JSON.parse(csp);
    this.check("R39", `${name}: runs under its CSP and Trusted Types with no violation`, parsed.meta && parsed.violations.length === 0, parsed.violations.join("; "));
    const query = base === A ? "I need food on Saturday, I speak Spanish" : "a ride on Tuesday, I use a wheelchair";
    await tab.eval(`{ document.querySelector("#finder-query").value = ${JSON.stringify(query)}; document.querySelector("#finder-form").requestSubmit(); "ok"; }`);
    const found = await tab.eval(`document.querySelectorAll("#finder-results li").length`);
    this.check("C3", `${name}: the rule-based finder answers with no AI`, found > 0, `${found} results`);
    if (this.options.screenshots) {
      const slug = base === A ? "commons-desk" : "neighbor-exchange";
      await tab.eval(`window.scrollTo({ top: 0, behavior: "instant" })`);
      await tab.screenshot(path.join(this.options.screenshots, `${slug}-home.png`));
      for (const width of [320, 390]) {
        await this.cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 2, mobile: true }, tab.sessionId);
        await sleep(400);
        const overflow = await tab.eval(`document.documentElement.scrollWidth > window.innerWidth + 1`);
        this.check("A11Y", `${name}: no horizontal scrolling at ${width} CSS px (WCAG reflow)`, !overflow);
      }
      await tab.screenshot(path.join(this.options.screenshots, `${slug}-mobile.png`));
      await this.cdp.send("Emulation.clearDeviceMetricsOverride", {}, tab.sessionId);
    }
    this.check("R10", `${name}: no script errors on load`, tab.problems.length === 0, tab.problems.join(" | ").slice(0, 400));
  }

  /**
   * I3, I4, I6 and the bridge, with no key: the front agent delegates to its internal
   * agent and calls site actions; after the card, the partner's exact network loads from
   * its origin and runs here; its shared read runs in a frame on its own origin; only the
   * allowed private field crosses.
   */
  async caseKeylessAtoB(tab) {
    await tab.goto(`${A}/`);
    await tab.until(`/connected/.test(document.querySelector("#assistant-status")?.textContent || "")`, 20000);
    await tab.eval(`{
      document.querySelector("#private-details").open = true;
      document.querySelector("#pc-neighborhood").value = ${JSON.stringify(PRIVATE.neighborhood)};
      document.querySelector("#pc-first-name").value = ${JSON.stringify(PRIVATE.firstName)};
      document.querySelector("#pc-phone").value = ${JSON.stringify(PRIVATE.phone)};
      document.querySelector("#pc-form").requestSubmit();
      "saved";
    }`);
    const beforeB = (await this.log("neighborExchange")).length;
    const turn = await tab.chat("I'm 70 with no insurance. Do I qualify for the free clinic, and can someone drive me there on Monday? I speak Vietnamese.", "allow");
    const events = await tab.trace();
    const bLog = (await this.log("neighborExchange")).slice(beforeB);
    this.check("I4", "Commons Desk: one consent card names the partner and its origin before contact", turn.cards.length === 1 && /Fernhill Neighbor Exchange/.test(turn.cards[0]) && /localhost:8081/.test(turn.cards[0]), turn.cards.join(" / ").slice(0, 200));
    this.check("R19", "Nothing reached the partner before the visitor answered the card", bLog.length > 0 && bLog.every((entry) => entry.time >= turn.consentAt[0]), `${bLog.length} partner requests, first at +${bLog.length ? bLog[0].time - turn.consentAt[0] : "?"} ms`);
    const agents = events.filter((ev) => ev.kind === "agent" && ev.phase === "start").map((ev) => `${ev.network}/${ev.agent}`);
    this.check("I3", "The front agent called its internal agent", agents.includes("fernhill_commons_desk/eligibility_screener"), [...new Set(agents)].join(", "));
    const siteTool = events.find((ev) => ev.kind === "tool" && ev.phase === "end" && ev.tool === "website_find_help" && ev.status === "ok");
    this.check("I3", "A grounded site action (website_find_help) ran through the runtime", !!siteTool);
    const fetched = events.find((ev) => ev.kind === "remote_fetch" && ev.phase === "end");
    this.check("I4", "The exact named network was fetched from the second origin and validated", fetched?.status === "ok" && fetched.network === "fernhill_neighbor_exchange" && fetched.peerOrigin === "localhost:8081", JSON.stringify(fetched?.fetchedUrls || {}));
    const partnerAgent = events.find((ev) => ev.kind === "agent" && ev.phase === "start" && ev.network === "fernhill_neighbor_exchange");
    this.check("I4", "The partner's agents ran locally in this browser", !!partnerAgent, partnerAgent ? `${partnerAgent.agent} on ${partnerAgent.origin}` : "");
    const bridgeRead = events.find((ev) => ev.kind === "tool" && ev.phase === "end" && ev.tool === "website_find_volunteer_help");
    this.check("EXT", "The partner's shared read ran through its action bridge on its own origin", bridgeRead?.status === "ok" && bridgeRead.origin === "localhost:8081", bridgeRead ? `${bridgeRead.status} on ${bridgeRead.origin}` : "not called");
    const paths = bLog.map((entry) => entry.path);
    const pageCode = paths.filter((p) => ["/", "/index.html", "/site.js", "/site-actions.js", "/js/app.js"].includes(p));
    this.check("R24", "The partner served its public artifacts and bridge, and none of its page code", paths.includes("/agent-manifest.json") && paths.includes("/fernhill_neighbor_exchange.network.json") && paths.includes("/bridge/action-bridge.html") && pageCode.length === 0, paths.join(" "));
    const call = events.find((ev) => ev.kind === "remote_call" && ev.phase === "start");
    const sent = Object.keys(call?.requestPayload?.sly_data || {});
    this.check("I6", "Only the allowed private field (neighborhood) reached the partner", JSON.stringify(sent) === JSON.stringify(["neighborhood"]), `sent: [${sent.join(", ")}]`);
    this.check("R32", "Partner requests carried no Authorization header and no cookies", bLog.every((entry) => !entry.authorization && entry.cookies.length === 0));
    const badge = await tab.eval(`document.querySelector(".ns-llmbadge")?.textContent || ""`);
    this.check("HONEST", "The model badge says the rule router is not an AI", /rule-based router \(no AI\)/.test(badge) && !/real LLM/.test(badge), badge);
    this.check("I4", "The answer combines the desk's services, the screening and the partner's volunteers", /Eastside Free Clinic/.test(turn.answer) && /Eastside Free Clinic: Need more information\. Still to ask: Are you without health insurance/.test(turn.answer) && /Fernhill Neighbor Exchange \(asked after your OK\)/.test(turn.answer) && /Minh T\./.test(turn.answer), turn.answer.slice(0, 160));
    const routerCalls = events.filter((ev) => ev.kind === "model_call" && ev.phase === "end");
    this.check("R36", "Every model call, the partner's included, went to this page's own router", routerCalls.length > 0 && routerCalls.every((ev) => ev.routerHost === "127.0.0.1:8080" && ev.respModel === "fernhill-rules-1"), `${routerCalls.length} calls`);
    const ledger = await tab.eval(`document.querySelector("#ledger-list").innerText`);
    const skip = events.find((ev) => ev.kind === "composition_skip");
    this.check("I7", "Browser: the cycle back to the calling network is stopped, and the activity log shows it", skip?.reason === "already visited in this request" && skip.target === `${A}/fernhill_commons_desk` && ledger.includes(`Stopped: already visited in this request (${A}/fernhill_commons_desk).`), skip ? `${skip.reason}: ${skip.target}` : "no composition_skip");
    this.check("R48", "The activity log shows the consent, the peer hop and the private-context boundary", /Consent card for Fernhill Neighbor Exchange/.test(ledger) && /Fetched Fernhill Neighbor Exchange/.test(ledger) && /Private context sent: neighborhood\. Withheld: .*first_name.*phone/.test(ledger), "");
    if (this.options.screenshots) {
      await tab.eval(`document.querySelector("#agent-app").scrollIntoView({ behavior: "instant" })`);
      await sleep(300);
      await tab.screenshot(path.join(this.options.screenshots, "commons-desk-assistant-after-partner-call.png"));
      await tab.eval(`document.querySelector("#ledger").scrollIntoView({ behavior: "instant" })`);
      await sleep(300);
      await tab.screenshot(path.join(this.options.screenshots, "commons-desk-activity-log.png"));
    }
  }

  /**
   * Consent: a declined card sends nothing to the partner, and the answer says so.
   */
  async caseDecline(tab) {
    await tab.goto(`${A}/`);
    await tab.until(`/connected/.test(document.querySelector("#assistant-status")?.textContent || "")`, 20000);
    const beforeB = (await this.log("neighborExchange")).length;
    const turn = await tab.chat("Can a volunteer bring groceries on Saturday?", "decline");
    await sleep(500);
    const after = (await this.log("neighborExchange")).slice(beforeB);
    this.check("I7", "A declined consent card: nothing at all reached the partner", turn.cards.length === 1 && after.length === 0, `${after.length} partner requests`);
    // The runtime hands the declined result back to the calling agent as its tool result.
    // (The keyless demo router prints only the first 1200 characters of all its tool
    // results, so this checks the tool result itself; the BYOK case checks the answer.)
    const events = await tab.trace();
    const result = events.find((ev) => ev.kind === "tool_result" && ev.tool === "fernhill_neighbor_exchange");
    this.check("I7", "The declined call is reported to the calling agent, not as success", /^The user declined to contact localhost:8081\./.test(result?.preview || ""), result?.preview?.slice(0, 120) || "no tool result");
    this.check("I7", "The answer tells the visitor the partner was not contacted", /You declined, so Fernhill Neighbor Exchange was not contacted/.test(turn.answer), turn.answer.slice(0, 120));
    const ledger = await tab.eval(`document.querySelector("#ledger-list").innerText`);
    this.check("R48", "The activity log records the decline", /declined, nothing was sent/.test(ledger));
  }

  /**
   * I7 in the browser: an invalid partner network, a partner with duplicate agents (the
   * runtime guard), and a denied origin each stop with a visible error in the answer and
   * the activity log, and nothing of the partner's runs.
   */
  async caseVisibleFailures(tab) {
    const peerNetwork = JSON.parse(await readFile(path.join(SITES.neighborExchange.dir, "fernhill_neighbor_exchange.network.json"), "utf8"));
    const ownManifest = JSON.parse(await readFile(path.join(SITES.commonsDesk.dir, "agent-manifest.json"), "utf8"));
    const cases = [
      {
        name: "an invalid partner network (missing agent reference)",
        overrides: { [`${B}/fernhill_neighbor_exchange.network.json`]: JSON.stringify({ ...peerNetwork, tools: [{ ...peerNetwork.tools[0], tools: ["no_such_agent", ...peerNetwork.tools[0].tools] }] }) },
        expect: /references missing tool 'no_such_agent'/,
      },
      {
        name: "a partner network with duplicate agents (runtime guard)",
        overrides: { [`${B}/fernhill_neighbor_exchange.network.json`]: JSON.stringify({ ...peerNetwork, tools: [...peerNetwork.tools, peerNetwork.tools[0]] }) },
        expect: /duplicate agent name 'neighbor_exchange_assistant'/,
      },
      {
        name: "a denied origin (closed peer policy)",
        overrides: { [`${A}/agent-manifest.json`]: JSON.stringify({ ...ownManifest, allowed_peers: [] }) },
        expect: /not in fernhill_commons_desk's allowed_peers; refusing to contact it/,
        noPartnerContact: true,
      },
    ];
    for (const failure of cases) {
      await tab.withResponses(failure.overrides, async () => {
        await tab.goto(`${A}/`);
        await tab.until(`/connected/.test(document.querySelector("#assistant-status")?.textContent || "")`, 20000);
        const beforeB = (await this.log("neighborExchange")).length;
        const turn = await tab.chat("Can a volunteer drive me to the clinic on Monday?", "allow");
        const events = await tab.trace();
        const ledger = await tab.eval(`document.querySelector("#ledger-list").innerText`);
        const partnerRan = events.some((ev) => ev.kind === "agent" && ev.phase === "start" && ev.network === "fernhill_neighbor_exchange");
        const visible = /Fernhill Neighbor Exchange could not answer/.test(turn.answer) && failure.expect.test(turn.answer);
        const partnerHits = (await this.log("neighborExchange")).slice(beforeB).length;
        const ok = visible && !partnerRan && (!failure.noPartnerContact || partnerHits === 0);
        this.check("I7", `Browser: ${failure.name} is stopped with a visible error, and the partner's agents never run`, ok, turn.answer.split("\n").find((line) => /could not answer/.test(line))?.slice(0, 200) || turn.answer.slice(0, 160));
        if (failure.noPartnerContact) {
          this.check("I7", "Browser: the denied origin received no request at all", partnerHits === 0, `${partnerHits} requests`);
        } else {
          this.check("R48", `Browser: the activity log shows why (${failure.name})`, /Could not load the network at localhost:8081/.test(ledger) || failure.expect.test(ledger));
        }
      });
    }
  }

  /**
   * R14/R47: a write the assistant proposes runs only after this page's own dialog shows
   * the destination and the arguments, and the visitor confirms; a decline changes nothing.
   */
  async caseCallback(tab) {
    await tab.goto(`${A}/`);
    await tab.until(`/connected/.test(document.querySelector("#assistant-status")?.textContent || "")`, 20000);
    const declined = await tab.chat("Please ask Benefits Enrollment Help to call me back tomorrow morning. I'm Lan, 555-0199.", "allow", "decline");
    const afterDecline = await tab.eval(`document.querySelectorAll("#cb-list li").length`);
    this.check("R14", "The callback dialog shows the destination and every argument before anything runs", declined.dialogs.length === 1 && /Destination\s+http:\/\/127\.0\.0\.1:8080 \(this site\)/.test(declined.dialogs[0]) && /Lan/.test(declined.dialogs[0]) && /555-0199/.test(declined.dialogs[0]) && /Morning/.test(declined.dialogs[0]), declined.dialogs[0]?.replace(/\s+/g, " ").slice(0, 200));
    this.check("R47", "Declining the dialog records nothing, and the answer says nothing was sent", afterDecline === 0 && /nothing was sent/.test(declined.answer));
    const confirmed = await tab.chat("Please ask Benefits Enrollment Help to call me back tomorrow morning. I'm Lan, 555-0199.", "allow", "confirm");
    const list = await tab.eval(`document.querySelector("#cb-list").innerText`);
    const reference = (confirmed.answer.match(/FC-[A-Z2-9]{4}/) || [])[0];
    this.check("R47", "Confirming records the request; the receipt in the chat matches the page", !!reference && list.includes(reference), `${reference} / ${list.slice(0, 80)}`);
    if (this.options.screenshots) {
      await tab.eval(`document.querySelector("#agent-app").scrollIntoView({ behavior: "instant" })`);
      await sleep(300);
      await tab.screenshot(path.join(this.options.screenshots, "commons-desk-callback-receipt.png"));
    }
  }

  /**
   * The reverse direction, with no key: the exchange loads the desk's network after the
   * card; the desk's shared read runs on the desk's origin; no private field crosses.
   */
  async caseKeylessBtoA(tab) {
    await tab.goto(`${B}/`);
    await tab.until(`/connected/.test(document.querySelector("#assistant-status")?.textContent || "")`, 20000);
    const beforeA = (await this.log("commonsDesk")).length;
    const turn = await tab.chat("Where can I get free food this week?", "allow");
    const events = await tab.trace();
    const aLog = (await this.log("commonsDesk")).slice(beforeA);
    this.check("I4", "Neighbor Exchange → Commons Desk: card first, then the exact network ran here", turn.cards.length === 1 && /Fernhill Commons Desk/.test(turn.cards[0]) && aLog.every((entry) => entry.time >= turn.consentAt[0]) && events.some((ev) => ev.kind === "agent" && ev.phase === "start" && ev.network === "fernhill_commons_desk"));
    this.check("I4", "Neighbor Exchange: the answer includes the desk's services and its link", /Fernhill Community Food Bank/.test(turn.answer) && /More on their page: http:\/\/127\.0\.0\.1:8080\//.test(turn.answer), turn.answer.slice(0, 160));
    const read = events.find((ev) => ev.kind === "tool" && ev.phase === "end" && ev.tool === "website_find_help" && ev.origin === "127.0.0.1:8080");
    this.check("EXT", "The desk's shared read ran through its bridge on its own origin", read?.status === "ok", read?.status || "not called");
    const call = events.find((ev) => ev.kind === "remote_call" && ev.phase === "start");
    this.check("I6", "No allow rule: no private field reached the desk", JSON.stringify(call?.requestPayload?.sly_data) === "{}", JSON.stringify(call?.requestPayload?.sly_data));
  }

  async caseBridgeDirect(tab) {
    for (const base of [A, B]) {
      await tab.goto(`${base}/bridge/action-bridge.html`);
      const text = await tab.eval(`document.body.innerText`);
      this.check("EXT", `${base}: the bridge page refuses to act when opened directly`, /Open this page through an agent action/.test(text), text.slice(0, 80));
    }
  }

  /**
   * An accessibility smoke check: one h1, every form control labelled, a skip link, a
   * main landmark, a language, and named buttons.
   */
  async caseAccessibility(tab) {
    for (const base of [A, B]) {
      await tab.goto(`${base}/`);
      await tab.until(`/connected/.test(document.querySelector("#assistant-status")?.textContent || "")`, 20000);
      const report = JSON.parse(await tab.eval(`JSON.stringify((() => {
        const unlabeled = [...document.querySelectorAll("main input, main select, main textarea")].filter((el) => {
          if (el.type === "hidden" || el.closest("#agent-app")) return false;
          return !(el.labels && el.labels.length) && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby");
        }).map((el) => el.id || el.name || el.outerHTML.slice(0, 60));
        const unnamedButtons = [...document.querySelectorAll("main button")].filter((b) => !b.closest("#agent-app") && !(b.textContent || b.getAttribute("aria-label") || "").trim()).map((b) => b.outerHTML.slice(0, 80));
        return {
          h1: document.querySelectorAll("h1").length,
          lang: document.documentElement.lang,
          main: !!document.querySelector("main"),
          skip: !!document.querySelector("a.skip-link[href='#main']"),
          unlabeled, unnamedButtons,
        };
      })())`));
      const ok = report.h1 === 1 && report.lang === "en" && report.main && report.skip && report.unlabeled.length === 0 && report.unnamedButtons.length === 0;
      this.check("A11Y", `${base}: landmarks, one h1, labelled controls, named buttons`, ok, JSON.stringify(report));
    }
  }

  /**
   * I5 (BYOK): with a visitor key and router, every model call (the desk's and the
   * partner's) goes to the visitor's router with the visitor's model; the partner's origin
   * never receives the key, an Authorization header or the key cookie; the trace never
   * holds the key; and the visitor can delete the saved setup.
   */
  async caseByok(tab) {
    await tab.goto(`${A}/`);
    await tab.until(`!!document.querySelector("#ns-apply")`, 20000);
    await tab.eval(`{
      const set = (id, value) => { const el = document.querySelector(id); el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); };
      set("#ns-key", ${JSON.stringify(KEY)});
      set("#ns-router", ${JSON.stringify(ROUTER)});
      set("#ns-model", ${JSON.stringify(VISITOR_MODEL)});
      document.querySelector("#ns-apply").click();
      "applied";
    }`);
    await tab.until(`window.__nsweb?.engine?.byokKey === ${JSON.stringify(KEY)} && !!document.querySelector("#ns-send")`, 30000);
    const top = await tab.eval(`window.__nsweb.engine.top.llm.baseUrl + " mock=" + window.__nsweb.engine.mockLLM`);
    this.check("I2", "BYOK: the visitor-selected router is active", top === `${ROUTER} mock=false`, top);
    const routerBefore = this.router.requests.length;
    const beforeB = (await this.log("neighborExchange")).length;
    const turn = await tab.chat("Find me a volunteer driver for Monday", "allow");
    const calls = this.router.requests.slice(routerBefore);
    const bLog = (await this.log("neighborExchange")).slice(beforeB);
    const caller = calls.filter((call) => call.who === "caller");
    const partner = calls.filter((call) => call.who === "partner");
    this.check("I5", "BYOK: both the desk's and the partner's model calls went to the visitor's router", caller.length >= 2 && partner.length >= 2, `${caller.length} caller, ${partner.length} partner calls`);
    this.check("I5", "BYOK: every router call carried the visitor's key; none carried it in the body", calls.every((call) => call.keyMatches && !call.bodyHasKey));
    this.check("I5", "BYOK: the partner ran on the visitor's model, not its own", partner.every((call) => call.model === VISITOR_MODEL), [...new Set(partner.map((call) => call.model))].join(", "));
    this.check("I5", "BYOK: every model call came from the visitor's page (Origin http://127.0.0.1:8080)", calls.every((call) => call.origin === A), [...new Set(calls.map((call) => call.origin))].join(", "));
    this.check("I5", "BYOK: the partner's origin got no Authorization header and no key cookie", bLog.length > 0 && bLog.every((entry) => !entry.authorization && !entry.cookies.includes(COOKIE)), `${bLog.length} partner requests`);
    this.check("I6", "BYOK: no private value or the runtime's private token appeared in any model request", calls.every((call) => !call.bodyHasPrivateValues));
    this.check("I4", "BYOK: the partner's answer returned through the caller's tool-result path", /CALLER_FINAL:/.test(turn.answer) && /PARTNER_FINAL:/.test(turn.answer), turn.answer.slice(0, 200));
    const traceHasKey = await tab.eval(`JSON.stringify(window.__nsweb.trace.events).includes(${JSON.stringify(KEY)})`);
    const ledgerHasKey = await tab.eval(`document.querySelector("#ledger").innerText.includes(${JSON.stringify(KEY)})`);
    this.check("R35", "BYOK: the key is in neither the trace nor the activity log", !traceHasKey && !ledgerHasKey);
    const declineBefore = (await this.log("neighborExchange")).length;
    const declined = await tab.chat("Find me a volunteer driver for Tuesday", "decline");
    const declineAfter = (await this.log("neighborExchange")).slice(declineBefore);
    this.check("I7", "BYOK: after a decline nothing reaches the partner and the answer says it declined", declineAfter.length === 0 && /CALLER_FINAL: The user declined to contact localhost:8081/.test(declined.answer), declined.answer.slice(0, 120));
    const twice = await tab.chat("TWICE: ask the exchange about Monday and Tuesday", "allow");
    this.check("I7", "Browser (BYOK): a second call to the same partner in one message is skipped, visibly, without a second card", twice.cards.length === 1 && /CALLER_FINAL: Skipped Fernhill Neighbor Exchange: that network was already consulted/.test(twice.answer), twice.answer.slice(0, 140));
    const bText = (await readFile(path.join(this.options.out, "neighborExchange.requests.jsonl"), "utf8"));
    this.check("R35", "BYOK: the key never appears in the partner's server log", !bText.includes(KEY));
    await tab.eval(`{ const b = document.querySelector("#ns-delete-profile"); if (b) { b.click(); } Boolean(b); }`);
    await sleep(800);
    const stored = await tab.eval(`JSON.stringify(localStorage).includes(${JSON.stringify(KEY)}) || document.cookie.includes(${JSON.stringify(KEY)})`);
    this.check("R38", "BYOK: 'Delete setup' removes the stored key", !stored);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const options = { chrome: null, out: null, screenshots: null };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--chrome") {
      options.chrome = args[++i];
    } else if (args[i] === "--out") {
      options.out = path.resolve(args[++i]);
    } else if (args[i] === "--screenshots") {
      options.screenshots = path.resolve(args[++i]);
    } else {
      throw new Error(`Unknown argument: ${args[i]}`);
    }
  }
  options.out ||= await mkdtemp(path.join(os.tmpdir(), "fernhill-e2e-"));
  if (options.screenshots) {
    await mkdir(options.screenshots, { recursive: true });
  }
  const interop = new Interop(options);
  const ok = await interop.run();
  process.exit(ok ? 0 : 1);
}

main().catch((error) => {
  console.error(`interop: ${error.stack || error.message}`);
  process.exit(2);
});

