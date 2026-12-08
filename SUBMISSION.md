# SUBMISSION: what a person has to do

The build is done and checked locally. Hosting, accounts and the Devpost entry are
human steps; nothing has been published or submitted.

> **Uncertainty.** The Devpost page returned HTTP 403 to our tools, so we could not read its
> "What to submit" list. The list below comes from the task brief and the challenge
> repository's README: **a public URL of your open agentic website** and **a publicly
> accessible, conforming `.json` file describing the agent network**, plus the usual
> Devpost items. **Check it against the live Devpost page before submitting.**

## 0. Before you start (5 minutes)

- Node.js 22+ and Chrome installed. Run, from this folder:
  ```shell
  npm run check && npm run conformance && npm test && npm run test:e2e
  ```
  All four should end in OK / all passed. (`test:e2e` needs the local addresses, so run it
  **before** step 2, or afterwards with `npm run origins:local`, then step 2 again.)

## 1. Choose two origins

The spec's cross-site behavior (consent card, CORS, private-context filtering) happens only
between **different origins** (scheme + host + port). Two GitHub Pages project sites under
one account share one origin (`https://<you>.github.io`), which is not enough. Pick one:

| Option | Commons Desk (A) | Neighbor Exchange (B) | Accounts |
| --- | --- | --- | --- |
| **All GitHub (recommended)** | `https://<you>.github.io/fernhill-commons-desk/` | `https://<your-org>.github.io/fernhill-neighbor-exchange/` (a free GitHub organization you create) | GitHub only |
| GitHub + Cloudflare Pages | as above | `https://<project>.pages.dev/` (build output directory `sites/neighbor-exchange`, no build command) | GitHub + Cloudflare |
| GitHub + Netlify | as above | `https://<site>.netlify.app/` (publish directory `sites/neighbor-exchange`, no build command) | GitHub + Netlify |

GitHub Pages already sends `Access-Control-Allow-Origin: *` on every file and never blocks
framing, which is all the agent files and the action bridge need (checked on a live GitHub
Pages agent site, 2026-12-08). For Cloudflare Pages or Netlify, add a `_headers` file to
`sites/neighbor-exchange/` with the CORS lines from the agentify skill's
`references/bundle_and_hosting.md` ("Static hosting"). GitHub needs none.

## 2. Point the sites at each other

```shell
node tools/set-origins.mjs \
  --commons-desk https://<you>.github.io/fernhill-commons-desk/ \
  --neighbor-exchange https://<your-org>.github.io/fernhill-neighbor-exchange/
npm run check && npm run conformance && npm test
```

This rewrites every cross-reference: partner URLs and tool names in both `.hocon` files,
`allowed_peers`, each site's default-router URL, the page CSP, `js/site-config.js` and
`directory.json`. Then it rebuilds with the reference validator. It refuses `http://` on
public hosts and refuses two sites on one origin.

## 3. Publish (GitHub Pages, both sites)

1. **Pick the open-source license**: already **MIT** (`LICENSE`), with the Apache-2.0
   runtime noted in `NOTICE.md`. The challenge requires open source; keep both files.
2. Create a **public** repository `fernhill-commons-desk` under your account. Push this
   whole folder to `main` (`git init && git add -A && git commit -m "Fernhill Commons" && git remote add origin … && git push -u origin main`).
3. In that repository: **Settings → Pages → Build and deployment → Source: GitHub
   Actions**. No variable is needed (the default site is `commons-desk`).
4. Create a free **GitHub organization** (github.com → Your organizations → New
   organization → Free). Create a **public** repository `fernhill-neighbor-exchange` in it
   and push the **same** folder.
5. In that repository: **Settings → Secrets and variables → Actions → Variables → New
   repository variable** `FERNHILL_SITE` = `neighbor-exchange`; then **Settings → Pages →
   Source: GitHub Actions**.
6. Each push runs `.github/workflows/pages.yml`: it refuses loopback URLs, runs the build
   check, the conformance check and the tests, and publishes the site without its tests.
   Watch the **Actions** tab until both deployments are green.

(Cloudflare/Netlify for B instead: skip steps 4–5 and connect the first repository with
the output directory `sites/neighbor-exchange`.)

## 4. Verify the live sites (10 minutes)

```shell
node tools/conformance-check.mjs \
  --url https://<you>.github.io/fernhill-commons-desk/ \
  --url https://<your-org>.github.io/fernhill-neighbor-exchange/
```

It reads each site the way a browser on another origin does, and checks
`Access-Control-Allow-Origin` on the manifest, network and `links.json`, HTTPS, and that the
bridge page can be framed. Then, in a browser:

1. Open the Commons Desk. The status line should say *"Assistant connected on Fernhill's
   rule-based router in your browser"*. (On the very first visit the service worker
   installs first; if it says otherwise, reload once.)
