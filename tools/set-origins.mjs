// Point the two sites at each other's public addresses, then rebuild.
//
//   node tools/set-origins.mjs --commons-desk https://you.github.io/fernhill-commons-desk/ \
//                              --neighbor-exchange https://your-org.github.io/
//
// Each site's base is the folder that serves its index.html and agent-manifest.json.
// The two sites must be on DIFFERENT host names (so different origins), because cookies
// ignore ports and the runtime keeps saved keys in a cookie on loopback hosts. The spec's
// cross-site checks (consent cards, CORS, private-context filtering) only happen between
// origins. Production bases must use https (spec section 3.2); http is accepted only for
// loopback hosts during development.
//
// It rewrites, for each site, everything that names the partner, and its own router:
//   - <network>.hocon: the partner's network URL in "tools" and "link_labels", and the
//     partner tool's name in the instructions (the runtime names the tool from the URL's
//     whole path, so a subpath changes it);
//   - agent-manifest.json: allowed_peers = [partner origin]; llm_router.base_url = <base>rule-router/v1;
//   - js/site-config.js: the partner's page and network URL;
//   - index.html: the Content-Security-Policy (frame-src = partner origin; loopback
//     connect-src entries only when a base is loopback);
//   - directory.json (Commons Desk): the Neighbor Exchange entry;
// then saves deploy.config.json and runs the reference build for both sites.
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseExternalAgent } from "../vendor/agentify-website/runtime/kernel.js";
import { safeName } from "../vendor/agentify-website/runtime/runner.js";
import { CONFIG, ROOT, SITES, networkUrl, withSlash } from "./sites.mjs";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Read --commons-desk and --neighbor-exchange from the command line.
 */
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--commons-desk") {
      out.commonsDesk = argv[++i];
    } else if (argv[i] === "--neighbor-exchange") {
      out.neighborExchange = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  if (!out.commonsDesk || !out.neighborExchange) {
    throw new Error("Usage: node tools/set-origins.mjs --commons-desk <base URL> --neighbor-exchange <base URL>");
  }
  return out;
}

/**
 * Check a base URL and return it with a trailing slash.
 */
