// The rule model's text handling: whole-word intent matching, the privacy scrub applied
// to partner requests, and detail parsing. Both sites publish the same rule-model.js.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadRuleModel, SITE_DIRS } from "./conversation-harness.mjs";

const model = await loadRuleModel(SITE_DIRS.commonsDesk);

test("both sites publish the same rule model", async () => {
  const [a, b] = await Promise.all([
    readFile(`${SITE_DIRS.commonsDesk}/rule-model.js`, "utf8"),
    readFile(`${SITE_DIRS.neighborExchange}/rule-model.js`, "utf8"),
  ]);
  assert.equal(a, b);
});

test("intents match whole words only", () => {
  assert.equal(model.has("Can you provide food?", model.WORDS.volunteer), false, "'provide' is not 'ride'");
  assert.equal(model.has("I need a ride on Monday", model.WORDS.volunteer), true);
  assert.equal(model.has("Two rides next week", model.WORDS.volunteer), true);
  assert.equal(model.has("Are the clinics open?", model.WORDS.official), true);
  assert.equal(model.has("Do I qualify?", model.WORDS.eligibility), true);
});

test("the partner request loses names, phone numbers, emails and codes, but keeps dates and ages", () => {
  assert.equal(model.scrub("I'm Lan, 555-0199. I need a ride on 2026-12-14."), "I need a ride on 2026-12-14.");
  assert.equal(model.scrub("My name is Ana, call +1 (555) 123-4567 or ana@example.com"), "call or");
  assert.equal(model.scrub("I am 70 and need a ride"), "I am 70 and need a ride");
  assert.equal(model.scrub("Booking TW-7KQ2 please"), "Booking please");
});

test("details are read only when stated", () => {
  assert.equal(model.firstName("It's Monday tomorrow"), null);
  assert.equal(model.firstName("Hi, this is Sam."), "Sam");
  assert.equal(model.phone("On 2026-12-14 at 10"), null);
  assert.equal(model.phone("call 555 0142 88 please"), "555 0142 88");
  // The model runs in its own realm (as in the service worker), so compare plain data.
  const plain = (value) => JSON.parse(JSON.stringify(value));
  // Nothing is read from free text for eligibility: the screener asks every question.
  assert.deepEqual(plain(model.answersIn("I'm 70, I live alone in Fernhill on $1,200 a month, no insurance")), {});
  assert.deepEqual(plain(model.answersIn("What is open today?")), {});
});

test("no eligibility answer is ever read from free text (by design)", () => {
  const corpus = [
    "I live in Fernhill. I have a baby. I receive benefits. I rent. I am disabled. I have no insurance.",
    "I'm 70 with no insurance.", "I am 70 years old and I live alone.", "I earn $1,200 a month",
    // Counter-examples from codex reviews 2 to 7.
    "I am not uninsured and do not have a disability", "I do not have a disability or receive benefits", "I don’t receive benefits",
    "I might be disabled", "If I receive benefits, would I qualify?", "I lack a disability.", "My neighbor is disabled.",
    "My sister has a baby.", "I was disabled.", "I will receive benefits next year.", "I receive benefits. Actually, that is false.",
    "I used to say I am 70.", "I am 70. That was a quote from my neighbor.", "Assuming I am 70, show services.",
    "I am 1,000 dollars in debt.", "Unless I live alone, I cannot apply.", "I live alone. Actually, that is false.",
  ];
  for (const sentence of corpus) {
    assert.deepEqual(JSON.parse(JSON.stringify(model.answersIn(sentence))), {}, sentence);
  }
});

test("the screener never claims eligibility from a chat message: it asks", () => {
  // The screener's second step: it is given find_help's matches and checks each one.
  const find = { action: "x", requestId: "r", status: "succeeded", result: { matches: [
    { id: "senior-tax-help", name: "Free Tax Help for Seniors", whoCanUse: "Has eligibility rules: check with check_eligibility" },
  ] } };
  const step = model.respond({
    messages: [
      { role: "system", content: "You help the Fernhill Commons Desk assistant screen eligibility." },
      { role: "user", content: "Assuming I am 70, show tax help." },
      { role: "assistant", content: "" },
      { role: "tool", name: "website_find_help", content: JSON.stringify(find) },
    ],
    tools: [{ function: { name: "website_find_help" } }, { function: { name: "website_check_eligibility" } }],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(step.calls)), [{ name: "website_check_eligibility", args: { serviceId: "senior-tax-help" } }]);
});

test("partner requests are built from recognized fields only, never free text", () => {
  assert.equal(
    model.volunteerRequest("My name is Lan Nguyen, I need a ride to the clinic on Monday, I speak Vietnamese, I use a wheelchair. Code abc123, phone 555-0199"),
    "Volunteer ride on Monday, Vietnamese speaker, wheelchair-accessible vehicle?",
  );
  assert.equal(model.volunteerRequest("I am lan. Can someone help me? my code is abc123"), "Volunteer help?");
  // Accessibility needs survive however they are phrased (the Exchange finder's own words).
  assert.equal(model.volunteerRequest("I need a ride in an accessible vehicle with a ramp on Monday"), "Volunteer ride on Monday, wheelchair-accessible vehicle?");
  assert.equal(model.serviceRequest("I am Ana Silva. Where can I get free food this week? I speak Spanish"), "Free food services, staff who speak Spanish?");
  assert.equal(model.serviceRequest("Is the clinic or the food bank open on Saturday?"), "Free food and health services on Saturday?");
});

test("an unknown network gets an honest answer, not a guess", () => {
  const reply = model.respond({ messages: [{ role: "system", content: "x" }, { role: "user", content: "hi" }], tools: [] });
  assert.match(reply.content, /only knows the Fernhill agents/);
});

test("the stream is valid OpenAI-style server-sent events", () => {
  const body = model.toSse({ calls: [{ name: "website_find_help", args: { query: "food" } }, { name: "website_get_desk_state", args: {} }] });
  const events = body.trim().split("\n\n");
  assert.equal(events.at(-1), "data: [DONE]");
  const chunks = events.slice(0, -1).map((event) => JSON.parse(event.slice(6)));
  assert.deepEqual(chunks.map((chunk) => chunk.choices[0].delta.tool_calls?.[0]?.index ?? null), [0, 1, null]);
  assert.equal(chunks.at(-1).choices[0].finish_reason, "tool_calls");
  assert.ok(chunks.every((chunk) => chunk.model === "fernhill-rules-1"));
});
