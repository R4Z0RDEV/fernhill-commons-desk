// A shared harness for whole-conversation tests in Node: the runtime's own Engine.runTurn,
// on a site's published default router (the in-browser rule router, served here by a
// fetch stub that calls rule-model.js exactly as sw.js does), with the site's real page
// actions, and the partner site's real published files and real bridge actions.
//
// Node cannot open the partner's action-bridge frame, so, like the agentic-web
// repository's own Node linking tests, this stands in for it: it marks the partner's
// bridge as loaded and registers the partner's bridge-actions.js module directly, under
// the partner's scope. The browser test (tools/e2e/interop.mjs) runs the real bridge.
import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import { underBase } from "./test-origins.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * :param siteDir: A site folder (absolute path).
 * :return: The rule model that site's service worker serves.
 */
export async function loadRuleModel(siteDir) {
  const code = await readFile(path.join(siteDir, "rule-model.js"), "utf8");
  const sandbox = { globalThis: {} };
  sandbox.self = sandbox.globalThis;
  vm.runInNewContext(code, sandbox);
  return sandbox.globalThis.FernhillRuleModel;
}

/**
 * Build an engine for one site, talking to its partner.
 *
 * :param options: {site, partner} each {dir, base, network}; registerPageActions(registry,
 *   scope) registers the calling page's actions; consent: "allow" | "decline";
 *   confirm: async (items) => boolean.
 * :return: {engine, cards, requests, run(text)}
 */
export async function conversation(options) {
  const { site, partner } = options;
  const runtime = (name) => import(pathToFileURL(path.join(site.dir, "runtime", name)).href);
  const { Engine } = await runtime("engine.js");
  const { AgentNetwork } = await runtime("kernel.js");
  const { LlmClient } = await runtime("llm.js");
  const model = await loadRuleModel(site.dir);
  const router = `${site.base}/rule-router/v1`;
  const requests = [];
  const partnerFiles = new URL(`${pathToFileURL(partner.dir).href}/`);
  const siteFiles = new URL(`${pathToFileURL(site.dir).href}/`);

  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    requests.push({ url: url.href, authorization: new Headers(init.headers || {}).get("Authorization"), body: String(init.body || "") });
    if (url.href === `${router}/chat/completions`) {
      const reply = model.respond(JSON.parse(init.body));
      return new Response(model.toSse(reply), { headers: { "Content-Type": "text/event-stream", "X-Nsdeploy-LLM-Route": "fernhill-rule-router" } });
    }
    const local = url.protocol === "file:" ? url : null;
    if (local && local.href.startsWith(siteFiles.href)) {
      return new Response(await readFile(fileURLToPath(local), "utf8"));
    }
    const partnerPath = underBase(partner.base, url.href);
    if (partnerPath !== null) {
      try {
        return new Response(await readFile(fileURLToPath(new URL(partnerPath.replace(/^\.\//, ""), partnerFiles)), "utf8"));
      } catch {
        return new Response("not found", { status: 404 });
      }
    }
    throw new Error(`conversation harness refused ${url.href}`);
  };

  const config = JSON.parse(await readFile(path.join(site.dir, `${site.network}.network.json`), "utf8"));
  const manifest = JSON.parse(await readFile(path.join(site.dir, "agent-manifest.json"), "utf8"));
  const network = new AgentNetwork(config, site.network);
  const engine = new Engine({ originUrl: site.base });
  const llm = new LlmClient({ baseUrl: router, apiKey: "", trace: engine.trace, mock: false, publisherFunded: true });
  engine.top = { network, base: site.base, manifest, llm };
  engine.userRouter = { baseUrl: router, mock: false, publisherFunded: true };

  // The calling page's own actions.
  await options.registerPageActions({
    register: (definition) => engine.actions.register({ base: site.base, network: site.network }, definition),
  });
  // Stand in for the partner's bridge frame: its real shared actions, under its scope.
  const partnerScope = { base: partner.base, network: partner.network };
  engine.actions.remoteLoads = new Map([[`${partner.base}::${partner.network}`, Promise.resolve()]]);
  const bridge = await import(pathToFileURL(path.join(partner.dir, "bridge", "bridge-actions.js")).href);
  await bridge.registerActions({ register: (definition) => engine.actions.register(partnerScope, definition) });

  const cards = [];
  engine.onConsent = async (info) => {
    cards.push(info);
    return typeof options.consent === "function" ? options.consent(info) : (options.consent || "allow");
  };
  engine.onActionConfirm = options.confirm || (async () => true);
  return {
    engine,
    cards,
    requests,
    run: async (text) => (await engine.runTurn(text, { slyData: options.slyData || {} })).text,
  };
}

export const SITE_DIRS = {
  commonsDesk: path.join(ROOT, "sites", "commons-desk"),
  neighborExchange: path.join(ROOT, "sites", "neighbor-exchange"),
};
