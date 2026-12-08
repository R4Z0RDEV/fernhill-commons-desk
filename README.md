# Fernhill Commons: two open agentic websites that help each other help people

**Fernhill Commons Desk** (a town's civic help desk) and **Fernhill Neighbor Exchange** (a
volunteer exchange) are two static websites on two different origins. Each publishes its
own agent network as public JSON, runs it in the visitor's browser, and, after the visitor
agrees on a consent card, loads the *other* site's agents from their own site to answer
together. There is no platform in the middle, no server, no account and no API key needed.

> A resident types: *"I'm 70 with no insurance. Do I qualify for the free clinic, and can
> someone drive me there on Monday? I speak Vietnamese."*
>
> The desk's front agent finds the clinic and its Monday hours. Its internal
> **eligibility screener** checks the clinic's published rules and lists the questions to
> answer (with no key it never guesses an answer from a chat message; the page's *Check
> eligibility* form gives an exact screening). Then, after a card that
> names `localhost:8081` and shows the exact request, it loads the **Neighbor Exchange's**
> network into this same tab. That network reads the exchange's volunteer board through
> its own site's action bridge and answers: *Minh T., rides on Monday 09:00–15:00, speaks
> Vietnamese*. Only the visitor's neighborhood crossed to the other site. Their name and
> phone number did not.

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/) to
the [Worldwide Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)
(Profile 0.3). Themes: **Social Good**, **Web**, **AI**. All data is invented for a
fictional town.

| | |
| --- | --- |
| ![Commons Desk home](docs/screenshots/commons-desk-home.png) | ![The desk's answer after the partner call](docs/screenshots/commons-desk-assistant-after-partner-call.png) |
| ![Activity log](docs/screenshots/commons-desk-activity-log.png) | ![Callback receipt](docs/screenshots/commons-desk-callback-receipt.png) |

## What you can do

**On the Commons Desk** (`sites/commons-desk/`):
- **Find help** in plain words (no AI needed): food, shelter, health, legal aid, benefits,
  digital help, transport, families, ranked by what is open on the day, language and
  step-free access. Emergency words get the emergency line first.
- **Check eligibility** against each service's published rules. Missing answers come
  back as questions, never guesses.
- **Request a callback**. It is a demo: the request stays in the tab. When the assistant
  makes one, the visitor confirms it in a dialog that shows the destination and every
  detail first; the page's own form is the visitor's direct action.
- **Ask the assistant**: a two-agent network (front desk + eligibility screener) that can
  ask the Neighbor Exchange's agents for volunteer help.
- **Discover** other agent sites: `directory.json`, a small published discovery index.

**On the Neighbor Exchange** (`sites/neighbor-exchange/`): find volunteers for rides
(including a wheelchair-accessible van), grocery runs, tech help, translation, forms and
friendly visits; request a match (when the assistant makes the request, the visitor confirms it in a dialog; the page form is the visitor's direct action); and ask the Commons Desk's
agents about official services.

## How it conforms

**60 requirement rows** from the spec and the challenge, none failed: 48 met and verified
locally; 2 met through the site's runtime guard (where the reference runtime alone falls
short); 6 met locally with the production-hosting part checked after deployment; 1 runtime
capability we don't exercise (MCP); and 3 N/A (optional features we don't use). Every row
is mapped to code and to a test in **[CHECKLIST.md](CHECKLIST.md)**. The contract we derived from
the spec is in **[SCOPE.md](SCOPE.md)**.

