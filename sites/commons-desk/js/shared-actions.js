// The read actions both this page and its action bridge offer. One definition, so the
// assistant on this page and a partner site's agents get the same tool, with the same
// description, schema and code. Plain data and rules only: no DOM, so the bridge frame,
// which has no page, can load it.
import { Calendar } from "./calendar.js";
import { Eligibility } from "./eligibility.js";
import { HelpFinder } from "./help-finder.js";
import { TownData } from "./town-data.js";

/**
 * Definitions of the shared reads.
 */
export class SharedActions {
  /**
   * :return: The find_help action definition.
   */
  static findHelp() {
    return {
      name: "find_help",
      description: "Find Fernhill's free and low-cost services for a need: food, shelter, health, legal, benefits, digital help, transport, families. Returns each match's hours on the day, address, phone, languages, step-free access and whether it has eligibility rules, plus today's date. Read-only and rule-based. Call it before answering about any service, and again in each turn that needs it.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 1, maxLength: 300, description: "The need in plain words, such as \"food and a doctor on Tuesday, I speak Vietnamese\". No names or phone numbers." },
          category: { type: "string", enum: Object.keys(TownData.CATEGORIES), description: "Optional: only this category." },
          day: { type: "string", enum: Calendar.DAY_CHOICES, description: "Optional: the day the visitor named. Default today." },
          language: { type: "string", enum: Object.keys(TownData.LANGUAGES), description: "Optional: a language the visitor needs." },
        },
      },
      execute: SharedActions.runFindHelp,
    };
  }

  /**
   * :return: The check_eligibility action definition.
   */
  static checkEligibility() {
    return {
      name: "check_eligibility",
      description: "Screen whether a visitor is likely eligible for one Fernhill service, from its published rules. Pass only answers the visitor gave; anything missing comes back in questionsToAsk. Returns status, rules met and not met, and documents to bring. Read-only; only the service can confirm.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["serviceId"],
        properties: {
          serviceId: { type: "string", enum: TownData.serviceIds(), description: "Service id from find_help." },
          age: { type: "integer", minimum: 0, maximum: 120, description: "The visitor's age, if given." },
          householdSize: { type: "integer", minimum: 1, maximum: 20, description: "People in the household, if given." },
          monthlyIncome: { type: "number", minimum: 0, maximum: 1000000, description: "Household monthly income before tax in dollars, if given." },
          fernhillResident: { type: "boolean", description: "Lives in Fernhill, if given." },
          renter: { type: "boolean", description: "Rents their home, if given." },
          uninsured: { type: "boolean", description: "No health insurance covering this care, if given." },
          hasChildUnder3: { type: "boolean", description: "Cares for a child under 3, if given." },
          hasDisability: { type: "boolean", description: "Has a disability, if given." },
          receivesBenefits: { type: "boolean", description: "Enrolled in a public benefit, if given." },
        },
      },
      execute: SharedActions.runCheckEligibility,
    };
  }

  /**
   * :param args: The validated arguments.
   * :return: The help finder's result.
   */
  static runFindHelp(args) {
    return HelpFinder.find(args);
  }

  /**
   * :param args: The validated arguments.
   * :return: The screening result, or {ok: false, reason} for an unknown service.
   */
  static runCheckEligibility(args) {
    const { serviceId, ...answers } = args;
    return Eligibility.check(serviceId, answers);
  }
}
