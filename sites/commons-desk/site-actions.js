// Registers the Fernhill Commons Desk's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Every action wraps a method of App.page or a shared definition; no business rule
// lives here. There is deliberately no "write" action: the one operation that changes
// anything, request_callback, is "irreversible", so the runtime always shows the visitor
// the destination and arguments first (spec section 3.1).
import { App } from "./js/app.js";
import { CallbackBook } from "./js/callback-book.js";
import { SharedActions } from "./js/shared-actions.js";
import { TownData } from "./js/town-data.js";

/**
 * Describes the desk's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SharedActions.findHelp());
    actions.register(SharedActions.checkEligibility());
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.directoryAction());
    actions.register(SiteActions.requestCallbackAction());
  }

  /**
   * :return: The get_desk_state action definition.
   */
  static readStateAction() {
    return {
      name: "get_desk_state",
      description: "Read the desk's facts: today's date, the desk's address, phone and hours, the emergency line, which services take callback requests, the callback requests made in this tab, the visitor's neighborhood if set, the partner site's page link, and what the desk cannot do. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  /**
   * :return: The page state.
   */
  static readState() {
    return App.page.getState();
  }

  /**
   * :return: The get_agent_directory action definition.
   */
  static directoryAction() {
    return {
      name: "get_agent_directory",
      description: "Read this site's published directory (directory.json) of other open agentic websites that help residents: what each offers, its page, its network URL and whether this assistant can ask it. Call it when the visitor asks what else can help or who else to ask. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readDirectory,
    };
  }

  /**
   * Fetch the published directory from this site.
   *
   * :return: A promise of the directory.
   * :raises Error: When it cannot be read; the runtime then reports an unknown outcome.
   */
  static async readDirectory() {
    const response = await fetch(new URL("./directory.json", import.meta.url));
    if (!response.ok) {
      throw new Error(`directory.json answered ${response.status}.`);
    }
    return response.json();
  }

  /**
   * :return: The request_callback action definition.
   */
  static requestCallbackAction() {
    return {
      name: "request_callback",
      description: "Ask a Fernhill service to phone the visitor back. First ask for their first name, phone number and best time, and the service. Only for a service in callbackServices from website_get_desk_state. The browser shows the visitor every detail and asks them to confirm. Returns a reference. Demo: kept in this tab, nobody will call.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["serviceId", "firstName", "phone", "preferredTime"],
        properties: {
          serviceId: { type: "string", enum: TownData.callbackServiceIds(), description: "Service id from website_get_desk_state callbackServices." },
          firstName: { type: "string", minLength: 1, maxLength: 60, description: "The first name the visitor gave." },
          phone: { type: "string", minLength: 1, maxLength: 40, description: "The phone number the visitor gave." },
          preferredTime: { type: "string", enum: Object.keys(CallbackBook.TIMES), description: "The time of day the visitor chose." },
          note: { type: "string", maxLength: 300, description: "Optional short note from the visitor." },
        },
      },
      execute: SiteActions.requestCallback,
    };
  }

  /**
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The receipt, or {ok: false, reason, field}.
   */
  static requestCallback(args) {
    return App.page.requestCallback(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
