Both named examples pass, but **both areas remain NOT FIXED** under additional offline Node probes. Results match across both sites.

| Fix | Verdict | Evidence |
|---|---|---|
| **M2** | **NOT FIXED** | Query/fragment examples use `redirect: "error"`. However, declaring `//peer.example/agents.json?v=1` at base `https://peer.example` makes the actual Engine fetch `https://peer.example//peer.example/agents.json?v=1` with **`redirect: "follow"`**. Guard registration uses URL resolution; runtime fetching uses concatenation. |
| **M7** | **NOT FIXED** | Original sentence now returns `{hasDisability:false}` correctly. But **“I neither have a disability nor receive benefits” → `{hasDisability:true}`**, and **“I don’t receive benefits” → `{receivesBenefits:true}`** (curly apostrophe). Both assert unstated positives. |

**Two MAJOR issues remain; no CRITICAL issue found in these areas.** Existing targeted tests: **30/30 passed**, despite these additional reproductions.

Not checked: live redirects or browser execution. No files changed.