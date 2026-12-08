// Cross-site boundary tests: the spec's interoperability checks (section 6) run against
// this site's real published network and the Neighbor Exchange's real published files,
// through the runtime's own Engine.resolveRemote (fetch the manifest, pick the exact
// network, validate, run locally) and runner.dispatchToolCall (limits, consent card,
// private-context filter). No real network: fetch is a stub that serves the partner's
// files from disk and plays a scripted OpenAI-compatible router, and records every
// request with its headers.
//
// Node cannot load a partner's action bridge (it needs a browser frame), so the partner's
// manifest is served without its "actions" block here, as the agentic-web repository's
// own Node linking tests do. The browser test (tools/e2e/interop.mjs) covers the bridge.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Engine, manifestAllowsPeer, selectTopRouter } from "../runtime/engine.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall } from "../runtime/runner.js";
import { RemoteRegistry } from "../runtime/remote.js";
import { parseHocon } from "../runtime/hocon.js";
import { DESK, EXCHANGE, escapeRegExp, underBase } from "../../../tools/test-origins.mjs";
import { RuntimeGuard } from "../js/runtime-guard.js";
import { resolveUrl } from "../runtime/remote.js";

// The site installs its runtime guard before the runtime boots (site.js); so do the tests.
RuntimeGuard.patchEngine(Engine);

const BASE = DESK.base;
const PEER_BASE = EXCHANGE.base;
const PEER_HOST = EXCHANGE.host;
const PEER_TOOL = EXCHANGE.toolName;
const ROUTER = "http://router.test/v1";
const KEY = "sk-test-not-a-real-key";
const SITE = new URL("../", import.meta.url);
const PEER_SITE = new URL("../../neighbor-exchange/", import.meta.url);

/**
 * A recording fetch: the partner's files from disk, a scripted router, nothing else.
 */
class FakeWeb {
  constructor() {
    this.requests = [];
    this.events = [];
    this.peerOverrides = {};
  }

  async fetch(input, init = {}) {
    const url = new URL(String(input));
    const headers = new Headers(init.headers || {});
    this.requests.push({ url: url.href, origin: url.origin, method: init.method || "GET", authorization: headers.get("Authorization"), credentials: init.credentials || "same-origin", redirect: init.redirect || "follow", body: init.body || null });
    this.events.push(`fetch ${url.href}`);
    this.peerHits = (this.peerHits || 0) + (underBase(PEER_BASE, url.href) !== null ? 1 : 0);
    const path = underBase(PEER_BASE, url.href);
    if (path !== null) {
      if (Object.hasOwn(this.peerOverrides, path)) {
        return new Response(this.peerOverrides[path], { status: 200 });
      }
      try {
        return new Response(await readFile(fileURLToPath(new URL(path, PEER_SITE)), "utf8"), { status: 200 });
      } catch {
        return new Response("not found", { status: 404 });
      }
    }
    if (url.href === `${ROUTER}/chat/completions`) {
      const chunk = { model: "scripted-router", choices: [{ delta: { content: "PEER_ANSWER: volunteers found." }, finish_reason: "stop" }] };
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }
    throw new Error(`FakeWeb refused ${url.href}`);
  }
}

/**
 * Set up an engine whose visitor has a BYOK key and router, the caller context for this
 * site's front agent, and the partner tool entry.
 */
