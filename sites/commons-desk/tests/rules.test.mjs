// Unit tests of the desk's deterministic rules: the help finder, the eligibility
// screener, the callback check, the calendar, and the publish-time conformance checker.
// Amounts and boundaries are worked out by hand from town-data.js.
import assert from "node:assert/strict";
import test from "node:test";
import { CallbackBook } from "../js/callback-book.js";
import { Calendar } from "../js/calendar.js";
import { Eligibility } from "../js/eligibility.js";
import { HelpFinder } from "../js/help-finder.js";
import { TownData } from "../js/town-data.js";
import { NetworkChecks } from "../../../tools/conformance-check.mjs";

// Tuesday, 8 December 2026.
const TUESDAY = new Date("2026-12-08T10:00:00");

test("calendar: today, tomorrow and weekdays resolve to the next such date", () => {
  assert.deepEqual(Calendar.resolve("today", TUESDAY), { iso: "2026-12-08", label: "Tue, Dec 8, 2026", weekday: "tue", isToday: true });
  assert.equal(Calendar.resolve("tomorrow", TUESDAY).iso, "2026-12-09");
  assert.equal(Calendar.resolve("tue", TUESDAY).iso, "2026-12-08");
  assert.equal(Calendar.resolve("mon", TUESDAY).iso, "2026-12-14");
  assert.equal(Calendar.resolve("sat", TUESDAY).label, "Sat, Dec 12, 2026");
  assert.equal(Calendar.resolve("someday", TUESDAY), null);
  assert.equal(Calendar.dayInText(" food tonight "), "today");
  assert.equal(Calendar.dayInText(" on thursday please "), "thu");
  assert.equal(Calendar.dayInText(" no day here "), null);
  assert.equal(Calendar.hoursText([["00:00", "24:00"]]), "Open 24 hours");
  assert.ok(Calendar.isOpenAt({ tue: [["10:00", "14:00"]] }, "tue", "10:00"));
  assert.ok(!Calendar.isOpenAt({ tue: [["10:00", "14:00"]] }, "tue", "14:00"));
});

test("finder: food in Vietnamese on Tuesday puts the open, Vietnamese-speaking food bank first", () => {
  const result = HelpFinder.find({ query: "I need food on Tuesday, I speak Vietnamese" }, TUESDAY);
  assert.equal(result.matches[0].id, "fernhill-food-bank");
  assert.equal(result.matches[0].openOnDay, true);
  assert.equal(result.matches[0].hoursOnDay, "10:00–14:00");
  assert.equal(result.matches[0].openNow, true);
  assert.equal(result.matches[0].speaksRequestedLanguage, true);
  assert.deepEqual(result.understood.categories, ["Food"]);
  assert.equal(result.understood.language, "Vietnamese");
  assert.equal(result.safety, null);
  assert.ok(result.matches.every((match) => match.category === "Food"));
});

test("finder: a closed day gives the next opening", () => {
  const result = HelpFinder.find({ query: "legal help with my landlord", day: "mon" }, TUESDAY);
  const clinic = result.matches.find((match) => match.id === "tenant-legal-clinic");
  assert.equal(clinic.openOnDay, false);
  assert.equal(clinic.nextOpen, "Thu, Dec 17, 2026, 17:30–20:00");
});

test("finder: an emergency answer comes first, and volunteer help points to the exchange", () => {
  const emergency = HelpFinder.find({ query: "chest pain and I need a doctor" }, TUESDAY);
  assert.equal(emergency.safety, TownData.DESK.emergency);
  const ride = HelpFinder.find({ query: "I need a ride to the clinic and a translator" }, TUESDAY);
  assert.match(ride.alsoAsk, /Neighbor Exchange/);
});

test("finder: an age hint ranks down services whose age rule fails", () => {
  const result = HelpFinder.find({ query: "I'm 30 and need help with my taxes" }, TUESDAY);
  const seniors = result.matches.find((match) => match.id === "senior-tax-help");
  assert.match(seniors.ageNote, /Aged 60 or over/);
  assert.notEqual(result.matches[0].id, "senior-tax-help");
});

test("finder: nothing matches gives the list of kinds, not a guess", () => {
  const result = HelpFinder.find({ query: "xyzzy" }, TUESDAY);
  assert.deepEqual(result.matches, []);
  assert.match(result.answer, /could not match/);
});

test("eligibility: the income limit at its boundary, by household size", () => {
  assert.equal(Eligibility.incomeLimit(1), 2610);
  assert.equal(Eligibility.incomeLimit(2), 3525);
  assert.equal(Eligibility.incomeLimit(6), 7185);
  assert.equal(Eligibility.incomeLimit(8), 7185 + 2 * 915);
  const base = { fernhillResident: true, householdSize: 2 };
  assert.equal(Eligibility.check("fernhill-food-bank", { ...base, monthlyIncome: 3525 }).status, "likely_eligible");
  assert.equal(Eligibility.check("fernhill-food-bank", { ...base, monthlyIncome: 3526 }).status, "likely_not_eligible");
});

test("eligibility: missing answers become questions, never guesses", () => {
  const result = Eligibility.check("tenant-legal-clinic", { fernhillResident: true });
  assert.equal(result.status, "need_more_information");
  assert.deepEqual(result.questionsToAsk, [Eligibility.QUESTIONS.renter, Eligibility.QUESTIONS.householdSize, Eligibility.QUESTIONS.monthlyIncome]);
  assert.match(result.note, /Only the service can confirm/);
});

