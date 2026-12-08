# SCOPE — the contract

This file was written **before any code**. It lists every requirement this build has to
meet. The contract is the *Minimum Viable Specification for a Worldwide Agentic Web*,
**MVP Profile 0.3** (18 November 2026, Cognizant AI Lab), at
`docs/worldwide_agentic_web_mvp_spec.md` in
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web). It was
read from a clone of that repository taken on 2026-12-08. The challenge README's "What"
section adds four site-level requirements (C1–C4 below).

`CHECKLIST.md` maps each ID below to the file, endpoint or test that implements it.

Keyword levels are those of the spec (RFC 2119). **MUST** rows are hard requirements.
**SHOULD/MAY** rows are in scope when marked *(adopted)*. Rows marked **N/A** are
optional features this site does not use, with the reason.

## What we are building

**Fernhill Commons**: two open agentic websites on **two different origins**, for a
fictional town. Agents on one site discover and use the agents on the other.

| | Site A: **Fernhill Commons Desk** | Site B: **Fernhill Neighbor Exchange** |
| --- | --- | --- |
| Role | The town's civic help desk: food, shelter, health, legal aid, benefits, digital help, transport | A volunteer exchange: neighbors offer rides to appointments, grocery runs, phone/tech help, translation, form-filling help |
| Network | `fernhill_commons_desk`: **two agents**: `commons_desk_assistant` (front) + `eligibility_screener` (specialist) | `fernhill_neighbor_exchange`: `neighbor_exchange_assistant` (front) |
| Calls | Site B's network, after a consent card | Site A's network, after a consent card |
| Shares with other sites (bridge) | read-only `find_help` | read-only `find_volunteer_help`, `get_exchange_info` |
| Real work on its own page | Rule-based help finder, eligibility screener, **callback request** (irreversible, confirmed) | Volunteer board, **match request** (irreversible, confirmed) |