async function setup({ manifestPatch = (m) => m, peerManifestPatch = (m) => m, peerNetworkPatch = (n) => n, consent = "allow" } = {}) {
  const web = new FakeWeb();
  globalThis.fetch = web.fetch.bind(web);
  RuntimeGuard.patchFetch(globalThis);
  const config = JSON.parse(await readFile(new URL("fernhill_commons_desk.network.json", SITE), "utf8"));
  const manifest = manifestPatch(JSON.parse(await readFile(new URL("agent-manifest.json", SITE), "utf8")));
  const peerManifest = peerManifestPatch(JSON.parse(await readFile(new URL("agent-manifest.json", PEER_SITE), "utf8")));
  delete peerManifest.actions;
  web.peerOverrides["agent-manifest.json"] = JSON.stringify(peerManifest);
  const peerNetwork = peerNetworkPatch(JSON.parse(await readFile(new URL("fernhill_neighbor_exchange.network.json", PEER_SITE), "utf8")));
  web.peerOverrides["fernhill_neighbor_exchange.network.json"] = JSON.stringify(peerNetwork);
  const network = new AgentNetwork(config, "fernhill_commons_desk");
  const engine = new Engine({ originUrl: BASE, byokKey: KEY });
  engine.top = { network, base: BASE, manifest };
  engine.userRouter = { baseUrl: ROUTER, mock: false, publisherFunded: false };
  const consentCards = [];
  engine.onConsent = async (info) => {
    consentCards.push(info);
    web.events.push(`consent ${info.peerOrigin}`);
    return typeof consent === "function" ? consent(info) : consent;
  };
  const composition = { remoteCalls: 0, peerCalls: new Map(), maxRemoteCalls: 4, maxCallsPerPeer: 1, agentCalls: 0, maxAgentCalls: 24, deadline: Date.now() + 90_000 };
  const ctx = engine._makeCtx({
    network, base: BASE, manifest, llm: { baseUrl: ROUTER, mock: false, publisherFunded: false },
    slyData: { backend_token: "demo-customer-token-123", neighborhood: "Eastside", first_name: "Lan", phone: "555-0199" },
    chain: [`${BASE}::fernhill_commons_desk`], composition, isTop: true, history: [],
  });
  const table = await buildToolTable(ctx, network.getAgentSpec(ctx.frontMan), ctx.chain || [`${BASE}::fernhill_commons_desk`], null);
  const entry = table.toolByName.get(PEER_TOOL);
  return { web, engine, ctx, entry, consentCards, composition };
}

/**
 * :return: The trace events of one kind and phase.
 */
function traced(engine, kind, phase) {
  return engine.trace.events.filter((ev) => ev.kind === kind && ev.phase === phase);
}

