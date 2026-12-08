// Whole conversations on this site's published default router (the in-browser rule
// router), through the runtime's own Engine.runTurn: the sample queries in the manifest,
// with the real page actions and the Neighbor Exchange's real network and bridge actions.
// See tools/conversation-harness.mjs for what is real and what stands in.
import assert from "node:assert/strict";
import test from "node:test";
import { App, registerActions } from "./site_harness.mjs";
import { conversation, SITE_DIRS } from "../../../tools/conversation-harness.mjs";
import { DESK, EXCHANGE } from "../../../tools/test-origins.mjs";

const SITE = { dir: SITE_DIRS.commonsDesk, base: DESK.base, network: DESK.network };
const PARTNER = { dir: SITE_DIRS.neighborExchange, base: EXCHANGE.base, network: EXCHANGE.network };

async function desk(extra = {}) {
  return conversation({ site: SITE, partner: PARTNER, registerPageActions: registerActions, ...extra });
}

test("a ride with a Vietnamese speaker: the desk's services, then the exchange's volunteers after consent", async () => {
  const chat = await desk({ slyData: { neighborhood: "Eastside", first_name: "Lan", phone: "555-0199" } });
  const answer = await chat.run("I need a ride to the Eastside Free Clinic on Monday with a driver who speaks Vietnamese.");
  assert.match(answer, /Eastside Free Clinic\*\*: open 13:00–19:00/);
  assert.match(answer, /Fernhill Neighbor Exchange\*\* \(asked after your OK\)/);
  assert.match(answer, /\*\*Minh T\.\*\* \(Rides to appointments\): 09:00–15:00; speaks English, Vietnamese/);
  assert.equal(chat.cards.length, 1);
  assert.equal(chat.cards[0].peerLabel, "Fernhill Neighbor Exchange");
  assert.ok(chat.cards[0].requestText.length <= 140);
  // The partner ran on this site's router, in this "browser"; only the allowed field crossed.
  const call = chat.engine.trace.events.find((ev) => ev.kind === "remote_call" && ev.phase === "start");
  assert.deepEqual(Object.keys(call.requestPayload.sly_data), ["neighborhood"]);
  const routerCalls = chat.requests.filter((request) => request.url.endsWith("/rule-router/v1/chat/completions"));
  assert.ok(routerCalls.some((request) => request.body.includes("website_find_volunteer_help")), "the partner's agent ran on the caller's router");
  assert.ok(routerCalls.every((request) => request.authorization === null), "the default router gets no key");
});

test("I'm 70 and need food: the screener asks only for what is missing", async () => {
  const chat = await desk();
  const answer = await chat.run("I'm 70 and I need food this week. Where can I go, and do I qualify?");
  assert.match(answer, /Fernhill Community Food Bank/);
  assert.match(answer, /\*\*Eligibility\*\*/);
  assert.match(answer, /Fernhill Community Food Bank: Need more information\. Still to ask: Do you live in Fernhill\?/);
  assert.match(answer, /Open to everyone, no screening needed: .*Community Meal at St\. Brigid's Hall/);
  assert.equal(chat.cards.length, 0, "no partner call for this need");
  const agents = chat.engine.trace.events.filter((ev) => ev.kind === "agent" && ev.phase === "start").map((ev) => ev.agent);
  assert.deepEqual([...new Set(agents)], ["commons_desk_assistant", "eligibility_screener"]);
});

test("a callback request: asks the visitor to confirm, then records it with a reference", async () => {
  const reviewed = [];
  const chat = await desk({ confirm: async (items) => { reviewed.push(items); return true; } });
  const before = App.page.callbacks.requests.length;
  const answer = await chat.run("Please ask Benefits Enrollment Help to call me back tomorrow morning. I'm Lan, 555-0199.");
  assert.equal(reviewed.length, 1);
  assert.equal(reviewed[0][0].action, "request_callback");
  assert.deepEqual(reviewed[0][0].arguments, { serviceId: "benefits-enrollment-help", firstName: "Lan", phone: "555-0199", preferredTime: "morning" });
  assert.match(answer, /Callback request \*\*FC-[A-Z2-9]{4}\*\* recorded: Benefits Enrollment Help, Morning/);
  assert.equal(App.page.callbacks.requests.length, before + 1);
  assert.equal(chat.cards.length, 0);
});

test("a declined callback is reported as not sent", async () => {
  const chat = await desk({ confirm: async () => false });
  const before = App.page.callbacks.requests.length;
  const answer = await chat.run("Please ask the Tenant Legal Aid Clinic to call me back in the evening. I'm Sam, 555 0142 88.");
  assert.match(answer, /You declined, so nothing was sent\./);
  assert.equal(App.page.callbacks.requests.length, before);
});

test("missing callback details are asked for, never invented", async () => {
  const chat = await desk();
  const answer = await chat.run("Can the food bank call me back?");
  assert.match(answer, /To request a callback, tell me your first name, your phone number, the best time/);
});

test("what the desk cannot do is said plainly", async () => {
  const chat = await desk();
  const answer = await chat.run("Can you fill in and submit my food assistance application for me?");
  assert.match(answer, /^I can't do that here\. This desk cannot book appointments, apply for benefits for you/);
  assert.match(answer, /Benefits Enrollment Help/);
});

test("a declined consent card: the partner is not contacted and the answer says so", async () => {
  const chat = await desk({ consent: "decline" });
  const answer = await chat.run("Can a volunteer drive me to the clinic on Wednesday?");
  assert.match(answer, /You declined, so Fernhill Neighbor Exchange was not contacted\./);
  assert.ok(!chat.requests.some((request) => request.url.startsWith(`${PARTNER.base}/`)));
});

test("the partner request carries no name or phone number", async () => {
  const chat = await desk();
  await chat.run("I'm Lan, 555-0199. I need a ride to the clinic on Monday.");
  assert.equal(chat.cards.length, 1);
  assert.ok(!/Lan|555/.test(chat.cards[0].requestText), chat.cards[0].requestText);
});

test("an emergency gets the emergency line first", async () => {
  const chat = await desk();
  const answer = await chat.run("This is an emergency, my neighbor has chest pain");
  assert.match(answer.split("\n")[0], /call your local emergency number/);
});

test("the discovery index answers 'who else can help'", async () => {
  const chat = await desk();
  const answer = await chat.run("Who else can help? Are there other agent sites?");
  assert.match(answer, /Other open agentic websites that can help/);
  assert.match(answer, /Fernhill Neighbor Exchange.*I can ask this one, after your OK/);
  assert.match(answer, /Second Helping/);
});
