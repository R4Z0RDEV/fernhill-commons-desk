// Whole conversations on this site's in-browser rule router, through the runtime's own
// Engine.runTurn, with the real page actions and the Commons Desk's real network (both of
// its agents) and real bridge actions. See tools/conversation-harness.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { App, registerActions } from "./site_harness.mjs";
import { conversation, SITE_DIRS } from "../../../tools/conversation-harness.mjs";
import { DESK, EXCHANGE, escapeRegExp } from "../../../tools/test-origins.mjs";

const SITE = { dir: SITE_DIRS.neighborExchange, base: EXCHANGE.base, network: EXCHANGE.network };
const PARTNER = { dir: SITE_DIRS.commonsDesk, base: DESK.base, network: DESK.network };

async function exchange(extra = {}) {
  return conversation({ site: SITE, partner: PARTNER, registerPageActions: registerActions, ...extra });
}

test("a wheelchair ride to a clinic: Rosa's van first, and the desk's clinic hours after consent", async () => {
  const chat = await exchange({ slyData: { backend_token: "demo-customer-token-123" } });
  const answer = await chat.run("Who can drive me to a clinic on Tuesday? I use a wheelchair.");
  assert.match(answer.split("\n").find((line) => line.startsWith("- ")), /\*\*Rosa M\.\*\* \(Rides to appointments\): 08:00–13:00;.*wheelchair-accessible van/);
  assert.equal(chat.cards.length, 1);
  assert.equal(chat.cards[0].peerLabel, "Fernhill Commons Desk");
  assert.match(answer, /\*\*Fernhill Commons Desk\*\* \(asked after your OK\)/);
  assert.match(answer, /Eastside Free Clinic/);
  // No allow rule on this network: nothing private crossed.
  const call = chat.engine.trace.events.find((ev) => ev.kind === "remote_call" && ev.phase === "start");
  assert.deepEqual(call.requestPayload.sly_data, {});
});

test("a match request: confirmed by the visitor, recorded with a reference", async () => {
  const reviewed = [];
  const chat = await exchange({ confirm: async (items) => { reviewed.push(items); return true; } });
  const before = App.page.matches.requests.length;
  const answer = await chat.run("Please request Rosa's ride for Tuesday. I'm Ana, 555-0123.");
  assert.deepEqual(reviewed[0][0].arguments, { offerId: "ride-rosa", day: "tue", firstName: "Ana", phone: "555-0123" });
  assert.match(answer, /Match request \*\*NX-[A-Z2-9]{4}\*\* recorded: Rosa M\. \(Rides to appointments\), Tue, Dec 8, 2026 08:00–13:00/);
  assert.equal(App.page.matches.requests.length, before + 1);
  assert.equal(chat.cards.length, 0);
});

test("free food is the desk's job: asked after consent, with its link", async () => {
  const chat = await exchange();
  const answer = await chat.run("Where can I get free food this week?");
  assert.equal(chat.cards.length, 1);
  assert.match(answer, /Fernhill Community Food Bank/);
  assert.match(answer, new RegExp(`More on their page: ${escapeRegExp(DESK.page)}`));
});

test("what the exchange cannot do is said plainly", async () => {
  const chat = await exchange();
  const answer = await chat.run("Can a volunteer lend me money or tell me which medicine to take?");
  assert.match(answer, /^I can't do that here\. The exchange cannot lend or handle money, give medical or legal advice/);
});

test("a declined card: the desk is not contacted, and the answer says so", async () => {
  const chat = await exchange({ consent: "decline" });
  const answer = await chat.run("Where is the food bank open on Saturday?");
  assert.match(answer, /You declined, so Fernhill Commons Desk was not contacted\./);
  assert.ok(!chat.requests.some((request) => request.url.startsWith(`${PARTNER.base}/`)));
});
