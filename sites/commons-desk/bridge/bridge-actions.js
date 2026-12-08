// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site's network, the bridge loads it in a hidden frame on this site's origin,
// which has no page. Only names in the manifest's "actions.agentTools" reach a partner's
// agents.
//
// Both reads are shared with every site ("*"): they return only the public service
// catalog and the published eligibility rules, the same facts this site's page shows,
// and they store nothing. No write is shared.
import { SharedActions } from "../js/shared-actions.js";

/**
 * Shares the desk's public reads with the partner sites that call its network.
 */
class BridgeActions {
  /**
   * Every site on the web. Used only for reads of public facts.
   */
  static EVERY_SITE = ["*"];

  /**
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.shared(SharedActions.findHelp()));
    actions.register(BridgeActions.shared(SharedActions.checkEligibility()));
  }

  /**
   * Mark a page action definition as a bridge read for every site.
   *
   * :param definition: A read action definition from shared-actions.js.
   * :return: The same definition, shared through the bridge.
   */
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
