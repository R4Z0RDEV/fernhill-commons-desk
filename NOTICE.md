# Third-party notices

This project's own code is MIT-licensed (see `LICENSE`). It includes the following
third-party files, unchanged, under their own license:

| Path | Source | License |
| --- | --- | --- |
| `vendor/agentify-website/runtime/` | [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) `skills/agentify-website/runtime/` at commit `7fe6586` (2026-12-08): a patched copy of the [nsDeploy](https://github.com/cognizant-ai-lab/nsdeploy) browser runtime | Apache-2.0 (`vendor/agentify-website/runtime/LICENSE.txt`) |
| `sites/*/runtime/` | Byte-for-byte copies of `vendor/agentify-website/runtime/` (`tools/verify-runtime.mjs` checks this) | Apache-2.0 |
| `vendor/agentify-website/scripts/` | Same repository and commit, `skills/agentify-website/scripts/` (`build_network.mjs`, `serve_site.mjs`, `check_partner.mjs`) | Apache-2.0 (`vendor/agentify-website/LICENSE`) |
| `vendor/agentify-website/templates/` | Same repository and commit, `skills/agentify-website/templates/` (`network.hocon` and `bridge/action-bridge.html`, which the build script reads) | Apache-2.0 |
| `vendor/agentify-website/test-templates/`, `sites/*/tests/stub_*.mjs`, `sites/*/tests/scripted_model.mjs` | Same repository and commit, `skills/agentify-website/templates/tests/` | Apache-2.0 |
| `tools/e2e/cdp_client.mjs`, `tools/e2e/chrome_launcher.mjs` | Same repository and commit, `tests/linking/chrome/` | Apache-2.0 |

Files adapted from the same repository's templates, and marked as such at their top:
`sites/*/site.js` (from `templates/site.js`), `sites/*/tests/agentified.test.mjs` (from
`templates/tests/agentified.test.mjs`), the assistant section of `sites/*/index.html`
and `sites/*/styles.css` (from `templates/assistant-section.html` and
`templates/assistant.css`), and `sites/*/*.hocon` (from `templates/network.hocon`, with the
template's grounding, partner and CRUSE rules kept as the build script requires).
Apache-2.0 permits this, with this notice.

The generated files in each site (`*.network.json`, `agent-mcp.json`, `.well-known/*.json`,
`bridge/action-bridge.html`, `bridge/agent-manifest.json`) are written by the reference
`build_network.mjs` from this project's sources.
