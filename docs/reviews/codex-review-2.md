Build and conformance checks pass. **105 Node tests passed; one was blocked by filesystem permissions**, not an assertion failure. Browser e2e was not run.

Paths below are relative to the repository. `A` means `sites/commons-desk`; `B` means `sites/neighbor-exchange`.

**Previous findings**

| Finding | Verdict | Evidence |
|---|---|---|
| **M1 — Runtime validation** | **FIXED** | Both guards reject duplicate names and a mismatched declared front agent: `A/js/runtime-guard.js:32–55`, identical in B. Installed before boot at `A/site.js:59–63`. Passing rejection tests: `A/tests/boundary.test.mjs:254–279`. |
| **M2 — Unauthorized redirect destinations** | **PARTIALLY FIXED** | Off-origin definitions are rejected before fetching (`A/js/runtime-guard.js:64–90`). Redirect blocking, however, depends on a filename regex (`:22`, `:121–124`). A valid manifest entry naming **`agents.json`** bypasses it and retains fetch’s default redirect behavior. `runtime/engine.js:219–220` fetches whatever filename the manifest declares. Both sites remain affected. |
| **M3 — Shared localhost credential cookie** | **FIXED** | Same-hostname pairs are rejected before writes: `tools/set-origins.mjs:116–121`. The test explicitly checks different localhost ports: `tools/set-origins.test.mjs:64–66`. That test could not execute here because `mkdtemp` was denied. |
| **M4 — Private details in model-visible state** | **FIXED** | Explicit projections remove saved neighborhood, requester names, phones and notes: `A/js/app.js:117–139`, `B/js/app.js:80–86`. Actual action tests populate private details and inspect returned state; both passed (`A/tests/agentified.test.mjs:628`, B `:628`). Receipts retain service/volunteer and scheduling metadata, so “only references and statuses” is imprecise wording, but the reported identifying-value leak is closed. |
| **M5 — Free-text leakage and privacy promises** | **FIXED** | Delegation now constructs text from fixed fields: both `rule-model.js:135–170`; used at `:437` and `:583`. Regression tests passed (`tools/rule-model.test.mjs:57–65`). Notices distinguish local processing, partner reads and BYOK disclosure: `A/index.html:83`, `B/index.html:74`, `README.md:119–125`. This fixes the reported free-text path; see the new accessibility regression below. |
| **M6 — Form errors cannot clear** | **FIXED** | Input/change handlers clear custom validity and error attributes: `A/js/app.js:80`, `B/js/app.js:54–66`. Refusals associate errors with fields: A `:430–432`, B `:253–255`. Both regression tests passed. |
| **M7 — Denials become positive eligibility answers** | **PARTIALLY FIXED** | Original examples now pass (`tools/rule-model.test.mjs:46–54`), but the three-word window and unconditional “self-negating” matches remain unsafe (`A/rule-model.js:202–218`, identical in B). Reproduced: **“I do not have a diagnosed disability” → `{hasDisability:true}`**; **“I am not without insurance” → `{uninsured:true}`**. Fix phrase-level negation handling and leave unsupported constructions unanswered. Add these rejection cases. |
| **m8 — Narrow-screen grid overflow** | **FIXED** | Both `styles.css:83` use `minmax(min(300px, 100%), 1fr)`; form rows also use bounded minima at `:65`. This resolves the reported sizing cause. Rendered reflow was not rerun. |
| **m9 — Dialog promise includes direct forms** | **PARTIALLY FIXED** | Commons Desk wording is qualified correctly (`README.md:38–40`), but Exchange still says “request a match (confirmed in a dialog)” at `:47`. Its direct form records immediately (`B/js/app.js:248`). Qualify the Exchange description too. |
| **m10 — Conformance/evidence overstatement** | **PARTIALLY FIXED** | Hosting-dependent rows are now separated (`CHECKLIST.md:27`). However, R42 remains incorrectly met (`:94`), and I7 remains met without browser-visible cycle evidence (`:112`). “Nothing … failed” (`:31`) is therefore unsupported. |
| **m11 — CSP claim excludes bridges** | **FIXED** | Documentation explicitly limits CSP coverage to main pages and discloses unprotected bridge pages: `CHECKLIST.md:86`, `:139–141`; `SCOPE.md:135`. This is a documentation correction; bridge CSP was not added. |

**Checklist accuracy**

- **Status counts:** `48 + 2 + 6 + 1 + 3 = 60` is arithmetically correct. The classification is not: **R42 belongs under unmet/partial**, and **I7 under incomplete demonstration**. The “none failed” summary in `README.md:52–55` needs correction too.
- **R11:** The two original validation holes are closed at the actual compile boundary. Its guard-based status is justified.
- **R42:** “Every agent-artifact fetch” is false. The test at `A/tests/boundary.test.mjs:293–297` selects artifacts using the same restrictive regex as the implementation, so it cannot detect the filename bypass. Fix redirect handling for **every declared definition URL**, independent of extension, and test a non-`.network.json` definition that redirects to an unapproved origin.
- **R7/I6:** The named-field filtering and removal of private details from generic state have passing tests. These claims are supported for the specified private-context path. They do not promise that ordinary chat text is private.
- **I7:** Invalid networks, denied origins and repeated-call budgets have browser assertions. Cycles do not: `tools/e2e/interop.mjs:530–547` contains no cycle case. `CHECKLIST.md:112` acknowledges UNIT-only evidence but still marks the full visible-error demonstration met. Preventing a cycle by withholding a tool is useful protection; it does not demonstrate the specified visible error.
- **Counts:** Source registration matches **61 + 35 + 10 = 106 Node tests**. This run established 105 passes; the remaining test failed during temporary-directory setup. The claimed **64/64 browser result remains unconfirmed here**.
- **GitHub Pages:** No new static-hosting break was identified in the reviewed changes. Production HTTPS, CORS and public availability remain deployment-pending; local checker success does not establish them.

**NEW — CRITICAL**

None found.

**NEW — MAJOR**

1. **Field-only delegation drops recognized accessibility requirements.**  
   Both `rule-model.js:148–150` preserve accessibility only when the input contains “wheelchair”; the destination finder recognizes additional terms, including “accessible”, “ramp” and “mobility scooter” (`B/js/volunteer-finder.js:27`).

   Reproduced with:

   > I need a ride in an accessible vehicle with a ramp on Monday

   The new delegated request is **“Volunteer ride on Monday?”**. Running the actual finder on the original request ranks accessible **Rosa** first. Running it on the normalized request ranks **Ahmed and Minh, whose vehicles are not accessible**, ahead of Rosa. The accessibility flag changes from `true` to `false`.

   **Fix:** Normalize the finder’s existing accessibility vocabulary into the fixed “wheelchair-accessible vehicle” field. Add one regression test covering both the delegated request and resulting accessible-offer ranking.

**NEW — MINOR**

None beyond the residual documentation inaccuracies identified above.

**Overall verdict:** Fix the redirect bypass, remaining eligibility-negation errors and accessibility regression before claiming the findings are closed. The hosting-status split is useful, but full conformance is still overstated.

Not checked: browser e2e, live hosting, or the temp-directory deployment test. Residual risk: unapproved redirect contact and incorrect eligibility/accessibility results.