**Social-good angle:** a resident in need asks one question ("I'm 70, I need food and a
ride to the clinic on Tuesday, I speak Vietnamese"). The desk's agent finds the official
services and checks eligibility. With consent, it loads the neighbor exchange's agent
network into the same browser to find a volunteer driver who speaks Vietnamese. No
central platform, no server, no account: just two static websites and the visitor's own
browser.

**Discovery angle (the team's sweet spot):** each site publishes its manifest, its
resolved network, `links.json` and the `.well-known/` discovery files. Site A also
publishes `directory.json`, a small discovery index of agentic civic sites, with a read
action and a page panel over it. The network URL convention (§3.2) works as the address,
the consent card works as the trust gate, and no registry is needed.

**Deterministic offline mode:** each site's published default router needs no key and
sends nothing anywhere. It is a service worker on the site's own origin (`sw.js`) that
answers OpenAI-compatible `chat/completions` from a deterministic rule model
(`rule-model.js`). The whole network therefore runs offline, through the runtime's real
inference path: streaming, tool calls, delegation, consent cards, cross-origin peer
loading, private-context filtering and limits. A visitor who adds a key in ⚙ AI model
settings moves to BYOK (hosted Otari by default, or any OpenAI-compatible router that
allows CORS). Each page also has rule-based finders that give useful answers with no AI
at all.

*Revised during the build:* this file first planned the runtime's built-in `browser://mock`
router as the default. In the browser that router calls every tool once and prints raw
JSON, a poor and confusing answer for a visitor, so it was replaced by the rule router
above. Spec §4 lets a site publish any default router "that work[s] without a
visitor-supplied key", including infrastructure the site controls.

**Pay-per-call / x402-style metering:** the spec puts monetization outside the
interoperability requirements (§1.1, "Publisher operations"), so we do **not** invent a
payment protocol. What we ship instead is a per-session **activity ledger**, built from
the runtime's trace: every model call, peer hop, consent decision and the private-context
keys that crossed, with the runtime's own cost estimate. This is the metering surface a
pay-per-call extension would attach to. It is labelled as such and is not a claim of
payment support.

## Implementation strategy

The spec defines conformance by **public artifacts and observable behavior** (§1). The
challenge repository ships an `agentify-website` skill with a **browser runtime**. That
runtime is a patched nsDeploy reference runtime (Apache-2.0), plus build and check
scripts. We **use that runtime unchanged** (it is copied byte for byte and a test checks
this). We write the sites, networks, manifests, site actions, bridges and tests against
it. This is the path the challenge README recommends ("Agentify a website"). It also
makes conformance of the runtime half verifiable: the runtime is the reference, and our
artifacts pass the reference build validator.

## A. Tenet One: Common multi-agent representation (§2)

| ID | Level | Requirement |
| --- | --- | --- |
| R1 | MUST | Canonical representation follows the Neuro SAN Agent Network HOCON reference. HOCON is the authoring form. A resolved JSON form MAY be published for browser loading. |
| R2 | MUST | The published form preserves the Neuro SAN data model and does not depend on local includes, environment substitutions or publisher-only paths. |
| R3 | MUST | Identity and metadata: a stable network name, a short description, the front agent's name. |
| R4 | MUST | Each agent: a unique name within the network, a function description, instructions when it uses an LLM, and a list of the agents/tools it may call. |
| R5 | MUST / SHOULD | Callable agents and tools expose JSON Schema-compatible inputs. *(adopted)* Structured outputs SHOULD declare schemas: our agents return text; site actions return documented JSON receipts. |
| R6 | — | Model names and generation settings are hints. The caller's router and model policy take precedence for a peer. |
| R7 | MUST | Private context is separate from chat content and denied by default across agent-site boundaries. A network MUST explicitly name the fields that may pass downstream or upstream. |
| R8 | MUST / MUST NOT | External capabilities (peer network URL, MCP, site actions): the runtime fails closed, reports unavailable capabilities clearly, and never bypasses browser security. |
| R9 | MUST | The network definition is declarative data. Instructions and schemas are public and are not a confidentiality mechanism. |

## B. Tenet Two: Browser execution and site composition (§3)

| ID | Level | Requirement |
| --- | --- | --- |
| R10 | MUST | The runtime is usable from a normal web page and executes the graph in JavaScript. |
| R11 | MUST | Parse and validate: reject malformed networks, duplicate or missing agent references, an invalid front agent and unsupported executable definitions **before any model call**. |
| R12 | MUST | Agent loop: model streaming, tool calls, agent-to-agent delegation, error propagation, bounded history. |
| R13 | MUST | MCP is the baseline interface for tools and data. Ask before discovering or calling a third-party MCP service. *(The runtime supports it. Our networks declare no MCP server; see N/A notes.)* |
| R14 | MUST | Local site actions: name, purpose, JSON Schema, effect, handler. The runtime validates arguments and **shows the user the destination and arguments before a write or irreversible operation**. |
| R15 | MUST / MUST NOT | Report outcomes accurately. A timeout or disconnect after a write starts is "unknown outcome". The runtime never repeats such a write on its own. |
| R16 | MUST / SHOULD | Finite limits on composition depth, agent invocations, remote calls, concurrency and elapsed time, SHOULD be configurable per network. Repeated invocation of the same agent is not, by itself, a cycle. |
| R17 | MUST | Peer reference: an http(s) URL whose last path segment is the network name. The runtime fetches `agent-manifest.json` from the preceding path. HTTPS except in local development. |
| R18 | MUST | Local execution: the peer runs in the caller's runtime with the caller's router, model policy and limits. A user key goes only to that router, never to the peer site. |
| R19 | MUST | Consent: identify the external origin and purpose and get approval **before each contact**. A relaxation of this default needs an explicit user choice. |
| R20 | MUST | Published network resolution: exact name match in the peer manifest, else fail; never pick another network. No server or dynamic discovery is required. |
| R21 | MUST | Definition fetch: resolve the manifest's `hocon` against the peer base, fetch it, and **validate before execution**. |
| R22 | MUST NOT | Result return: the answer returns through the tool-result path. Private context does not return unless the caller permits it. |
| R23 | MUST | Per hop: every additional peer/MCP hop repeats the origin-policy and consent checks. Cycles and over-budget requests stop. |
| R24 | MUST | MVP boundary: retrieve and instantiate the declarative network from a peer URL. Cross-origin artifacts carry CORS headers. Coded tools are optional. |

### Minimum public files (§3.3) and origins (§3.4)

| ID | Level | Requirement |
| --- | --- | --- |
| R25 | MUST | `agent-manifest.json`: one or more networks with `name`, `front_man`, `hocon`; top-site LLM router metadata; peer policy; optional brand, MCP, linking, deployment, action and theme metadata. Public GET from the site base, CORS enabled. |
| R26 | MUST | Network definition: a resolved document that conforms to the Neuro SAN schema, as JSON, at the location the manifest declares. Public GET; cross-origin readable. |
| R27 | MUST | `links.json`: publisher-owned default peer bindings (`version`, `networks`). Public GET. User overrides are stored separately, browser-local, and never rewrite the published file. |
| R28 | MAY | Coded-tool bundle (JS module + SRI, run in an isolated Worker). **N/A**: we publish none. |
| R29 | MAY | Discovery metadata under `.well-known/`. *(adopted: `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `agent-mcp.json`)* |
| R30 | MAY | A2A Agent Card at `/.well-known/agent-card.json`. **N/A**: an A2A card advertises an A2A JSON-RPC endpoint, and a static site has none. Publishing one would mislead A2A clients, so we do not. |
| R31 | MUST | Production deployments use HTTPS. Loopback HTTP is acceptable only for local development. |
| R32 | MUST / MUST NOT | When an artifact is fetched cross-origin, the publisher permits it with standard CORS. Public artifact requests do not carry the caller's private credentials. |

## C. Tenet Three: Pluggable inference (§4)

| ID | Level | Requirement |
| --- | --- | --- |
| R33 | MAY | Default inference: a site-published default router that works with no visitor key. *(adopted: the site's in-browser rule router, `sw.js` + `rule-model.js`)* |
| R34 | MUST (if BYOK) | BYOK: the user can select or enter the router base URL, model and credential. *(adopted)* |
| R35 | MUST NOT | Key handling: the key stays in the browser and goes only with model requests to the selected router. It never goes into URLs, manifests, network specs, prompts, action arguments, traces, analytics or peer requests. |
| R36 | MUST NOT | Router-only disclosure: a loaded peer inherits the caller's router. Its manifest cannot replace the router or receive the key. |
| R37 | MUST | Static BYOK: a missing key for a router that needs one stops the model call with a clear setup error. |
| R38 | MUST | The user can delete stored profiles. |
| R39 | SHOULD | Minimize third-party scripts and deploy a restrictive Content Security Policy. *(adopted: zero third-party scripts; a strict CSP with Trusted Types on both main pages)* |

## D. Cross-cutting security and privacy (§5)

| ID | Level | Requirement |
| --- | --- | --- |
| R40 | MUST | Peer network definitions are untrusted input to the caller's model. |
| R41 | MUST NOT | Undeclared peer code never runs. |
| R42 | MUST | Explicit destinations: consent names the destination origin and the nature of the request. A cross-origin redirect is a new destination. |
| R43 | MUST | Consent comes before third-party manifest fetches, MCP discovery and MCP calls. A remembered approval is per origin, per session. |
| R44 | MUST NOT | Private context by exception: fields never pass between network invocations by default, only explicitly named ones. |
| R45 | — | MCP disclosure. **N/A**: no MCP servers are declared. |
| R46 | MUST / MUST NOT | Fail closed: never begin or continue an invocation that cannot be validated, resolved or authorized, or that exceeds a limit, and never report it as success. Report the failure to the invoking network. A remote timeout is a failure or an unknown outcome. |
| R47 | MUST | User-owned writes: the runtime, not the model, owns confirmation. Action, origin, arguments, request id and receipt are bound to the reviewed proposal. |
| R48 | SHOULD | Observable execution: show the selected router, contacted origins, agent/tool calls, consent decisions, errors and receipts, without secrets. *(adopted: the runtime's Developer trace + our activity ledger)* |

## E. MVP interoperability checks (§6)

The site must show all of these with no publisher-specific integration code:

| ID | Check |
| --- | --- |
| I1 | Publish a two-agent HOCON network and a manifest from an ordinary HTTPS web host. |
| I2 | Load and run that network in a browser with the site's published default router and model. If BYOK is offered, also show the user-selected path. |
| I3 | Call an internal agent and at least one grounded capability, through MCP or a registered local site action. |
| I4 | After user approval, load an exact named network from a second origin and run it locally in the caller's browser. |
| I5 | With a user key active, show that the second site never receives it and cannot change the caller's router. |
| I6 | Show that private context is absent at the peer unless a named field is explicitly allowed. |
| I7 | Stop an invalid network, a composition cycle, an over-budget request and a denied origin, each with a visible error. |

## F. Challenge site requirements (agentic-web README, "What")

| ID | Requirement |
| --- | --- |
| C1 | A publicly accessible `.json` file that describes the agent network and its capabilities. |
| C2 | A runtime that runs the agent network in the browser. |
| C3 | An interface where users interact with the agent network. |
| C4 | An interface where users configure the LLM and keys. |
| C5 | Open source (the challenge says all work feeds the public foundation). We use the **MIT** license for our code and keep the runtime's Apache-2.0 notice. |

## Non-goals

- No server, proxy, database or account. Both sites are fully static (GitHub Pages compatible).
- No payment rails (see "metering" above).
- No cross-site **write** transport (a spec §7 extension). Cross-site use is read-only; writes happen on the owning site's page, with its own confirmation.
- All data is invented for a fictional town and labelled as demo data on every page.

## Known uncertainty

The Devpost page (`cognizant-agenticweb.devpost.com`) returned HTTP 403 to our fetcher.
The "what to submit" list in `SUBMISSION.md` therefore comes from the task brief and the
challenge README, and the human submitter must check it against the live Devpost page.
