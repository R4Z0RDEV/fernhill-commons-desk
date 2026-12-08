// Mounts the assistant inside the Fernhill Commons Desk page.
// Based on the agentify-website skill's templates/site.js (Apache-2.0), filled in for this
// site, with two additions that use only the runtime's public API:
//   - private context: the visitor's private details ride along as sly_data, so the
//     network's allow rule decides which fields may reach a partner site (spec section 5);
//   - the activity ledger: a readable log of every model call, tool call, consent
//     decision, peer hop and private-context field that crossed (spec section 5,
//     "Observable execution"), built from the runtime's trace events.
import { App } from "./js/app.js";
import { ActivityLedger } from "./js/activity-ledger.js";
import { RuleRouter } from "./js/rule-router.js";
import { RuntimeGuard } from "./js/runtime-guard.js";

/**
 * Boots the browser runtime in the page's assistant section.
 */
export class AssistantMount {
  /**
   * The first chat message when a real model is connected.
   */
  static GREETING = "Hi! Tell me what you need, in your own words. I can find Fernhill services open on a given day, check whether you are likely eligible, ask volunteer neighbors about rides, errands or translation, and send a callback request after you confirm it.";

  /**
   * The first chat message on the site's default, keyless router.
   */
  static GREETING_DEMO = "Hi! No AI key needed: I run on Fernhill's rule-based router inside your browser: no AI, and your messages are not sent to any server. Try: \"I'm 70 with no insurance. Do I qualify for the free clinic, and can someone drive me there on Monday?\" I'll ask before contacting Fernhill Neighbor Exchange, which gets only the request shown on the card. Rules are not AI, so for a free-form conversation add your own key in ⚙ AI model settings.";

  /**
   * The confirmation dialog's words for each irreversible action.
   */
  static DIALOGS = {
    request_callback: {
      title: "Send this callback request?",
      sentence: "The service will get your first name, phone number and best time to call. Demo: the request stays in this tab and nobody will call.",
      confirm: "Send the request",
      decline: "Don't send it",
    },
  };

  /** The runtime engine, once booted. */
  static engine = null;

  /** The private-context keys of the latest message, for the ledger. */
  static lastPrivateKeys = [];