| Gate | Command | Result |
| --- | --- | --- |
| The challenge's own validator (`build_network.mjs --check`) + runtime byte-identical to the reference | `npm run check` | 0 errors, **0 warnings** on both sites |
| Our stricter artifact checker (also checks a live URL's CORS, HTTPS and bridge framing) | `npm run conformance` | both sites conform |
| Node tests on the real runtime: network rules, site actions, dialogs, cross-site boundaries, whole conversations, deployment tooling | `npm test` | **111 / 111** |
| Headless Chrome, two origins, real bridge frames, CSP + Trusted Types, keyless and BYOK paths, request logs, no internet | `npm run test:e2e` | **65 / 65** |

The essentials, in the spec's terms:

- **Portable network (§2).** HOCON sources (`*.hocon`) build into resolved, data-only
  `*.network.json` files, declared in each `agent-manifest.json`. Private context is
  deny-by-default; the desk's front agent names exactly one field that may leave
  (`neighborhood`).
- **Browser execution (§3).** The challenge's reference browser runtime, **copied
  unchanged** (a check verifies every byte). Peer networks are fetched by URL, matched by
  exact name, validated, and run in the caller's tab after consent, under per-message
  budgets. Cross-site reads go through each site's action bridge, on its own origin.
- **Pluggable inference (§4).** The **published default router needs no key**: a service
  worker on each site's own origin (`sw.js`) answers OpenAI-compatible
  `chat/completions` from a deterministic rule model (`rule-model.js`) inside the browser.
  It is not an AI, and it says so everywhere. A visitor can bring their own key (hosted Otari by
  default, or any OpenAI-compatible router that allows CORS); the key goes only to that
  router, never to the partner site.
- **Safety and privacy (§5).** Consent before any contact with the other origin; no
  `write` actions (every change the assistant can make is `irreversible`, so it is always
  reviewed first); fail
  closed with honest messages; a strict CSP with Trusted Types and zero third-party
  scripts; a **runtime guard** (`js/runtime-guard.js`) that adds two spec checks the
  reference runtime lacks (duplicate agents and front-agent mismatch; off-origin
  definitions and redirects) for every network, ours and partners'; and an **activity log** of every model call, tool, consent decision, peer hop
  and private-context field that crossed (keys and personal values never shown).

## Run it locally

Needs **Node.js 22+** (the challenge's tooling is Node-based) and, for the browser test,
Google Chrome. No `npm install`: there are no dependencies.

```shell
npm run serve      # serves both sites: http://127.0.0.1:8080/ and http://localhost:8081/
```

Open **http://127.0.0.1:8080/** (Commons Desk) and **http://localhost:8081/** (Neighbor
Exchange). The two host names are two origins, as two hosted sites are. Try these in the
assistant:

- *I'm 70 with no insurance. Do I qualify for the free clinic, and can someone drive me there on Monday? I speak Vietnamese.*
- *Please ask Benefits Enrollment Help to call me back tomorrow morning. I'm Lan, 555-0199.*
- *Who else can help? Are there other agent sites?*
- On the Exchange: *Who can drive me to a clinic on Tuesday? I use a wheelchair.*

To use a real model, open **⚙ AI model settings** and paste a key (Otari, OpenRouter,
OpenAI or any OpenAI-compatible router that allows browser calls). On `localhost` and
`127.0.0.1` the runtime also keeps saved keys in a cookie for that host name, so use a key
with a spending limit; afterwards select **Delete setup** and close the tab.

What goes where:
- **No key:** messages are answered by the rule router inside the browser and are not
  sent to any server.
- **With a key:** the visitor's messages and the page data the assistant reads go to the AI
  provider they chose, and the key goes only there.
- **The partner, after the visitor allows it on the card:** the browser downloads the
  partner's public agent files, and the partner's agents and shared reads (its own code,
  from its origin) run in this tab. They receive only the request shown on the card,
  which the rule router builds from recognized fields (kind of help, day, language,
  wheelchair need), never from free text, plus one private-context field (`neighborhood`).
  The partner's server never receives the key, the chat or any request text.
- **Model-visible page state** never includes the visitor's saved private details.

```shell
npm run check         # reference validator, no warnings allowed, runtime unchanged
npm run conformance   # our stricter checker on both site folders
npm test              # 111 Node tests
npm run test:e2e      # 65 browser checks (needs Chrome; ports 8080, 8081, 8791, 9792 free)
npm run build         # rebuild *.network.json and the generated files after editing a .hocon or manifest
```

## Architecture

```text
 visitor's browser, on the Commons Desk page (origin A)
 ┌───────────────────────────────────────────────────────────────────────────────┐
 │ index.html + js/app.js  ── the page's own features (work without any AI)     │
 │ site.js ── boots runtime/ (reference runtime, unchanged)                      │
 │   ├─ agents of fernhill_commons_desk.network.json (A's, run here)             │
 │   │    ├─ website_* tools → site-actions.js → App.page (same code as buttons) │
 │   │    └─ partner tool → consent card → fetch B's manifest + network (CORS)   │
 │   │                         → validate → run B's agents HERE                  │
 │   │                         → B's shared reads run in a hidden frame on B     │
 │   │                           (B/bridge/action-bridge.html → bridge-actions.js)│
 │   ├─ model calls → A's default router: sw.js + rule-model.js (in this browser)│
 │   │                or, with a key, the visitor's chosen router (BYOK)         │
 │   └─ trace → js/activity-ledger.js (activity log)                             │
 └───────────────────────────────────────────────────────────────────────────────┘
          static files only: GitHub Pages (A)          static files only: (B)
```

The same holds in reverse on the Neighbor Exchange's page.

| Path | What it is |
| --- | --- |
| `sites/<site>/index.html`, `styles.css`, `js/` | The site: the page, its data (`town-data.js`, `exchange-data.js`), rules (`help-finder.js`, `eligibility.js`, `volunteer-finder.js`) and operations (`app.js`) |
| `sites/<site>/<network>.hocon` | The agent network's source (Neuro SAN HOCON) |
| `sites/<site>/<network>.network.json` | Generated: the resolved, published network |
| `sites/<site>/agent-manifest.json`, `links.json` | The public manifest and peer-link map |
| `sites/<site>/site-actions.js`, `bridge/bridge-actions.js` | Site actions for this page's agents; reads shared with other agent sites |
| `sites/<site>/site.js` | Boots the runtime, confirmation dialog, consent focus, private context, badge relabel |
| `sites/<site>/sw.js`, `rule-model.js`, `js/rule-router.js` | The keyless default router (service worker + rule model) |
| `sites/<site>/runtime/` | The reference runtime, unchanged (Apache-2.0) |
| `sites/<site>/.well-known/`, `agent-mcp.json`, `bridge/action-bridge.html`, `bridge/agent-manifest.json` | Generated discovery and bridge files |
| `sites/commons-desk/directory.json` | Published discovery index of agentic civic sites |
| `vendor/agentify-website/` | The challenge's reference runtime, build/serve/check scripts and templates (Apache-2.0, commit `7fe6586`) |
| `tools/` | Build/check, conformance checker, local server, origin rewriting, browser and conversation test harnesses |
| `deploy.config.json` | The two sites' base URLs (local by default; `tools/set-origins.mjs` changes them) |

**Why these choices**

- *Reference runtime, unchanged, plus a guard.* Using the challenge's own runtime byte for
  byte keeps our sites compatible with every site built the same way. Where the runtime
  misses a spec check, `js/runtime-guard.js` adds it from site code, at the runtime's
  compile step, without editing the runtime's files.
- *No `write` actions.* The spec asks that writes be shown to the visitor first. The
  runtime runs `write` actions without a dialog, so every change here is `irreversible`
  and always reviewed.
- *A rule router instead of the runtime's mock.* The runtime's mock router calls every
  tool once and prints raw JSON. Ours goes through the runtime's real inference path
  (streaming, tool calls, delegation, consent) and gives readable, grounded answers, still
  with no key and nothing sent.
- *Deny by default.* The exchange's network allows no private field out; the desk's allows
  one, for a reason the visitor is told.
- *Metering, honestly.* Pay-per-call is outside the spec's interoperability scope, so we do
  not invent a payment protocol. The activity log's per-message meters (model calls, tool
  calls, peer networks, origins contacted) are where such an extension would attach.

## Deploying

The two sites must be on **different origins**. See **[SUBMISSION.md](SUBMISSION.md)** for
the steps (GitHub Pages under two owners, or GitHub Pages plus Cloudflare Pages/Netlify),
then `node tools/set-origins.mjs --commons-desk <URL> --neighbor-exchange <URL>`, which
rewrites every cross-reference and rebuilds, and
`node tools/conformance-check.mjs --url <URL>` to check the live sites.

## Limitations

See the end of [CHECKLIST.md](CHECKLIST.md). In short:
- two spec checks the reference runtime lacks (duplicate agents and front-agent mismatch;
  off-origin definitions and redirects) are enforced by this site's runtime guard, at
  load, for our network and every partner's, rather than by the runtime itself;
- most budgets are runtime constants;
- the generated bridge pages carry no CSP;
- the default router is rules, not AI, and reads no eligibility answers from chat;
- data and requests are demo-only.

The review history is in [docs/reviews/](docs/reviews/) and the test evidence in
[docs/evidence/](docs/evidence/).

## License

MIT ([LICENSE](LICENSE)) for this project. The reference runtime and tooling under
`vendor/` and each `sites/*/runtime/` are Apache-2.0 ([NOTICE.md](NOTICE.md)).
