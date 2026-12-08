# Response to codex review 1

Review: [codex-review-1.md](codex-review-1.md) (0 critical, 7 major, 4 minor). Every
finding was checked against the code; all were valid. Fixes and the tests that cover them:

| # | Finding | Fix | Evidence |
| --- | --- | --- | --- |
| M1 | Runtime accepts duplicate agent names and a mismatched `front_man` (R11) | New `sites/*/js/runtime-guard.js`: wraps `Engine.prototype._compile` before boot (`site.js`), for our network and every partner network; refuses duplicate names, a `front_man` that is not the front agent, and `class`/`toolbox` without a declared bundle. Runtime files unchanged | UNIT A boundary: "R11: the reference validator alone accepts…; the runtime guard refuses it at load", "R11 / I7: a partner with duplicate agents is refused at load…", "R11: a manifest whose front_man is not the network's front agent is refused"; E2E "Browser: a partner network with duplicate agents (runtime guard)…" |
| M2 | Redirects or an off-origin `hocon` reach an unapproved origin (R42) | The guard refuses an off-origin definition before fetching it; `RuntimeGuard.patchFetch` makes agent-artifact GETs use `redirect: "error"` (fail closed) | UNIT "R42: a definition on another origin is refused before it is fetched" (no request to it), "R42: every agent-artifact fetch refuses redirects" |
| M3 | `set-origins` allowed same-hostname loopback pairs (BYOK cookie) | Refuses two sites on one host name | `tools/set-origins.test.mjs` (`localhost:8080` + `localhost:8081` refused) |
| M4 | `get_desk_state` exposed the private neighborhood and callback PII to the model | `getState()` (both sites) holds no private details; requests made in this tab show only reference, what and when, and status (no name, phone or note) | UNIT A/B "model-visible state never holds…" |
| M5 | Scrubbed free text leaked fragments to the partner; privacy wording overpromised | The rule router builds partner requests only from recognized fields (`volunteerRequest`, `serviceRequest`); page notes, greetings, status line and README now say exactly what goes where, including what a partner's in-browser code sees | `tools/rule-model.test.mjs` "partner requests are built from recognized fields only, never free text"; A conversation "the partner request carries no name or phone number" |
| M6 | A refused form field could not be cleared | `watchFieldErrors` clears custom validity, `aria-invalid` and the message on `input`/`change`; errors are linked with `aria-describedby` | UNIT A/B "a refused form field clears as soon as the visitor corrects it" |
| M7 | Negations parsed as positive answers | Negation-aware `answersIn` (three-word window, self-negating phrases); conflicts stay unanswered | `tools/rule-model.test.mjs` "negations are read as negations, and conflicts are left unanswered" |
| m8 | Grid overflow at 320 px | `minmax(min(300px, 100%), 1fr)` (and the form rows) | E2E "no horizontal scrolling at 320 CSS px (WCAG reflow)" (both sites) |
| m9 | "Always confirms in a dialog" also implied page forms | README/CHECKLIST: assistant-made requests are confirmed; page forms are the visitor's direct action | README "What you can do", CHECKLIST R14 |
| m10 | Summary counted gaps and unverified production parts as met; I7 lacked browser evidence | CHECKLIST summary split into explicit status categories (verified locally / via runtime guard / pending hosting / runtime capability / N/A); browser-visible I7 cases added (invalid network, duplicate agents, denied origin, over budget) | CHECKLIST summary; E2E "Browser: …" I7 checks |
| m11 | "CSP on every page" excluded the generated bridge pages | Claims narrowed to the main pages; limitation listed | CHECKLIST R39 + "Known limitations" 4; SCOPE R39 |

Also found during the fixes: a test-registration hazard (`node:test` passes
`test("…", undefined)` silently). `tools/test-wiring.test.mjs` now fails on any test that
names a missing method.

After the fixes: `npm run check` OK (0 warnings, runtime identical), `npm run conformance`
OK, `npm test` **111 / 111**, `npm run test:e2e` **65 / 65**.
