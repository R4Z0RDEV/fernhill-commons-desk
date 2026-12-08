// The actions this site shares with other agent sites, through its action bridge.
// The bridge loads this module in a hidden frame on this site's origin, with no page.
//
// Both reads are shared with every site ("*"): they return only what the public board
// shows (volunteers by first name and initial, their times, areas and languages) and the
// exchange's public facts. They run on a fresh store, as a new page would. No write is
// shared: a match request is made on this site's own page, with its own confirmation.
import { SharedActions } from "../js/shared-actions.js";

/**
 * Shares the exchange's public reads with the partner sites that call its network.
 */
class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.shared(SharedActions.findVolunteerHelp()));
    actions.register(BridgeActions.shared(SharedActions.getExchangeInfo()));
  }

  static shared(definition) {
    return {
      ...definition,
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
