// The activity ledger: a plain-language log of what the agent network did in this tab,
// built from the runtime's trace events (spec section 5, "Observable execution").
//
// It shows the router each model call went to, the agents and tools that ran, every
// consent decision, every peer network fetched and run in this browser, and the names
// (never the values) of private-context fields that crossed to a peer. It never shows a
// key: the runtime's trace holds only a description of the key source. Tool arguments
// are not shown either, since they can hold a name or phone number.
//
// It also keeps per-message meters (model calls, tool calls, peer networks, origins
// contacted): the surface a pay-per-call extension would attach to.

/**
 * Renders trace events into a list.
 */
export class ActivityLedger {
  static MAX_ROWS = 200;

  /**
   * :param root: The element that holds the ledger (#ledger).
   * :param trace: The runtime's TraceBus.
   * :param options: {privateKeys: () => string[]} the private-context keys of the turn.
   */
  constructor(root, trace, options = {}) {
    this.root = root;
    this.list = root.querySelector("#ledger-list");
    this.meters = root.querySelector("#ledger-meters");
    this.privateKeys = options.privateKeys || (() => []);
    this.resetMeters();
    trace.addEventListener("event", (event) => this.onEvent(event.detail));
  }

  /**
   * Start counting a new visitor message.
   */
  resetMeters() {
    this.counts = { modelCalls: 0, toolCalls: 0, peerNetworks: 0, origins: new Set() };
    this.renderMeters();
  }

  /**
   * Turn one trace event into a ledger row, when it is one a visitor should see.
   *
   * :param ev: The trace event.
   */
  onEvent(ev) {
    if (ev.kind === "run" && ev.phase === "start") {
      this.resetMeters();
      this.record("turn", "New message: the agent network starts in this browser.");
      return;
    }
    if (ev.kind === "agent" && ev.phase === "start") {
      this.record("agent", `Agent ${ev.agent} (${ev.network}) runs, published by ${ev.origin}.`);
      return;
    }
    if (ev.kind === "model_call" && ev.phase === "end") {
      this.counts.modelCalls += 1;
      const ruleRouter = ev.respModel === "fernhill-rules-1" || ev.routeKind === "fernhill-rule-router";
      if (ev.routerHost && !ev.mock && !ruleRouter) {
        this.counts.origins.add(ev.routerHost);
      }
      let router;
      if (ev.mock) {
        router = "the runtime's deterministic demo router (no model, no key, nothing sent)";
      } else if (ruleRouter) {
        router = "Fernhill's rule-based router in this browser (no AI, no key, nothing sent)";
      } else {
        router = `router ${ev.routerHost || "?"}, model ${ev.model || "?"}, key: ${ev.keySource || "none"}`;
      }
      this.record(ev.status === "error" ? "error" : "model", `Model call for ${ev.origin}: ${router}${ev.status === "error" ? `. Failed: ${ev.error}` : "."}`);
      this.renderMeters();
      return;
    }
    if (ev.kind === "tool" && ev.phase === "end") {
      this.counts.toolCalls += 1;
      const outcome = ev.status === "error" ? `failed: ${ev.error}` : "done";
      this.record(ev.status === "error" ? "error" : "tool", `Tool ${ev.tool} (${ev.toolKind || "tool"}) for ${ev.origin}: ${outcome}.`);
      this.renderMeters();
      return;
    }
    if (ev.kind === "remote_fetch" && ev.phase === "end") {
      if (ev.status === "error") {
        this.record("error", `Could not load the network at ${ev.peerOrigin}: ${ev.error}. Nothing ran.`);
        return;
      }
      this.counts.peerNetworks += 1;
      this.counts.origins.add(ev.peerOrigin);
      const files = Object.values(ev.fetchedUrls || {}).filter(Boolean).length;
      this.record("peer", `Fetched ${ev.brand || ev.network} (${ev.peerOrigin}): its manifest and network file (${files} public files), validated before running.`);
      this.renderMeters();
      return;
    }
    if (ev.kind === "remote_call" && ev.phase === "start") {
      const sent = Object.keys(ev.requestPayload?.sly_data || {});
      const withheld = this.privateKeys().filter((key) => !sent.includes(key));
      this.record("privacy", `Runs ${ev.brand || ev.network}'s agents here, in this browser, on this page's router. Private context sent: ${sent.length ? sent.join(", ") : "none"}. Withheld: ${withheld.length ? withheld.join(", ") : "none"}. Values are never shown here.`);
      return;
    }
    if (ev.kind === "composition_limit" || ev.kind === "composition_skip") {
      this.record("limit", `Stopped: ${ev.reason}${ev.target ? ` (${ev.target})` : ""}.`);
      return;
    }
    if (ev.kind === "consent" && ev.decision === "declined") {
      // site.js records every consent decision itself; nothing to add.
      return;
    }
    if (ev.kind === "compile" && ev.phase === "end" && ev.status === "error") {
      this.record("error", `The network failed validation and did not run: ${ev.error}`);
    }
  }

  /**
   * Add one row.
   *
   * :param kind: A short kind, used for the row's style.
   * :param text: The row's text.
   */
  record(kind, text) {
    if (!this.list) {
      return;
    }
    const row = this.list.ownerDocument.createElement("li");
    row.className = `ledger-${kind}`;
    const time = this.list.ownerDocument.createElement("time");
    const now = new Date();
    time.dateTime = now.toISOString();
    time.textContent = now.toLocaleTimeString("en-US", { hour12: false });
    const label = this.list.ownerDocument.createElement("span");
    label.className = "ledger-kind";
    label.textContent = kind;
    const body = this.list.ownerDocument.createElement("span");
    body.textContent = text;
    row.append(time, label, body);
    this.list.append(row);
    while (this.list.children.length > ActivityLedger.MAX_ROWS) {
      this.list.firstElementChild.remove();
    }
    this.root.querySelector("#ledger-empty")?.setAttribute("hidden", "");
  }

  /**
   * Show the meters for the current message.
   */
  renderMeters() {
    if (!this.meters) {
      return;
    }
    const origins = [...this.counts.origins];
    this.meters.textContent = `This message: ${this.counts.modelCalls} model calls · ${this.counts.toolCalls} tool calls · ${this.counts.peerNetworks} peer networks loaded · origins contacted: ${origins.length ? origins.join(", ") : "none"}.`;
  }
}