function checkBase(name, raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name}: "${raw}" is not a URL.`);
  }
  if (url.search || url.hash || url.username || url.password) {
    throw new Error(`${name}: give the folder URL only, with no query, fragment or credentials.`);
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOOPBACK.has(url.hostname))) {
    throw new Error(`${name}: production sites must use https (spec section 3.2). http is allowed only on loopback hosts.`);
  }
  return withSlash(url.href);
}

/**
 * The tool name the runtime gives a partner network URL.
 */
function toolName(url) {
  return safeName(parseExternalAgent(url, "https://caller.invalid").agentName);
}

/**
 * Replace every exact occurrence of a string.
 */
function replaceAll(text, from, to) {
  return text.split(from).join(to);
}

/**
 * Build the page's Content-Security-Policy for a site whose partner is at partnerOrigin.
 */
function csp(partnerOrigin, anyLoopback) {
  const connect = ["'self'", "https:"];
  if (anyLoopback) {
    connect.push("http://localhost:*", "http://127.0.0.1:*");
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connect.join(" ")}`,
    `frame-src ${partnerOrigin}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "require-trusted-types-for 'script'",
    "trusted-types agentify-website",
  ].join("; ");
}

async function main() {
  const wanted = parseArgs(process.argv.slice(2));
  const next = {
    commonsDesk: checkBase("--commons-desk", wanted.commonsDesk),
    neighborExchange: checkBase("--neighbor-exchange", wanted.neighborExchange),
  };
  if (new URL(next.commonsDesk).origin === new URL(next.neighborExchange).origin) {
    throw new Error("The two sites must be on different origins (scheme, host and port). Same-origin sites skip consent and cross-origin checks, so the spec's interoperability checks cannot be shown.");
  }
  if (new URL(next.commonsDesk).hostname === new URL(next.neighborExchange).hostname) {
    throw new Error("The two sites must be on different host names, not just different ports. Cookies ignore ports: on loopback hosts the runtime keeps saved AI keys in a cookie, which the partner's bridge requests would then carry.");
  }
  const current = JSON.parse(await readFile(CONFIG, "utf8"));
  const anyLoopback = Object.values(next).some((base) => LOOPBACK.has(new URL(base).hostname));

  for (const [key, site] of Object.entries(SITES)) {
    const partner = SITES[site.partner];
    const oldUrl = networkUrl(current[site.partner], partner.network);
    const newUrl = networkUrl(next[site.partner], partner.network);
    const partnerOrigin = new URL(next[site.partner]).origin;

    // The network: partner URL and partner tool name.
    const hoconPath = path.join(site.dir, `${site.network}.hocon`);
    let hocon = await readFile(hoconPath, "utf8");
    if (!hocon.includes(oldUrl)) {
      throw new Error(`${hoconPath} does not name ${oldUrl}. Is deploy.config.json out of date?`);
    }
    hocon = replaceAll(hocon, oldUrl, newUrl);
    const oldTool = toolName(oldUrl);
    const newTool = toolName(newUrl);
    if (oldTool !== newTool) {
      // Only bare tool references, as in the instructions: never a URL's path segment or
      // part of a longer name.
      hocon = hocon.replace(new RegExp(`(?<![\\w/.-])${oldTool}(?![\\w/.-])`, "g"), newTool);
    }
    await writeFile(hoconPath, hocon);

    // The manifest: the one partner origin this site may contact.
    const manifestPath = path.join(site.dir, "agent-manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.allowed_peers = [partnerOrigin];
    // The default router is the site's own in-browser rule router, under its own base.
    manifest.llm_router.base_url = `${next[key]}rule-router/v1`;
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    // The page's config.
    await writeFile(path.join(site.dir, "js", "site-config.js"), [
      "// Where the partner site lives. tools/set-origins.mjs rewrites this file, with the",
      "// network files, manifest and page policy, when the sites move to their public URLs.",
      "export const SiteConfig = {",
      `  partnerName: ${JSON.stringify(partner.label)},`,
      `  partnerPage: ${JSON.stringify(next[site.partner])},`,
      `  partnerNetwork: ${JSON.stringify(newUrl)},`,
      "};",
      "",
    ].join("\n"));

    // The page's Content-Security-Policy.
    const indexPath = path.join(site.dir, "index.html");
    const index = await readFile(indexPath, "utf8");
    const pattern = /(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/;
    if (!pattern.test(index)) {
      throw new Error(`${indexPath} has no Content-Security-Policy meta tag.`);
    }
    await writeFile(indexPath, index.replace(pattern, `$1${csp(partnerOrigin, anyLoopback)}$2`));
    console.log(`${site.label}: partner ${newUrl} (tool ${newTool}), allowed_peers [${partnerOrigin}]`);
  }

  // The Commons Desk's directory entry for the Neighbor Exchange.
  const directoryPath = path.join(SITES.commonsDesk.dir, "directory.json");
  const directory = JSON.parse(await readFile(directoryPath, "utf8"));
  const entry = directory.sites.find((site) => site.name === SITES.neighborExchange.label);
  entry.page = next.neighborExchange;
  entry.network_url = networkUrl(next.neighborExchange, SITES.neighborExchange.network);
  await writeFile(directoryPath, `${JSON.stringify(directory, null, 2)}\n`);

  await writeFile(CONFIG, `${JSON.stringify(next, null, 2)}\n`);
  console.log("Saved deploy.config.json. Rebuilding…");
  const build = spawnSync(process.execPath, [path.join(ROOT, "tools", "build-all.mjs")], { stdio: "inherit" });
  process.exit(build.status ?? 1);
}

main().catch((error) => {
  console.error(`set-origins: ${error.message}`);
  process.exit(1);
});
