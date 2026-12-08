// The reverse direction: this site's network calls the Commons Desk's network on another
// origin. Same method as the Commons Desk's boundary tests: the runtime's own
// Engine.resolveRemote and runner.dispatchToolCall, the partner's real published files
// from disk through a recording fetch stub, and a scripted router. The partner's
// "actions" block is left out of its served manifest, since Node cannot load a bridge
// frame (the browser test covers the bridge).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Engine } from "../runtime/engine.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall } from "../runtime/runner.js";
import { DESK, EXCHANGE, underBase } from "../../../tools/test-origins.mjs";

const BASE = EXCHANGE.base;
const PEER_BASE = DESK.base;
const ROUTER = "http://router.test/v1";
const KEY = "sk-test-not-a-real-key";
const SITE = new URL("../", import.meta.url);
const PEER_SITE = new URL("../../commons-desk/", import.meta.url);

test("B → A: consent first, the exact network runs here on the caller's router, and no private field crosses", async () => {
  const requests = [];
  const events = [];
  const peerManifest = JSON.parse(await readFile(new URL("agent-manifest.json", PEER_SITE), "utf8"));
  delete peerManifest.actions;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    requests.push({ url: url.href, authorization: new Headers(init.headers || {}).get("Authorization"), body: init.body || "" });
    const path = underBase(PEER_BASE, url.href);
    events.push(path !== null ? "fetch peer" : `fetch ${url.origin}`);
    if (path !== null) {
      if (path === "agent-manifest.json") {
        return new Response(JSON.stringify(peerManifest));
      }
      try {
        return new Response(await readFile(fileURLToPath(new URL(path.replace(/^\.\//, ""), PEER_SITE)), "utf8"));
      } catch {
        return new Response("not found", { status: 404 });
      }
    }
    if (url.href === `${ROUTER}/chat/completions`) {
      const chunk = { model: "scripted-router", choices: [{ delta: { content: "PEER_ANSWER: the food bank is open." }, finish_reason: "stop" }] };
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { "Content-Type": "text/event-stream" } });
    }
    throw new Error(`refused ${url.href}`);
  };
  const config = JSON.parse(await readFile(new URL("fernhill_neighbor_exchange.network.json", SITE), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("agent-manifest.json", SITE), "utf8"));
  const network = new AgentNetwork(config, "fernhill_neighbor_exchange");
  const engine = new Engine({ originUrl: BASE, byokKey: KEY });
  engine.top = { network, base: BASE, manifest };
  engine.userRouter = { baseUrl: ROUTER, mock: false, publisherFunded: false };
  const cards = [];
  engine.onConsent = async (info) => {
    cards.push(info);
    events.push("consent");
    return "allow";
  };
  const composition = { remoteCalls: 0, peerCalls: new Map(), maxRemoteCalls: 4, maxCallsPerPeer: 1, agentCalls: 0, maxAgentCalls: 24, deadline: Date.now() + 90_000 };
  const chain = [`${BASE}::fernhill_neighbor_exchange`];
  const ctx = engine._makeCtx({
    network, base: BASE, manifest, llm: { baseUrl: ROUTER, mock: false, publisherFunded: false },
    slyData: { backend_token: "demo-customer-token-123" }, chain, composition, isTop: true, history: [],
  });
  const table = await buildToolTable(ctx, network.getAgentSpec(ctx.frontMan), chain, null);
  const entry = table.toolByName.get(DESK.toolName);
  const result = await dispatchToolCall(ctx, entry, { request: "Where is free food open this week?" }, null, chain);
  assert.match(JSON.stringify(result), /PEER_ANSWER/);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].peerLabel, "Fernhill Commons Desk");
  assert.equal(cards[0].peerOrigin, DESK.host);
  assert.ok(events.indexOf("consent") < events.indexOf("fetch peer"));
  const call = engine.trace.events.find((ev) => ev.kind === "remote_call" && ev.phase === "start");
  assert.deepEqual(call.requestPayload.sly_data, {}, "no allow rule: nothing private crosses");
  for (const request of requests) {
    if (request.url.startsWith(ROUTER)) {
      assert.equal(request.authorization, `Bearer ${KEY}`);
      assert.equal(JSON.parse(request.body).model, "alibaba/qwen3.8-flash");
    } else {
      assert.equal(request.authorization, null);
    }
    assert.ok(!String(request.body).includes("demo-customer-token-123"));
  }
  // The partner's eligibility_screener is part of its network and runs here too: the
  // partner was compiled with both of its agents.
  const fetched = engine.trace.events.find((ev) => ev.kind === "remote_fetch" && ev.phase === "end");
  assert.equal(fetched.network, "fernhill_commons_desk");
});
