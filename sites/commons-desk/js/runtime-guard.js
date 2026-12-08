// Runtime guard: two spec checks the reference runtime does not make, enforced at its
// compile step for this site's network and for every partner network, before any model
// call. The runtime's files stay unchanged; this wraps its Engine class and the page's
// fetch, from this site's own code.
//
// 1. Spec section 3.1, "Parse and validate": reject duplicate agent names, a manifest
//    front_man that is not the network's front agent, and executable definitions the
//    manifest does not support (a class with no coded-tool bundle, or a toolbox).
// 2. Spec section 5, "Explicit destinations": the visitor agrees to contact one origin.
//    A partner's network definition must come from that origin, and an agent artifact
//    fetch must not follow a redirect to another destination. Off-origin definitions are
//    refused before they are fetched, and artifact fetches (the manifest, links.json, every
//    declared definition URL resolved exactly as the runtime resolves it, and every GET
//    while a network is being compiled) use redirect: "error".
//
// A refusal throws, so the runtime reports it: a partner call returns "Error from tool"
// to the calling agent, and the site's own network does not boot.
import { resolveUrl } from "../runtime/remote.js";

/**
 * Installs and runs the checks.
 */
export class RuntimeGuard {
  /** Paths of public agent artifacts, which must never be fetched through a redirect. */
  static ARTIFACT = /(?:^|\/)(?:agent-manifest\.json|links\.json|[^/]+\.network\.json)$/;

  /**
   * Every network-definition URL a manifest has declared, whatever its file name: the
   * compile step registers it before the runtime fetches it.
   */
  static definitionUrls = new Set();

  /** How many compile steps are running: while any is, every GET refuses redirects. */
  static compiling = 0;

  /**
   * The exact URL the runtime will fetch for a manifest entry: the runtime's own
   * resolveUrl, so the guard checks what is really fetched.
   */
  static definitionUrl(base, entry) {
    return new URL(resolveUrl(String(base).replace(/\/$/, ""), String(entry?.hocon || "")));
  }

  /**
   * The form both registration and lookup use: absolute, dot segments resolved, no
   * fragment, query kept (it is part of what is fetched).
   *
   * :param url: A URL string or URL.
   * :return: The normalized URL.
   */
  static key(url) {
    const clean = new URL(url);
    clean.hash = "";
    return clean.href;
  }

  /**
   * :param url: A URL.
   * :return: True when fetching it must refuse redirects.
   */
  static isArtifact(url) {
    return RuntimeGuard.ARTIFACT.test(new URL(url).pathname) || RuntimeGuard.definitionUrls.has(RuntimeGuard.key(url));
  }

  /**
   * The checks for one compiled network.
   *
   * :param network: The runtime's AgentNetwork.
   * :param entry: The manifest's entry for it ({name, front_man, hocon}).
   * :param manifest: The manifest that published it.
   * :return: A list of problems; empty when the network may run.
   */
  static problems(network, entry, manifest) {
    const problems = [];
    const agents = Array.isArray(network.config?.tools) ? network.config.tools : [];
    const seen = new Set();
    for (const agent of agents) {
      const name = agent?.name;
      if (typeof name !== "string") {
        continue;
      }
      if (seen.has(name)) {
        problems.push(`duplicate agent name '${name}'`);
      }
      seen.add(name);
      if (Object.hasOwn(agent, "toolbox")) {
        problems.push(`agent '${name}' uses a toolbox, which a browser cannot run`);
      }
      if (Object.hasOwn(agent, "class") && !manifest?.coded_tools?.bundle) {
        problems.push(`agent '${name}' is a coded tool, but the manifest declares no coded-tool bundle`);
      }
    }
    const front = network.findFrontMan();
    if (entry?.front_man && entry.front_man !== front) {
      problems.push(`the manifest's front_man '${entry.front_man}' is not the network's front agent ('${front}')`);
    }
    return problems;
  }

  /**
   * :param base: The site base the manifest came from.
   * :param entry: The manifest entry.
   * :return: A problem when the definition is on another origin, else null.
   */
  static offOrigin(base, entry) {
    try {
      const definition = RuntimeGuard.definitionUrl(base, entry);
      if (definition.origin !== new URL(base).origin) {
        return `its network definition is on another origin (${definition.origin}), which the visitor did not agree to contact`;
      }
      return null;
    } catch {
      return "its network definition URL is invalid";
    }
  }

  /**
   * Wrap the runtime's compile step. Call before boot(), so the site's own network is
   * checked too.
   *
   * :param Engine: The runtime's Engine class (import it by the URL the runtime uses).
   */
  static patchEngine(Engine) {
    if (Engine.prototype.__fernhillGuard) {
      return;
    }
    const compile = Engine.prototype._compile;
    Engine.prototype._compile = async function guardedCompile(base, manifest, entry, options) {
      const off = RuntimeGuard.offOrigin(base, entry);
      if (off) {
        throw new Error(`Refused network '${entry?.name}' from ${new URL(base).host}: ${off}.`);
      }
      RuntimeGuard.definitionUrls.add(RuntimeGuard.key(RuntimeGuard.definitionUrl(base, entry)));
      RuntimeGuard.compiling += 1;
      let compiled;
      try {
        compiled = await compile.call(this, base, manifest, entry, options);
      } finally {
        RuntimeGuard.compiling -= 1;
      }
      const problems = RuntimeGuard.problems(compiled.network, entry, manifest);
      if (problems.length) {
        throw new Error(`Network '${entry?.name}' (${new URL(base).host}) failed validation: ${problems.join("; ")}.`);
      }
      return compiled;
    };
    Engine.prototype.__fernhillGuard = true;
  }

  /**
   * Make every fetch of an agent artifact refuse redirects.
   *
   * :param scope: The global object whose fetch to wrap.
   */
  static patchFetch(scope = globalThis) {
    if (scope.fetch?.__fernhillGuard) {
      return;
    }
    const fetch = scope.fetch.bind(scope);
    const guarded = (input, init = {}) => {
      let artifact = false;
      try {
        const raw = typeof input === "string" || input instanceof URL ? String(input) : input?.url;
        artifact = RuntimeGuard.isArtifact(new URL(raw, scope.location?.href).href);
      } catch {
        artifact = false;
      }
      const method = String(init?.method || (typeof input === "object" && input?.method) || "GET").toUpperCase();
      if (method === "GET" && (artifact || RuntimeGuard.compiling > 0)) {
        return fetch(input, { ...init, redirect: "error" });
      }
      return fetch(input, init);
    };
    guarded.__fernhillGuard = true;
    scope.fetch = guarded;
  }
}
