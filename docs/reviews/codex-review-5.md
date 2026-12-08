1. **Redirect guard: FIXED in tested cases.** Offline Node probes used the real `_compile` → `resolveUrl` → fetch path on both sites: **250 cases**, covering all requested URL forms. Of these, 240 compiled with all **480 fetches using `redirect: "error"`**; 10 were refused before fetching. No `"follow"` bypass found.

2. **`answersIn`: NOT FIXED — MAJOR remains on both sites.** Reproduced offline:

   | Sentence | Incorrect output |
   |---|---|
   | “I might be disabled” | `{hasDisability:true}` |
   | “If I receive benefits, would I qualify?” | `{receivesBenefits:true}` |
   | “I do not, currently, receive benefits” | `{receivesBenefits:true}` |
   | “I do not think I have no insurance” | `{uninsured:true}` |

The review-4 examples now pass. Existing targeted tests also pass **31/31**, despite these counterexamples. **One MAJOR issue remains; no CRITICAL issue found in these two areas.**

No files changed. Live redirects/browser execution were not checked; URL coverage is finite.