2. Ask: *"I'm 70 with no insurance. Do I qualify for the free clinic, and can someone drive
   me there on Monday? I speak Vietnamese."* A consent card must name the Neighbor
   Exchange's **host** before anything is sent. Allow it, and the answer lists Minh T.
3. Open **Activity log**: it shows the fetch of the partner's network and *"Private context
   sent: … Withheld: …"*.
4. Optional, real AI: ⚙ AI model settings → paste a key with a spending limit (for
   example from [Otari](https://otari.ai); challenge registrants can claim free credits) →
   Save and start. Ask the same question. Afterwards select **Delete setup**.
5. Repeat on the Neighbor Exchange: *"Where can I get free food this week?"*

## 5. Devpost

1. Register for the challenge at https://cognizant-agenticweb.devpost.com/ (Devpost
   account).
2. **Create a submission** and fill in:
   - **Website URL**: the Commons Desk URL (and mention the Neighbor Exchange URL in the
     description: the entry is the pair).
   - **Conforming `.json` file(s)**:
     `https://<you>.github.io/fernhill-commons-desk/fernhill_commons_desk.network.json` and
     `https://<your-org>.github.io/fernhill-neighbor-exchange/fernhill_neighbor_exchange.network.json`
     (their manifests sit next to them: `…/agent-manifest.json`). Network URLs, as other
     agent sites call them: `…/fernhill-commons-desk/fernhill_commons_desk` and
     `…/fernhill-neighbor-exchange/fernhill_neighbor_exchange`.
   - **Source code**: the public GitHub repository URL. **License: MIT.**
   - **Themes**: Social Good (primary), Web, Machine Learning/AI.
   - **Description**: start from README.md ("Fernhill Commons…" and "How it conforms"), and
     link CHECKLIST.md.
   - **Video**, if required: record it from [demo-script.md](demo-script.md) (about 3
     minutes), upload it to YouTube or Vimeo (unlisted is fine), and paste the link.
   - **Screenshots**: `docs/screenshots/*.png`.
   - **Built with**: HTML, CSS, JavaScript (ES modules), Service Worker, JSON, Neuro SAN
     HOCON, the agentic-web reference runtime (nsDeploy), GitHub Pages.
3. Re-read the live Devpost "What to submit" list and add anything it asks that is
   missing above (see the uncertainty note at the top).
4. Submit before the deadline (about January 2027; check the exact date and time zone on
   Devpost).

## 6. Optional: get listed

- Open a pull request to `cognizant-ai-labs/agentic-web` that adds two rows to
  `docs/agentic_websites.md`. Templates:
  ```text
  |https://<you>.github.io/fernhill-commons-desk/|Fernhill Commons Desk| A fictional town's civic help desk: finds free services open on a given day in the visitor's language, screens eligibility from published rules, and records callback requests only after a confirmation dialog. With no AI key it runs on a rule-based router inside the browser. After a consent card it loads Fernhill Neighbor Exchange's agents from a second origin; only the visitor's neighborhood crosses (deny-by-default sly_data). Callable by peers: its bridge shares two read-only actions with every site.| <your Devpost name> | [Link](https://<you>.github.io/fernhill-commons-desk/fernhill_commons_desk.network.json) |
  |https://<your-org>.github.io/fernhill-neighbor-exchange/|Fernhill Neighbor Exchange| A fictional town's volunteer exchange: rides (including a wheelchair-accessible van), grocery runs, tech help, translation and forms, with match requests confirmed in a dialog. Asks the Fernhill Commons Desk on another origin after a consent card. Callable by peers: its bridge shares two read-only actions with every site.| <your Devpost name> | [Link](https://<your-org>.github.io/fernhill-neighbor-exchange/fernhill_neighbor_exchange.network.json) |
  ```
- Register the two network URLs in the [NANDA Index](https://nandaindex.org/) (needs an account).
- Report the runtime gap in CHECKLIST.md ("Known limitations" 1) as an issue on
  `cognizant-ai-labs/agentic-web`.

## Checklist of human actions

- [ ] Run the four local gates (step 0)
- [ ] Choose two origins; create the GitHub organization (or Cloudflare/Netlify account)
- [ ] `tools/set-origins.mjs` with the public URLs; re-run the gates
- [ ] Create both public repositories, push, enable Pages (Source: GitHub Actions), set `FERNHILL_SITE` on the second
- [ ] `tools/conformance-check.mjs --url …` on both live sites; the browser walkthrough (step 4)
- [ ] Register on Devpost; check the live "What to submit" list
- [ ] Record the video from demo-script.md
- [ ] Submit: site URL(s), `.json` URL(s), repository, license, themes, description, video, screenshots
- [ ] Optional: PR to `docs/agentic_websites.md`; NANDA Index; upstream issue
