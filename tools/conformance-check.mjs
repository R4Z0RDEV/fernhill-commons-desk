// A stricter, standalone check of an agent site's public artifacts against the
// Worldwide Agentic Web MVP spec (Profile 0.3): the manifest (section 3.3), the network
// definition (sections 2.1 and 2.2), links.json (3.3), the discovery files (3.3) and, in
// live mode, hosting (HTTPS 3.2/3.3, CORS 3.4, bridge framing).
//
// It complements, not replaces, the reference build script (build_network.mjs) and the
// runtime's own validator, and also catches what the runtime accepts but the spec rules
// out, such as two agents with the same name (section 3.1: "duplicate ... agent references").
//
//   node tools/conformance-check.mjs                 both local site folders
//   node tools/conformance-check.mjs --dir <folder>  one local site folder
//   node tools/conformance-check.mjs --url <base>    a live site (repeatable), as a browser on another origin sees it
//
// Exits 1 when any check fails.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const CALLER_ORIGIN = "https://conformance-check.invalid";

/**
 * Checks of one network definition (spec sections 2.1 and 2.2). Pure functions over data.
 */
export class NetworkChecks {
  /**
   * :param config: The parsed network JSON.
   * :param name: The network name, for messages.
   * :param context: {frontMan, allowedPeers, peerPolicy} from the manifest, when known.
   * :return: A list of errors; empty when the network passes.
   */
  static network(config, name, context = {}) {
    const errors = [];
    const err = (message) => errors.push(`${name}: ${message}`);
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      return [`${name}: the network definition is not a JSON object.`];
    }
    const text = JSON.stringify(config);
    if (/\$\{[^}]*\}/.test(text)) {
      err("contains a ${...} substitution; the published form must be resolved (section 2).");
    }
    if (Object.hasOwn(config, "include") || /"include\s/.test(text)) {
      err("contains an include; the published form must be resolved (section 2).");
    }
    const description = config.metadata?.description;
    if (typeof description !== "string" || !description.trim()) {
      err("metadata.description is missing (section 2.1: a short description).");
    }
    if (!Array.isArray(config.tools) || config.tools.length === 0) {
      err("has no agents in 'tools'.");
      return errors;
    }
    const names = new Set();
    for (const agent of config.tools) {
      if (typeof agent?.name !== "string" || !agent.name.trim()) {
        err("an agent has no name (section 2.1).");
        continue;
      }
      if (names.has(agent.name)) {
        err(`duplicate agent name '${agent.name}' (section 2.1: unique within the network; section 3.1: reject duplicates).`);
      }
      names.add(agent.name);
    }
    const replacements = config.commondefs?.replacement_strings || {};
    const referenced = new Set();
    for (const agent of config.tools) {
      if (typeof agent?.name !== "string") {
        continue;
      }
      const where = `agent '${agent.name}'`;
      for (const key of ["class", "toolbox", "function_class"]) {
        if (Object.hasOwn(agent, key)) {
          err(`${where} has '${key}': executable definitions are outside the minimum portable data profile (section 2.2).`);
        }
      }
      if (typeof agent.function?.description !== "string" || !agent.function.description.trim()) {
        err(`${where} has no function.description (section 2.1).`);
      }
      if (typeof agent.instructions !== "string" || !agent.instructions.trim()) {
        err(`${where} has no instructions (section 2.1: instructions when it uses an LLM).`);
      } else {
        for (const match of agent.instructions.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
          if (!Object.hasOwn(replacements, match[1])) {
            err(`${where} instructions use {${match[1]}}, which commondefs.replacement_strings does not define.`);
          }
        }
      }
      const parameters = agent.function?.parameters;
      if (parameters !== undefined) {
        if (parameters?.type !== "object" || typeof parameters.properties !== "object") {
          err(`${where} function.parameters is not an object JSON Schema (section 2.1).`);
        } else {
          for (const required of parameters.required || []) {
            if (!Object.hasOwn(parameters.properties, required)) {
              err(`${where} requires '${required}', which its schema does not define.`);
            }
          }
        }
      } else {
        err(`${where} has no function.parameters input schema (section 2.1).`);
      }
      if (!Array.isArray(agent.tools)) {
        err(`${where} has no 'tools' list (section 2.1).`);
        continue;
      }
      for (const ref of agent.tools) {
        if (typeof ref === "string" && /^https?:\/\//i.test(ref)) {
          NetworkChecks.remote(ref, where, config, context, err);
        } else if (typeof ref === "string") {
          if (!names.has(ref)) {
            err(`${where} references '${ref}', which the network does not define (section 3.1).`);
          }
          referenced.add(ref);
        } else if (ref && typeof ref === "object") {
          if (typeof ref.url !== "string" || !/^https?:\/\//i.test(ref.url)) {
            err(`${where} has an MCP descriptor without an http(s) url.`);
          } else {
            NetworkChecks.allowed(ref.url, where, context, err);
          }
        } else {
          err(`${where} has an unsupported tool reference ${JSON.stringify(ref)}.`);
        }
      }
      for (const direction of ["to_downstream", "to_upstream"]) {
        const allow = agent.allow?.[direction]?.sly_data;
        if (allow === undefined) {
          continue;
        }
        const keys = Array.isArray(allow) ? allow : Object.keys(allow || {});
        if (keys.some((key) => typeof key !== "string" || !key)) {
          err(`${where} allow.${direction}.sly_data must name fields (section 5).`);
        }
        if (keys.includes("*")) {
          err(`${where} allow.${direction}.sly_data uses "*": the spec asks for explicitly named fields (section 2.1).`);
        }
      }
    }
    const roots = config.tools.filter((agent) => typeof agent?.name === "string" && !referenced.has(agent.name)).map((agent) => agent.name);
    if (context.frontMan !== undefined) {
      if (!names.has(context.frontMan)) {
        err(`the manifest's front_man '${context.frontMan}' is not an agent of the network.`);
      } else if (referenced.has(context.frontMan)) {
        err(`the front agent '${context.frontMan}' is called by another agent; it must be the entry point.`);
      }
    }
    if (roots.length !== 1) {
      err(`expected exactly one entry-point agent, found ${roots.length} (${roots.join(", ") || "none"}).`);
    }
    return errors;
  }

  /**
   * Check a peer network reference.
   */
  static remote(ref, where, config, context, err) {
    let url;
    try {
      url = new URL(ref);
    } catch {
      err(`${where} names an invalid peer URL '${ref}'.`);
      return;
    }
    const last = url.pathname.split("/").filter(Boolean).pop();
    if (!last || url.pathname.endsWith("/")) {
      err(`${where} peer URL '${ref}' must end with the network name (section 3.2).`);
    }
    if (url.protocol !== "https:" && !LOOPBACK.has(url.hostname)) {
      err(`${where} peer URL '${ref}' must use https (section 3.2).`);
    }
    if (!Object.hasOwn(config.link_labels || {}, ref)) {
      err(`${where} peer URL '${ref}' has no link_labels entry, so the consent card cannot name it (section 3.2, consent).`);
    }
    NetworkChecks.allowed(ref, where, context, err);
  }

  /**
   * Check that a destination's origin is allowed by the peer policy.
   */
  static allowed(ref, where, context, err) {
    if (context.peerPolicy === "open" || !context.allowedPeers) {
      return;
    }
    const origin = new URL(ref).origin;
    if (!context.allowedPeers.includes(origin)) {
      err(`${where} calls ${origin}, which allowed_peers does not list (closed peer policy).`);
    }
  }

  /**
   * Check a manifest (section 3.3).
   *
   * :return: A list of errors.
   */
  static manifest(manifest) {
    const errors = [];
    const err = (message) => errors.push(`agent-manifest.json: ${message}`);
    if (!Array.isArray(manifest?.networks) || manifest.networks.length === 0) {
      err("needs one or more networks.");
      return errors;
    }
    const seen = new Set();
    for (const entry of manifest.networks) {
      for (const key of ["name", "front_man", "hocon"]) {
        if (typeof entry?.[key] !== "string" || !entry[key].trim()) {
          err(`a network entry has no '${key}' (section 3.3).`);
        }
      }
      if (typeof entry?.name === "string") {
        if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(entry.name)) {
          err(`network name '${entry.name}' cannot be the last path segment of a network URL.`);
        }
        if (seen.has(entry.name)) {
          err(`network name '${entry.name}' is listed twice; resolution needs an exact, unique match (section 3.2).`);
        }
        seen.add(entry.name);
      }
    }
    const router = manifest.llm_router;
    if (!router || typeof router !== "object" || typeof router.base_url !== "string") {
      err("needs top-site LLM router metadata, llm_router.base_url (section 3.3).");
    }
    if (router && router.byok_router !== undefined && !/^https?:\/\//.test(router.byok_router)) {
      err("llm_router.byok_router must be an http(s) URL.");
    }
    const policy = manifest.peer_policy;
    if (!policy || !["closed", "open"].includes(policy.mode)) {
      err("needs a peer policy, peer_policy.mode 'closed' or 'open' (section 3.3).");
    }
    if (!Array.isArray(manifest.allowed_peers)) {
      err("needs an allowed_peers list (peer-policy metadata, section 1).");
    } else {
      for (const peer of manifest.allowed_peers) {
        let origin = null;
        try {
          origin = new URL(peer).origin;
        } catch {
          origin = null;
        }
        if (origin !== peer) {
          err(`allowed_peers entry '${peer}' is not a bare origin (scheme://host[:port]).`);
        }
      }
    }
    return errors;
  }

  /**
   * Check links.json (section 3.3).
   */
  static links(links, manifest) {
    const errors = [];
    const err = (message) => errors.push(`links.json: ${message}`);
    if (links?.version !== 1 || typeof links.networks !== "object" || links.networks === null) {
      err("needs version 1 and a networks object (section 3.3).");
      return errors;
    }
    const names = new Set((manifest.networks || []).map((entry) => entry.name));
    for (const [network, bindings] of Object.entries(links.networks)) {
      if (!names.has(network)) {
        err(`binds network '${network}', which the manifest does not publish.`);
      }
      for (const [reference, target] of Object.entries(bindings || {})) {
        if (typeof target !== "string" || !/^https?:\/\/.+\/[^/]+$/.test(target)) {
          err(`'${network}.${reference}' must map to a peer-network URL ending in the network name.`);
        }
      }
    }
    return errors;
  }
}