test("eligibility: any-of rules (bus pass) and age ranges (youth center)", () => {
  assert.equal(Eligibility.check("reduced-fare-bus-pass", { age: 65 }).status, "likely_eligible");
  assert.equal(Eligibility.check("reduced-fare-bus-pass", { age: 64 }).status, "need_more_information");
  assert.equal(Eligibility.check("reduced-fare-bus-pass", { age: 64, hasDisability: false, receivesBenefits: true }).status, "likely_eligible");
  assert.equal(Eligibility.check("reduced-fare-bus-pass", { age: 64, hasDisability: false, receivesBenefits: false }).status, "likely_not_eligible");
  assert.equal(Eligibility.check("youth-drop-in-center", { age: 14 }).status, "likely_eligible");
  assert.equal(Eligibility.check("youth-drop-in-center", { age: 25 }).status, "likely_not_eligible");
  assert.equal(Eligibility.check("st-brigid-community-meal", {}).openToEveryone, true);
  assert.equal(Eligibility.check("no-such-service", {}).ok, false);
});

test("callback: each rule refuses with its own reason and records nothing", () => {
  const book = new CallbackBook();
  const valid = { serviceId: "fernhill-food-bank", firstName: "Ana", phone: "555 0123", preferredTime: "evening" };
  assert.equal(book.check(valid).ok, true);
  const cases = [
    [{ serviceId: "st-brigid-community-meal" }, "serviceId"],
    [{ serviceId: "nope" }, "serviceId"],
    [{ firstName: " " }, "firstName"],
    [{ firstName: "x".repeat(41) }, "firstName"],
    [{ phone: "555-01a3" }, "phone"],
    [{ phone: "123456" }, "phone"],
    [{ preferredTime: "night" }, "preferredTime"],
    [{ note: "x".repeat(201) }, "note"],
  ];
  for (const [patch, field] of cases) {
    const result = book.place({ ...valid, ...patch });
    assert.equal(result.ok, false, JSON.stringify(patch));
    assert.equal(result.field, field);
  }
  assert.equal(book.requests.length, 0);
  // Limits are inclusive: a 40-character name and 7 and 15 digits are accepted.
  assert.equal(book.check({ ...valid, firstName: "x".repeat(40) }).ok, true);
  assert.equal(book.check({ ...valid, phone: "1234567" }).ok, true);
  assert.equal(book.check({ ...valid, phone: "+1 (555) 123-4567-89" }).ok, true);
  const receipt = book.place(valid);
  assert.equal(receipt.phone, "•••• 23");
  assert.equal(book.requests.length, 1);
});

test("conformance checker: catches what the spec rules out", () => {
  const good = {
    metadata: { description: "d" },
    link_labels: { "https://peer.example/net": "Peer" },
    commondefs: { replacement_strings: { x: "y" } },
    tools: [
      { name: "front", function: { description: "d", parameters: { type: "object", properties: { request: { type: "string" } }, required: ["request"] } }, instructions: "Hi {x}", tools: ["helper", "https://peer.example/net"] },
      { name: "helper", function: { description: "d", parameters: { type: "object", properties: {} } }, instructions: "Help", tools: [] },
    ],
  };
  const context = { frontMan: "front", allowedPeers: ["https://peer.example"], peerPolicy: "closed" };
  assert.deepEqual(NetworkChecks.network(good, "n", context), []);
  const variant = (change) => {
    const copy = JSON.parse(JSON.stringify(good));
    change(copy);
    return NetworkChecks.network(copy, "n", context).join(" ");
  };
  assert.match(variant((n) => n.tools.push(JSON.parse(JSON.stringify(n.tools[1])))), /duplicate agent name/);
  assert.match(variant((n) => n.tools[0].tools.push("ghost")), /does not define/);
  assert.match(variant((n) => { n.tools[0].instructions = "Hi {missing}"; }), /does not define/);
  assert.match(variant((n) => { n.link_labels = {}; }), /no link_labels entry/);
  assert.match(variant((n) => { n.tools[0].tools[1] = "https://other.example/net"; n.link_labels = { "https://other.example/net": "O" }; }), /allowed_peers does not list/);
  assert.match(variant((n) => { n.tools[0].tools[1] = "http://peer.example/net"; n.link_labels = { "http://peer.example/net": "P" }; }), /must use https/);
  assert.match(variant((n) => { n.tools[1].class = "x.Y"; }), /executable definitions/);
  assert.match(variant((n) => { n.tools[0].allow = { to_downstream: { sly_data: ["*"] } }; }), /explicitly named fields/);
  assert.match(variant((n) => { n.tools[0].instructions = "${HOME}"; }), /substitution/);
  assert.deepEqual(NetworkChecks.manifest({ networks: [{ name: "n", front_man: "f", hocon: "./n.network.json" }], llm_router: { base_url: "browser://mock", byok_router: "https://r.example/v1" }, peer_policy: { mode: "closed" }, allowed_peers: ["https://peer.example"] }), []);
  assert.match(NetworkChecks.manifest({ networks: [{ name: "n", hocon: "x" }], allowed_peers: ["https://peer.example/path"] }).join(" "), /front_man[\s\S]*llm_router[\s\S]*peer policy[\s\S]*not a bare origin/);
});