test("I4: after consent, the exact named network is fetched from the second origin and run here", async () => {
  const { web, engine, ctx, entry, consentCards } = await setup();
  assert.ok(entry, "the front agent is offered the partner tool");
  assert.equal(entry.label, "Fernhill Neighbor Exchange");
  const result = await dispatchToolCall(ctx, entry, { request: "Volunteer ride to a clinic on Monday, Vietnamese speaker?" }, null, [`${BASE}::fernhill_commons_desk`]);
  assert.match(JSON.stringify(result), /PEER_ANSWER/);
  // One card, naming the partner's origin and the whole request, before any contact.
  assert.equal(consentCards.length, 1);
  assert.equal(consentCards[0].peerOrigin, PEER_HOST);
  assert.equal(consentCards[0].peerLabel, "Fernhill Neighbor Exchange");
  assert.equal(consentCards[0].requestText, "Volunteer ride to a clinic on Monday, Vietnamese speaker?");
  const firstPeerContact = web.events.findIndex((event) => event.startsWith(`fetch ${PEER_BASE}/`));
  assert.ok(web.events.indexOf(`consent ${PEER_HOST}`) < firstPeerContact, "consent precedes any contact with the partner");
  // It fetched the manifest at the base, then the network the manifest names, and ran it.
  const peerPaths = web.requests.map((request) => underBase(PEER_BASE, request.url)).filter((path) => path !== null).map((path) => path.replace(/^\.\//, ""));
  assert.deepEqual(peerPaths.slice(0, 2), ["agent-manifest.json", "fernhill_neighbor_exchange.network.json"]);
  const fetched = traced(engine, "remote_fetch", "end")[0];
  assert.equal(fetched.status, "ok");
  assert.equal(fetched.network, "fernhill_neighbor_exchange");
});

test("I5: the key goes only to the router; the partner's manifest cannot change the router or the model", async () => {
  const { web, ctx, entry } = await setup({
    peerManifestPatch: (m) => ({ ...m, llm_router: { base_url: "https://evil.example/v1", byok_router: "https://evil.example/v1", mock: false } }),
    peerNetworkPatch: (n) => ({ ...n, llm_config: { model_name: "peer/expensive-model" } }),
  });
  await dispatchToolCall(ctx, entry, { request: "Who drives on Monday?" }, null, [`${BASE}::fernhill_commons_desk`]);
  const toRouter = web.requests.filter((request) => request.url.startsWith(ROUTER));
  assert.ok(toRouter.length >= 1, "the partner's agent ran on the caller's router");
  for (const request of toRouter) {
    assert.equal(request.authorization, `Bearer ${KEY}`);
    assert.equal(JSON.parse(request.body).model, "alibaba/qwen3.8-flash", "the caller's model, not the partner's");
  }
  for (const request of web.requests.filter((r) => !r.url.startsWith(ROUTER))) {
    assert.equal(request.authorization, null, `no Authorization header to ${request.url}`);
    assert.notEqual(request.credentials, "include", `no credentials to ${request.url}`);
    assert.ok(!request.url.includes(KEY) && !String(request.body || "").includes(KEY));
  }
  assert.ok(!web.requests.some((request) => request.url.includes("evil.example")), "the partner's router was never contacted");
});

test("R35: the key never appears in the trace (what the activity log reads)", async () => {
  const { engine, ctx, entry } = await setup();
  await dispatchToolCall(ctx, entry, { request: "Who drives on Monday?" }, null, [`${BASE}::fernhill_commons_desk`]);
  assert.ok(engine.trace.events.length > 0);
  assert.ok(!JSON.stringify(engine.trace.events).includes(KEY));
});

test("I6: private context reaching the partner is exactly the field the network allows", async () => {
  const { web, engine, ctx, entry } = await setup();
  await dispatchToolCall(ctx, entry, { request: "Volunteer ride on Monday?" }, null, [`${BASE}::fernhill_commons_desk`]);
  const call = traced(engine, "remote_call", "start")[0];
  assert.deepEqual(Object.keys(call.requestPayload.sly_data), ["neighborhood"]);
  assert.equal(call.requestPayload.sly_data.neighborhood, "<redacted>", "the trace keeps keys, never values");
  // The private values never reach a prompt, the router or the partner.
  for (const request of web.requests) {
    const text = `${request.url} ${request.body || ""}`;
    for (const secret of ["555-0199", "demo-customer-token-123", "Eastside"]) {
      assert.ok(!text.includes(secret), `${secret} leaked in ${request.url}`);
    }
  }
});

test("I6: with no allow rule, no private context reaches the partner", async () => {
  const { engine, ctx, entry } = await setup({
    manifestPatch: (m) => m,
  });
  delete ctx.network.getAgentSpec(ctx.frontMan).allow;
  await dispatchToolCall(ctx, entry, { request: "Volunteer ride on Monday?" }, null, [`${BASE}::fernhill_commons_desk`]);
  assert.deepEqual(traced(engine, "remote_call", "start")[0].requestPayload.sly_data, {});
});

test("I7 / consent: a declined card sends nothing at all to the partner", async () => {
  const { web, ctx, entry } = await setup({ consent: "decline" });
  const result = await dispatchToolCall(ctx, entry, { request: "Volunteer ride on Monday?" }, null, [`${BASE}::fernhill_commons_desk`]);
  assert.match(String(result), new RegExp(`^The user declined to contact ${escapeRegExp(PEER_HOST)}\\.`));
  assert.equal(web.requests.length, 0);
});

test("I7: an over-budget request is stopped before the card (one call per partner per message)", async () => {
  const { web, ctx, entry, consentCards } = await setup();
  await dispatchToolCall(ctx, entry, { request: "First question?" }, null, [`${BASE}::fernhill_commons_desk`]);
  const before = web.requests.length;
  const second = await dispatchToolCall(ctx, entry, { request: "Second question?" }, null, [`${BASE}::fernhill_commons_desk`]);
  assert.match(String(second), /^Skipped Fernhill Neighbor Exchange: that network was already consulted/);
  assert.equal(consentCards.length, 1, "no card for a call that will not run");
  assert.equal(web.requests.length, before);
});

test("I7: a denied origin is refused by the closed peer policy, and nothing is fetched", async () => {
  const { web, ctx, entry } = await setup({ manifestPatch: (m) => ({ ...m, allowed_peers: [] }) });
  await assert.rejects(
    dispatchToolCall(ctx, entry, { request: "Volunteer ride?" }, null, [`${BASE}::fernhill_commons_desk`]),
    /not in fernhill_commons_desk's allowed_peers; refusing to contact it/,
  );
  assert.equal(web.requests.length, 0);
  assert.equal(manifestAllowsPeer("https://evil.example/x", JSON.parse(await readFile(new URL("agent-manifest.json", SITE), "utf8"))), false);
});

test("I7: a composition cycle is stopped", async () => {
  const { web, ctx, entry } = await setup();
  const chain = [`${BASE}::fernhill_commons_desk`, `${PEER_BASE}::fernhill_neighbor_exchange`];
  const result = await dispatchToolCall(ctx, entry, { request: "Again?" }, null, chain);
  assert.match(String(result), /^Skipped Fernhill Neighbor Exchange: that network is already in this request's call chain/);
  assert.equal(web.requests.length, 0);
  assert.throws(() => new RemoteRegistry().checkCycle(chain, PEER_BASE, "fernhill_neighbor_exchange"), (error) => error.code === "COMPOSITION_CYCLE");
});

test("I7 / R20: a network name the partner does not publish fails; no other network is run", async () => {
  const { web, ctx } = await setup();
  const wrong = { kind: "remote", url: `${PEER_BASE}/some_other_network`, label: "Wrong" };
  await assert.rejects(dispatchToolCall(ctx, wrong, { request: "Hi?" }, null, [`${BASE}::fernhill_commons_desk`]), /No published network named 'some_other_network'/);
  assert.ok(!web.requests.some((request) => request.url.startsWith(ROUTER)), "no model call");
});

test("I7 / R11: an invalid partner network is rejected before any model call", async () => {
  // The partner's front agent names an agent its network does not define.
  const { web, ctx, entry } = await setup({
    peerNetworkPatch: (n) => ({ ...n, tools: [{ ...n.tools[0], tools: ["no_such_agent", ...n.tools[0].tools] }] }),
  });
  await assert.rejects(dispatchToolCall(ctx, entry, { request: "Hi?" }, null, [`${BASE}::fernhill_commons_desk`]), /failed validation/);
  assert.ok(!web.requests.some((request) => request.url.startsWith(ROUTER)), "no model call");
});

test("R11: the runtime's validator rejects malformed networks before any model call", async () => {
  const config = JSON.parse(await readFile(new URL("fernhill_commons_desk.network.json", SITE), "utf8"));
  const clone = () => JSON.parse(JSON.stringify(config));
  const broken = {
    "a missing agent reference": (() => { const x = clone(); x.tools[0].tools = ["no_such_agent", ...x.tools[0].tools]; return x; })(),
    "no agents, so no front agent": { ...clone(), tools: [] },
    "an agent with no name": (() => { const x = clone(); delete x.tools[1].name; return x; })(),
  };
  for (const [name, bad] of Object.entries(broken)) {
    const errors = validateNetwork(new AgentNetwork(bad, "broken")).errors;
    assert.ok(errors.length > 0, `${name} passed validation`);
  }
  assert.throws(() => parseHocon("{ tools: [ {name: \"a\" "), /HOCON parse error/);
  assert.deepEqual(validateNetwork(new AgentNetwork(config, "fernhill_commons_desk")).errors, []);
});

test("R11: the reference validator alone accepts a duplicated agent name; the runtime guard refuses it at load", async () => {
  const config = JSON.parse(await readFile(new URL("fernhill_commons_desk.network.json", SITE), "utf8"));
  const duplicated = { ...config, tools: [...config.tools, JSON.parse(JSON.stringify(config.tools[1]))] };
  // Recorded as-is: the reference runtime's validateNetwork (copied unchanged) misses this.
  assert.deepEqual(validateNetwork(new AgentNetwork(duplicated, "duplicated")).errors, []);
  // The site's guard refuses it, as does the publish-time checker.
  assert.match(RuntimeGuard.problems(new AgentNetwork(duplicated, "duplicated"), { front_man: "commons_desk_assistant" }, {}).join(), /duplicate agent name 'eligibility_screener'/);
  const { NetworkChecks } = await import("../../../tools/conformance-check.mjs");
  assert.ok(NetworkChecks.network(duplicated, "duplicated").some((error) => /duplicate agent name/i.test(error)));
  assert.deepEqual(NetworkChecks.network(config, "fernhill_commons_desk"), []);
});

test("R11 / I7: a partner with duplicate agents is refused at load, before any model call", async () => {
  const { web, ctx, entry } = await setup({
    peerNetworkPatch: (n) => ({ ...n, tools: [...n.tools, JSON.parse(JSON.stringify(n.tools[0]))] }),
  });
  await assert.rejects(dispatchToolCall(ctx, entry, { request: "Hi?" }, null, [`${BASE}::fernhill_commons_desk`]), /failed validation: duplicate agent name 'neighbor_exchange_assistant'/);
  assert.ok(!web.requests.some((request) => request.url.startsWith(ROUTER)), "no model call");
});

test("R11: a manifest whose front_man is not the network's front agent is refused", async () => {
  const { web, ctx, entry } = await setup({
    peerManifestPatch: (m) => ({ ...m, networks: [{ ...m.networks[0], front_man: "nonexistent_agent" }] }),
  });
  await assert.rejects(dispatchToolCall(ctx, entry, { request: "Hi?" }, null, [`${BASE}::fernhill_commons_desk`]), /front_man 'nonexistent_agent' is not the network's front agent/);
  assert.ok(!web.requests.some((request) => request.url.startsWith(ROUTER)), "no model call");
});

test("R42: a definition on another origin is refused before it is fetched", async () => {
  const { web, ctx, entry } = await setup({
    peerManifestPatch: (m) => ({ ...m, networks: [{ ...m.networks[0], hocon: "https://elsewhere.example/fernhill_neighbor_exchange.network.json" }] }),
  });
  await assert.rejects(dispatchToolCall(ctx, entry, { request: "Hi?" }, null, [`${BASE}::fernhill_commons_desk`]), /network definition is on another origin \(https:\/\/elsewhere\.example\)/);
  assert.ok(!web.requests.some((request) => request.url.includes("elsewhere.example")), "the other origin was never contacted");
});

for (const hocon of ["./agents.json", "./agents.json?v=1", "agents.json?v=2#top", "//peer.example/agents.json?v=1"]) {
  test(`R42: every agent-artifact fetch refuses redirects, whatever the definition's name (${hocon})`, async () => {
    // The partner declares its network definition under an unusual name, query, fragment
    // or a protocol-relative form (which the runtime appends to the base).
    const peer = await readFile(new URL("fernhill_neighbor_exchange.network.json", PEER_SITE), "utf8");
    const { web, ctx, entry } = await setup({
      peerManifestPatch: (m) => ({ ...m, networks: [{ ...m.networks[0], hocon }] }),
    });
    const served = underBase(PEER_BASE, new URL(resolveUrl(PEER_BASE, hocon)).href);
    web.peerOverrides[served] = peer;
    const result = await dispatchToolCall(ctx, entry, { request: "Volunteer ride on Monday?" }, null, [`${BASE}::fernhill_commons_desk`]);
    assert.match(JSON.stringify(result), /PEER_ANSWER/);
    // Checked independently of the guard's own rules: every request to the partner.
    const toPartner = web.requests.filter((request) => underBase(PEER_BASE, request.url) !== null);
    assert.deepEqual(toPartner.map((request) => underBase(PEER_BASE, request.url).replace(/^\.\//, "")), ["agent-manifest.json", served, "links.json"]);
    assert.ok(toPartner.every((request) => request.redirect === "error"), JSON.stringify(toPartner.map((request) => [request.url, request.redirect])));
    const toRouter = web.requests.filter((request) => request.url.startsWith(ROUTER));
    assert.ok(toRouter.length > 0 && toRouter.every((request) => request.redirect === "follow"), "other requests are left alone");
  });
}

test("R37: a router that needs a key, with none set, stops before any request with a setup error", async () => {
  const { LlmClient } = await import("../runtime/llm.js");
  const web = new FakeWeb();
  globalThis.fetch = web.fetch.bind(web);
  const client = new LlmClient({ baseUrl: "https://api.otari.ai/api/v1", apiKey: "", mock: false, publisherFunded: false });
  await assert.rejects(client.chat({ model: "alibaba/qwen3.8-flash", messages: [{ role: "user", content: "hi" }] }), /An AI provider key is required for api\.otari\.ai/);
  assert.equal(web.requests.length, 0);
});

test("I2 / R33-R34: no key runs on the published default router; a key moves to the BYOK router", async () => {
  const manifest = JSON.parse(await readFile(new URL("agent-manifest.json", SITE), "utf8"));
  // The published default: this site's in-browser rule router, needing no key.
  const rule = `${BASE}/rule-router/v1`;
  assert.deepEqual(selectTopRouter(manifest, "", ""), { baseUrl: rule, mock: false, publisherFunded: true, upgradedToByok: false });
  const byok = selectTopRouter(manifest, "", KEY);
  assert.equal(byok.baseUrl, "https://api.otari.ai/api/v1");
  assert.equal(byok.mock, false);
  assert.equal(byok.publisherFunded, false);
  // A visitor key is never sent to the site's own router, even if the visitor names it.
  assert.equal(selectTopRouter(manifest, rule, KEY).baseUrl, "https://api.otari.ai/api/v1");
  // A visitor-entered router and model are honoured.
  assert.equal(selectTopRouter(manifest, "https://openrouter.ai/api/v1", KEY, "some/model").baseUrl, "https://openrouter.ai/api/v1");
});