/**
 * Reads a site from a folder or a URL and runs every check.
 */
class SiteCheck {
  constructor(source, live) {
    this.source = source;
    this.live = live;
    this.errors = [];
    this.notes = [];
  }

  /**
   * Read one public file.
   *
   * :param rel: Its path relative to the site base.
   * :param optional: True when a missing file is not an error.
   * :return: The parsed JSON, or null.
   */
  async readJson(rel, optional = false) {
    try {
      let text;
      if (this.live) {
        const url = new URL(rel, this.source);
        const response = await fetch(url, { headers: { Origin: CALLER_ORIGIN }, redirect: "follow" });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const allow = response.headers.get("access-control-allow-origin");
        if (allow !== "*" && allow !== CALLER_ORIGIN) {
          this.errors.push(`${rel}: no Access-Control-Allow-Origin for other origins (got ${allow ?? "none"}); browsers on other sites cannot read it (section 3.4).`);
        } else {
          this.notes.push(`${rel}: 200, Access-Control-Allow-Origin: ${allow}`);
        }
        text = await response.text();
      } else {
        text = await readFile(path.join(this.source, rel), "utf8");
      }
      return JSON.parse(text);
    } catch (error) {
      if (!optional) {
        this.errors.push(`${rel}: cannot read it as JSON (${error.message}).`);
      } else {
        this.notes.push(`${rel}: not published (optional).`);
      }
      return null;
    }
  }

