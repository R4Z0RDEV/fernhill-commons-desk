# Response to codex review 2 (confirmation review)

Review: [codex-review-2.md](codex-review-2.md). It confirmed 7 of 11 findings fixed (M1,
M3, M4, M5, M6, m8, m11), marked 4 partially fixed, and found 1 new major issue. All five
open points were checked against the code, found valid, and fixed:

| Finding | Fix | Evidence |
| --- | --- | --- |
| **M2, partial**: redirect blocking keyed on file names (`agents.json` bypassed it); the test shared that blind spot | `RuntimeGuard` records every declared definition URL at the compile step and refuses redirects for it, whatever its name (`isArtifact`) | UNIT "R42: every agent-artifact fetch refuses redirects, whatever the definition's file name": the partner declares `agents.json`, and **every** request to the partner is checked (not selected by the guard's own rule) |
| **M7, partial**: "do not have a diagnosed disability" and "not without insurance" read as yes | Negation now reaches across the whole clause (to a comma, full stop or but/and/or), and a negated self-negating phrase (a double negative) leaves the answer unanswered | `tools/rule-model.test.mjs` "negations are read as negations…", with both counter-examples → `{}` (the screener asks) |
| **New major**: field-only partner requests dropped "accessible"/"ramp" needs | `volunteerRequest` uses the Exchange finder's own accessibility words | `tools/rule-model.test.mjs` (request keeps "wheelchair-accessible vehicle"); B `rules.test.mjs` "the desk's field-only request keeps an accessibility need, so the accessible van ranks first" |
| **m9, partial**: the Exchange's README line still said "confirmed in a dialog" | Qualified like the Desk's | README "What you can do" |
| **m10, partial**: R42 status; I7 cycle had no browser evidence | R42 is now met through the guard, with the bypass closed. The cycle stop is visible in the browser: the runtime withholds the partner's tool back to a network in the call chain, and the activity log shows "Stopped: already visited in this request (…)" | E2E "Browser: the cycle back to the calling network is stopped, and the activity log shows it" |

Wording nit (M4 "only references and statuses") corrected to "reference, what and when,
and status; never names, phones or notes".

Codex could not run `tools/set-origins.test.mjs` in its read-only sandbox (`mkdtemp`
denied); it passes here.

After the fixes: `npm run check` OK (0 warnings, runtime identical), `npm run conformance`
OK, `npm test` **111 / 111**, `npm run test:e2e` **65 / 65**.

## Follow-up: targeted verification (review 3)

A third, targeted codex pass ([codex-review-3.md](codex-review-3.md)) confirmed the
accessibility regression, m9 and the I7 browser evidence fixed, and found two remaining
edge cases, both reproduced and fixed:

| Finding | Fix | Evidence |
| --- | --- | --- |
| M2: a definition URL with a query (`agents.json?v=1`) still followed redirects (registration kept the query, lookup dropped it) | One normalization (`RuntimeGuard.key`: absolute, no fragment, query kept) for both registration and lookup | UNIT "R42: every agent-artifact fetch refuses redirects, whatever the definition's name" × 3 (`./agents.json`, `./agents.json?v=1`, `agents.json?v=2#top`) |
| M7: "I do not have a disability or receive benefits" → benefits yes (the clause split at "or" dropped the negation) | "and"/"or" end a clause only before a new subject ("and I…"); a self-negating phrase is doubly negated only by a negation right before it | `tools/rule-model.test.mjs`: that sentence → `{hasDisability: false}`; plus "…and I am disabled", "…and I don't get benefits", "I rent and I am disabled" |

## Follow-up: review 4

A fourth, targeted pass ([codex-review-4.md](codex-review-4.md)) found two deeper cases,
both reproduced and fixed:

| Finding | Fix | Evidence |
| --- | --- | --- |
| M2: a protocol-relative definition (`//peer.example/agents.json?v=1`) is fetched by the runtime as `<base>//peer.example/…` (it appends the value to the base), which the guard resolved differently | The guard now computes the definition URL with the runtime's own `resolveUrl`, so it registers exactly what is fetched; and, as a backstop, every GET made while a network is being compiled refuses redirects | UNIT "R42: every agent-artifact fetch refuses redirects…" now also for `//peer.example/agents.json?v=1` |
| M7: "I neither have a disability nor receive benefits" → disability yes; "I don’t receive benefits" (typographic apostrophe) → benefits yes | Typographic apostrophes are normalized; the negation list covers neither/nor, haven't, didn't, wasn't, can't, won't, …; a plain positive now needs a clause with **no** negation anywhere in it | `tools/rule-model.test.mjs` "property: a negated statement never becomes a positive answer" (16 negated sentences, none may give a yes) |

**A note on process.** While applying these fixes, a bad edit script truncated
`rule-model.js` (it opened the file for writing before reading it). There was no git
history, so the file was rebuilt from the original design plus every recorded change. The
suites that pin its behavior (10 + 5 whole-conversation tests, the rule-model tests and the
browser suite) all pass on the rebuilt file.

After these fixes: `npm run check` OK, `npm run conformance` OK, `npm test` **111 / 111**,
`npm run test:e2e` **65 / 65**.

## Follow-up: review 5

[codex-review-5.md](codex-review-5.md) confirmed **M2 fixed** (250 definition-URL forms
through the real compile path; all 480 fetches used `redirect: "error"`). For M7 it found
hedged and conditional sentences read as yes ("I might be disabled", "If I receive
benefits, would I qualify?", "I do not, currently, receive benefits", "I do not think I
have no insurance").

Instead of chasing phrasings, eligibility reading is now conservative by construction
(`readSentence` / `readClause` in `rule-model.js`):
- a hedged, conditional, qualified, time-shifted or questioned sentence states nothing;
- a clause ends only at "but", ";" or a new subject, never at a bare comma;
- a self-negating phrase ("no insurance") counts unless the clause negates again; its
  negation still governs what follows it ("do not have a disability or receive benefits");
- a plain yes needs a clause with no other negation; a contradicting mention makes the
  field unclear.

Everything unclear is left unanswered, and the screener asks. Evidence:
`tools/rule-model.test.mjs` "property sweep: no negated, hedged or qualified statement
yields a yes (3,040 sentences)", which also checks that every plain statement is still
read.

## Follow-up: review 6, a design change

[codex-review-6.md](codex-review-6.md) found new counter-examples of another kind: third
person ("My neighbor is disabled"), tense ("I was disabled", "I will receive benefits"),
quotes and irony, retractions ("Actually, that is false") and lexical negation ("I lack a
disability"). These show the real limit: keyword parsing cannot establish who a statement
is about, when, or whether it is meant. Patching phrasings would never close it.

**Resolution (by design):** the rule router no longer infers any yes/no eligibility
answer, or an income, from free text. It reads only an unambiguous first-person,
present-tense age ("I'm 70") and "I live alone". The screener lists the remaining
questions, and points to the page's structured *Check eligibility* form, which screens
exactly. It can under-answer, but it cannot fabricate a "Likely eligible". With a key, a
real model can still converse about eligibility. This **supersedes** the review-5
negation-aware reader and its 3,040-sentence property test: that code path no longer
exists.

Evidence: `tools/rule-model.test.mjs` "no yes/no answer and no income is ever read from
free text (by design)" (every counter-example from reviews 2–6, plus plain statements) and
"age is read only from a plain first-person statement"; E2E now expects the screener's
question ("Eastside Free Clinic: Need more information. Still to ask: Are you without
health insurance…").

## Follow-up: review 7, the final step

[codex-review-7.md](codex-review-7.md) confirmed that no yes/no field or income can be
produced any more, but showed that even the age reader can be misled ("I used to say I am
70", "Assuming I am 70…", "I am 1,000 dollars in debt"), and that an age-ruled service could
then show "Likely eligible".

**Final resolution:** `answersIn` reads **nothing** from free text (it returns `{}`). The
screener calls `check_eligibility` with the service id only, so every rule comes back as a
question, and the visitor is pointed to the page's exact *Check eligibility* form. A
fabricated eligibility result is impossible by construction, not by pattern coverage.

Evidence: `tools/rule-model.test.mjs` "no eligibility answer is ever read from free text
(by design)" (every counter-example from reviews 2–7) and "the screener never claims
eligibility from a chat message: it asks" (codex's "Assuming I am 70, show tax help." →
`check_eligibility {serviceId}` only).

After this: `npm run check` OK, `npm run conformance` OK, `npm test` **111 / 111**,
`npm run test:e2e` **65 / 65**.

## Closing review (review 8)

[codex-review-8-closing.md](codex-review-8-closing.md): **CRITICAL: none. MAJOR: none.**
M7 passes structurally (198 cases: both sites × every ruled service × 11 inputs, all
"Need more information"), and all earlier findings are fixed or honestly documented. Its
one MINOR item (a stale limitations line in README.md about duplicate-name checking) was
fixed. Codex could not run `tools/set-origins.test.mjs` in its read-only sandbox; it passes
locally.
