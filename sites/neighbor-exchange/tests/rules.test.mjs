// Unit tests of the exchange's deterministic rules: the volunteer finder and the match
// check. Expected values are worked out by hand from exchange-data.js.
import assert from "node:assert/strict";
import test from "node:test";
import { Clock } from "../js/calendar.js";
import { MatchBook } from "../js/match-book.js";
import { VolunteerFinder } from "../js/volunteer-finder.js";

// Tuesday, 8 December 2026.
const TUESDAY = new Date("2026-12-08T10:00:00");
Clock.fixed = "2026-12-08T10:00:00";

test("finder: a wheelchair user's ride on Tuesday puts Rosa's accessible van first", () => {
  const result = VolunteerFinder.find({ query: "Who can drive me to a clinic on Tuesday? I use a wheelchair." }, {}, TUESDAY);
  assert.equal(result.matches[0].id, "ride-rosa");
  assert.equal(result.matches[0].wheelchairAccessibleVehicle, true);
  assert.equal(result.matches[0].availableOnDay, true);
  assert.equal(result.matches[0].timesOnDay, "08:00–13:00");
  assert.deepEqual(result.understood.help, ["Rides to appointments"]);
  assert.equal(result.understood.wheelchairAccessible, true);
  assert.match(result.alsoAsk, /Commons Desk/, "a clinic is an official service too");
});

test("finder: the desk's field-only request keeps an accessibility need, so the accessible van ranks first", () => {
  const result = VolunteerFinder.find({ query: "Volunteer ride on Monday, wheelchair-accessible vehicle?" }, {}, TUESDAY);
  assert.equal(result.understood.wheelchairAccessible, true);
  assert.equal(result.matches[0].id, "ride-rosa");
});

test("finder: a Vietnamese-speaking driver on Monday is Minh", () => {
  const result = VolunteerFinder.find({ query: "I need a ride to the Eastside Free Clinic on Monday with a driver who speaks Vietnamese." }, {}, TUESDAY);
  assert.equal(result.matches[0].id, "ride-minh");
  assert.equal(result.matches[0].speaksRequestedLanguage, true);
  assert.equal(result.day.label, "Mon, Dec 14, 2026");
});

test("finder: 'I speak Vietnamese' with a ride request finds drivers, not interpreters", () => {
  const result = VolunteerFinder.find({ query: "Can someone drive me there on Monday? I speak Vietnamese." }, {}, TUESDAY);
  assert.deepEqual(result.understood.help, ["Rides to appointments"]);
  assert.equal(result.matches[0].id, "ride-minh");
  assert.ok(result.matches.every((match) => match.help === "Rides to appointments"));
});

test("finder: a language with no other need means an interpreter", () => {
  const result = VolunteerFinder.find({ query: "someone who speaks Arabic" }, {}, TUESDAY);
  assert.deepEqual(result.understood.help, ["Translation & interpreting"]);
  assert.equal(result.matches[0].id, "translate-samira");
});

test("finder: slots used on the page rank a full offer down", () => {
  const full = VolunteerFinder.find({ query: "ride on Tuesday", kind: "ride" }, { "ride-rosa": 3 }, TUESDAY);
  const rosa = full.matches.find((match) => match.id === "ride-rosa");
  assert.equal(rosa.slotsLeftThisWeek, 0);
  assert.notEqual(full.matches[0].id, "ride-rosa");
});

test("finder: emergencies get a safety answer; unknown needs list the kinds", () => {
  assert.match(VolunteerFinder.find({ query: "emergency, chest pain, need a ride" }, {}, TUESDAY).safety, /not emergency help/);
  const unknown = VolunteerFinder.find({ query: "xyzzy" }, {}, TUESDAY);
  assert.deepEqual(unknown.matches, []);
  assert.match(unknown.answer, /could not tell/);
});

test("match: each rule refuses with its own reason and records nothing", () => {
  const book = new MatchBook();
  const valid = { offerId: "ride-rosa", day: "thu", firstName: "Ana", phone: "555-0123" };
  assert.equal(book.check(valid).ok, true);
  const cases = [
    [{ offerId: "nope" }, "offerId"],
    [{ day: "someday" }, "day"],
    [{ day: "mon" }, "day"],
    [{ firstName: "" }, "firstName"],
    [{ firstName: "x".repeat(41) }, "firstName"],
    [{ phone: "abc" }, "phone"],
    [{ phone: "123" }, "phone"],
    [{ note: "x".repeat(201) }, "note"],
  ];
  for (const [patch, field] of cases) {
    const result = book.place({ ...valid, ...patch });
    assert.equal(result.ok, false, JSON.stringify(patch));
    assert.equal(result.field, field);
  }
  assert.equal(book.requests.length, 0);
  for (let i = 0; i < 3; i += 1) {
    assert.equal(book.place(valid).ok, true);
  }
  const full = book.place(valid);
  assert.equal(full.ok, false);
  assert.match(full.reason, /no free slots left this week/);
  assert.equal(book.slotsLeft("ride-rosa"), 0);
});
