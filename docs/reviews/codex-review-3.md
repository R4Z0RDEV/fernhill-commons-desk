**Two MAJOR issues remain; no CRITICAL issue found.** The 35 targeted Node tests pass, but additional offline reproductions expose gaps.

`A` = `sites/commons-desk`; `B` = `sites/neighbor-exchange`. Their guard and rule-model files are identical.

| Open point | Verdict | Verification |
|---|---|---|
| **M2 — redirect bypass** | **PARTIALLY FIXED** | Plain `agents.json` is protected. **`agents.json?v=1` still uses `redirect: "follow"`**, reproduced in both sites. Registration preserves the query (`A/B/js/runtime-guard.js:110`), while lookup removes it (`:37–39`), so the URLs never match. The regression test only covers the queryless name (`A/tests/boundary.test.mjs:294–302`). |
| **M7 — negation** | **PARTIALLY FIXED** | Both named examples correctly return `{}`, covered at `tools/rule-model.test.mjs:56–57`. However, **“I do not have a disability or receive benefits” → `{hasDisability:false, receivesBenefits:true}`**, reproduced in both sites. Splitting the clause at “or” loses the governing negation (`A/B/rule-model.js:205–215`, `:265–267`). |
| **Accessibility vocabulary regression** | **FIXED** | The normalizer preserves accessible/ramp/mobility-scooter requirements (`A/B/rule-model.js:147–150`). Reproduced the original request through the actual finder: accessibility remains `true`, and `ride-rosa` ranks first. Tests: `tools/rule-model.test.mjs:68`; `B/tests/rules.test.mjs:24–27`. |
| **m9 — Exchange README wording** | **FIXED** | `README.md:47` now distinguishes assistant confirmation from the visitor’s direct form action. |
| **m10 — R42 status / I7 browser evidence** | **PARTIALLY FIXED** | **I7 evidence is now present:** browser assertion checks the cycle trace and rendered activity log (`tools/e2e/interop.mjs:488–490`); saved passing evidence exists (`docs/evidence/e2e-summary.txt:38`). **R42 remains overstated** at `CHECKLIST.md:94` because M2 survives. Consequently, the summary claims at `README.md:52–55` and `CHECKLIST.md:25–31` remain unsupported. |

The remaining **MAJOR** issues are the redirect bypass and incorrect positive eligibility answer.

Not checked: fresh browser execution, network redirects, or a repository-wide audit. No Git metadata was available to establish the complete changed-file set.