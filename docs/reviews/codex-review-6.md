**M7 fails verification: MAJOR, not CRITICAL.** Offline Node probes loaded both files in a VM with `self = globalThis`, matching the harness. Both returned identical results: **16 unsupported positives across 26 inputs**, including controls.

Each counterexample below returned the shown output on both sites:

| Input | Output |
|---|---|
| `I lack a disability.` | `{"hasDisability":true}` |
| `I am free of disability.` | `{"hasDisability":true}` |
| `I doubt I am disabled.` | `{"hasDisability":true}` |
| `Assuming I receive benefits, show the rules.` | `{"receivesBenefits":true}` |
| `Provided I rent, show the rules.` | `{"renter":true}` |
| `"I am disabled" is an example sentence.` | `{"hasDisability":true}` |
| `The form says "no insurance".` | `{"uninsured":true}` |
| `Yeah right, I am disabled. /s` | `{"hasDisability":true}` |
| `My neighbor is disabled.` | `{"hasDisability":true}` |
| `My sister has a baby.` | `{"hasChildUnder3":true}` |
| `I was disabled.` | `{"hasDisability":true}` |
| `I had no insurance.` | `{"uninsured":true}` |
| `I will receive benefits next year.` | `{"receivesBenefits":true}` |
| `I am disabled. That was a quote from my neighbor.` | `{"hasDisability":true}` |
| `I receive benefits. Actually, that is false.` | `{"receivesBenefits":true}` |
| `I have a baby. He is twelve years old.` | `{"hasChildUnder3":true}` |

The parser still treats keyword mentions as current visitor facts without establishing subject, assertion, tense, or later retraction. The existing 10 tests—including the 3,040-sentence sweep—pass, but miss these cases.

The screening label and “only the service can confirm” limitation keep this below **CRITICAL**. It remains **MAJOR for this component**: ordinary inputs fabricate affirmative eligibility answers and can replace needed follow-up questions with misleading screening results.

No files changed; browser and end-to-end flows were not checked. Remaining risk: unsupported positives can produce “Likely eligible” screening results.