  async run() {
    if (this.live) {
      const url = new URL(this.source);
      if (url.protocol !== "https:" && !LOOPBACK.has(url.hostname)) {
        this.errors.push(`${this.source}: production sites must use HTTPS (sections 3.2 and 3.3).`);
      }
    }
    const manifest = await this.readJson("agent-manifest.json");
    if (!manifest) {
      return this;
    }
    this.errors.push(...NetworkChecks.manifest(manifest));
    for (const entry of manifest.networks || []) {
      if (typeof entry?.hocon !== "string") {
        continue;
      }
      const rel = /^https?:\/\//.test(entry.hocon) ? entry.hocon : entry.hocon.replace(/^\.\//, "");
      const config = await this.readJson(rel);
      if (config) {
        this.errors.push(...NetworkChecks.network(config, entry.name, {
          frontMan: entry.front_man,
          allowedPeers: manifest.allowed_peers,
          peerPolicy: manifest.peer_policy?.mode,
        }));
        this.notes.push(`network ${entry.name}: ${config.tools.length} agent(s), front agent ${entry.front_man}`);
      }
    }
    const links = await this.readJson("links.json");
    if (links) {
      this.errors.push(...NetworkChecks.links(links, manifest));
    }
    await this.readJson(".well-known/nsdeploy.json", true);
    await this.readJson(".well-known/nsdeploy-agent.json", true);
    await this.readJson("agent-mcp.json", true);
    if (this.live && manifest.actions?.bridge) {
      const bridge = new URL(manifest.actions.bridge, this.source);
      try {
        const response = await fetch(bridge);
        const frame = response.headers.get("x-frame-options");
        const policy = response.headers.get("content-security-policy") || "";
        if (!response.ok) {
          this.errors.push(`${manifest.actions.bridge}: HTTP ${response.status}; callers cannot load the action bridge.`);
        } else if (frame || /frame-ancestors/.test(policy)) {
          this.errors.push(`${manifest.actions.bridge}: sends X-Frame-Options or frame-ancestors, so callers cannot frame the action bridge.`);
        } else {
          this.notes.push(`${manifest.actions.bridge}: 200, frameable`);
        }
      } catch (error) {
        this.errors.push(`${manifest.actions.bridge}: ${error.message}`);
      }
    }
    return this;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const targets = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--url") {
      const base = args[++i];
      targets.push({ source: base.endsWith("/") ? base : `${base}/`, live: true });
    } else if (args[i] === "--dir") {
      targets.push({ source: path.resolve(args[++i]), live: false });
    } else {
      throw new Error(`Unknown argument: ${args[i]}`);
    }
  }
  if (!targets.length) {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    targets.push({ source: path.join(root, "sites", "commons-desk"), live: false });
    targets.push({ source: path.join(root, "sites", "neighbor-exchange"), live: false });
  }
  let failed = false;
  for (const target of targets) {
    const check = await new SiteCheck(target.source, target.live).run();
    console.log(`\n${target.live ? "LIVE" : "LOCAL"} ${target.source}`);
    for (const note of check.notes) {
      console.log(`  ok   ${note}`);
    }
    for (const error of check.errors) {
      console.log(`  FAIL ${error}`);
    }
    console.log(check.errors.length ? `  => ${check.errors.length} failure(s)` : "  => conforms to every check above");
    failed ||= check.errors.length > 0;
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`conformance-check: ${error.message}`);
    process.exit(2);
  });
}