  /**
   * Boot the runtime and report the result in the status line.
   *
   * :return: The runtime engine, or null when boot failed.
   */
  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const routerReady = await RuleRouter.ready();
      // Spec checks the reference runtime does not make (duplicate agents, front agent,
      // off-origin definitions, redirects), for this site's network and every partner's.
      // Import the Engine by the URL the runtime itself uses, so there is one class.
      const { Engine } = await import("./runtime/engine.js");
      RuntimeGuard.patchEngine(Engine);
      RuntimeGuard.patchFetch(window);
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      AssistantMount.installPrivateContext(booted.engine);
      AssistantMount.labelRuleRouter();
      AssistantMount.ledger = new ActivityLedger(document.querySelector("#ledger"), booted.trace, {
        privateKeys: () => AssistantMount.lastPrivateKeys,
      });
      const engine = booted.engine;
      const needsKey = !engine.mockLLM && !engine.publisherFundedLLM
        && (!engine.byokKey || engine.byokKey === "demo");
      if (needsKey) {
        status.textContent = "Assistant needs your AI provider key. Add it in AI model settings below.";
      } else if (engine.publisherFundedLLM && !routerReady) {
        status.textContent = "This browser did not start the site's built-in rule router, so the assistant cannot answer without a key. Add your AI key in the settings below, or use \"Find help\" above.";
      } else if (engine.publisherFundedLLM || engine.mockLLM) {
        status.textContent = "Assistant connected on Fernhill's rule-based router in your browser (no AI key needed; answers are worked out on your device).";
        AssistantMount.greet(AssistantMount.GREETING_DEMO);
      } else {
        status.textContent = "Assistant connected to this page, on the AI provider you chose.";
        AssistantMount.greet(AssistantMount.GREETING);
      }
      return booted.engine;
    } catch (error) {
      // The page must keep working without the assistant.
      status.textContent = "The assistant could not load. You can still use the page directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * Pass the visitor's private details to every turn as private context (sly_data).
   * The runtime keeps sly_data out of prompts and filters it at every network boundary:
   * only fields the front agent's allow rule names reach a partner network.
   *
   * :param engine: The runtime engine.
   */
  static installPrivateContext(engine) {
    const runTurn = engine.runTurn.bind(engine);
    engine.runTurn = (text, options = {}) => {
      const slyData = { ...(options.slyData || {}), ...AssistantMount.privateContext() };
      AssistantMount.lastPrivateKeys = Object.keys(slyData);
      return runTurn(text, { ...options, slyData: slyData });
    };
  }

  /**
   * :return: The visitor's private details that are set, as sly_data fields.
   */
  static privateContext() {
    const details = App.page.getPrivateDetails();
    const context = {};
    if (details.neighborhood) {
      context.neighborhood = details.neighborhood;
    }
    if (details.firstName) {
      context.first_name = details.firstName;
    }
    if (details.phone) {
      context.phone = details.phone;
    }
    return context;
  }

  /**
   * Keep the runtime's model badge honest. The runtime calls any non-mock router's reply
   * a "real LLM"; this site's default router is a rule engine, so its badge says so. Only
   * the badge's words change: the runtime itself is used unchanged.
   */
  static labelRuleRouter() {
    const badge = document.querySelector("#agent-app .ns-llmbadge");
    if (!badge || typeof MutationObserver === "undefined") {
      return;
    }
    const relabel = () => {
      if (/fernhill-rules-1/.test(badge.textContent) && !/rule-based/.test(badge.textContent)) {
        badge.textContent = "● rule-based router (no AI)";
        badge.title = "Answered by this site's rule-based router (rule-model.js), running in your browser. Not an AI model. Add a key in AI model settings to use one.";
      }
    };
    new MutationObserver(relabel).observe(badge, { childList: true, characterData: true, subtree: true });
    relabel();
  }

  /**
   * Replace the runtime's general first chat message.
   *
   * :param text: The greeting.
   */
  static greet(text) {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = text;
    }
  }

  /**
   * Ask the visitor to confirm actions before they run. This page's own irreversible
   * actions get this page's dialog; anything else gets the runtime's own dialog.
   *
   * :param items: The actions waiting for confirmation.
   * :return: True when the visitor confirms.
   * :raises Error: The site's reason when its own check refuses, or when a chat form
   *   bundles one of this page's DIALOGS actions with other actions.
   */
  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.ledger?.record("decision", `${confirmed ? "You confirmed" : "You declined"}: ${items.map((item) => `${item.action} on ${item.origin}`).join(", ")}`);
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /**
   * Ask the visitor, with the runtime's consent card, whether to contact a partner site.
   *
   * :param info: What the card shows: the partner's label and host and the request.
   * :return: "allow", "always" or "decline", unchanged.
   */
  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    AssistantMount.ledger?.record("consent", `Consent card for ${info.peerLabel} (${info.peerOrigin}): ${decision === "decline" ? "declined, nothing was sent" : decision === "always" ? "allowed for this page visit" : "allowed once"}`);
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /**
   * Name the newest consent card after its title, for screen readers, and move focus to
   * it unless the visitor is typing in the page's own form.
   */
  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    title.tabIndex = -1;
    title.focus();
  }

  /**
   * Work out what the dialog says for one action: its words, the readable details with
   * the destination, the exact call, and the site's refusal, if any.
   *
   * :param item: An action waiting for confirmation.
   * :return: The dialog's content as plain data.
   */
  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      console.error("Could not add details to the confirmation dialog", error);
    }
    if (!details.refusal) {
      details = { "Destination": `${item.origin} (this site)`, ...details };
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * Readable details of one irreversible action, from the page's own read-only check.
   *
   * :param action: The action name.
   * :param args: The action's arguments.
   * :return: Details by label, or {refusal: reason}.
   */
  static reviewDetails(action, args) {
    if (action === "request_callback") {
      const check = App.page.checkCallback(args);
      if (!check.ok) {
        return { refusal: check.reason };
      }
      return check.details;
    }
    return {};
  }

  /**
   * Open the confirmation dialog: a question, a sentence, the details, the exact call
   * under "Technical details", and two buttons.
   */
  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      exact.open = true;
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  /**
   * Remove the closed dialog and report the visitor's choice.
   */
  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  /**
   * Put focus back in the chat input when a dialog or card left it on the page body.
   */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

// Boot only in a browser. Node tests import this file to check the dialog's words.
if (typeof window !== "undefined") {
  await AssistantMount.start();
}
