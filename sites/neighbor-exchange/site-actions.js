// Registers the Fernhill Neighbor Exchange's operations with the agent runtime.
// Only the names in agent-manifest.json "actions.agentTools" become website_<name> tools.
// No "write" action: the one operation that changes anything, request_match, is
// "irreversible", so the visitor always sees the destination and arguments first.
import { App } from "./js/app.js";
import { ExchangeData } from "./js/exchange-data.js";
import { Calendar } from "./js/calendar.js";
import { SharedActions } from "./js/shared-actions.js";

/**
 * Describes the exchange's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SharedActions.findVolunteerHelp(() => App.page.slotsUsed()));
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.requestMatchAction());
  }

  /**
   * The page's own get_exchange_info: the shared facts plus this tab's slots and requests.
   */
  static readStateAction() {
    return {
      ...SharedActions.getExchangeInfo(),
      description: "Read how the Neighbor Exchange works, its safety rules, what it cannot do, its phone, the slots left for each offer this week, the match requests made in this tab, today's date, and the links to its page and partner sites. Changes nothing.",
      execute: () => App.page.getState(),
    };
  }

  static requestMatchAction() {
    return {
      name: "request_match",
      description: "Request a volunteer for the visitor on a day. First ask for their first name and phone number, and agree the offer and day from website_find_volunteer_help. The browser shows the visitor every detail and asks them to confirm. Returns a reference. Demo: kept in this tab, no coordinator is told.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["offerId", "day", "firstName", "phone"],
        properties: {
          offerId: { type: "string", enum: ExchangeData.offerIds(), description: "Offer id from website_find_volunteer_help." },
          day: { type: "string", enum: Calendar.DAY_CHOICES, description: "The day the visitor chose." },
          firstName: { type: "string", minLength: 1, maxLength: 60, description: "The first name the visitor gave." },
          phone: { type: "string", minLength: 1, maxLength: 40, description: "The phone number the visitor gave." },
          note: { type: "string", maxLength: 300, description: "Optional short note, such as the appointment address." },
        },
      },
      execute: (args) => App.page.requestMatch(args),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
