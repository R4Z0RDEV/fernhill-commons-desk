// The eligibility screener: the service rules in town-data.js, applied to what the
// visitor says about themselves. Deterministic code, no model. It never says
// "guaranteed": only the service itself can confirm.
import { TownData } from "./town-data.js";

/**
 * Applies a service's eligibility rules to a visitor's answers.
 */
export class Eligibility {
  /** The answers a rule can ask for, with the question shown when one is missing. */
  static QUESTIONS = {
    age: "How old are you?",
    householdSize: "How many people live in your household, including you?",
    monthlyIncome: "What is your household's total monthly income before tax, in dollars?",
    fernhillResident: "Do you live in Fernhill?",
    renter: "Do you rent your home?",
    uninsured: "Are you without health insurance, or does your insurance not cover this care?",
    hasChildUnder3: "Do you care for a child under 3?",
    hasDisability: "Do you have a disability?",
    receivesBenefits: "Are you enrolled in a public benefit, such as food or energy assistance?",
  };

  /**
   * The monthly income limit for a household at the given percent of the guideline.
   *
   * :param householdSize: People in the household, 1 or more.
   * :param percent: Only 200 is defined.
   * :return: The limit in whole dollars.
   */
  static incomeLimit(householdSize, percent = 200) {
    if (percent !== 200) {
      throw new Error(`No income table for ${percent}%.`);
    }
    const table = TownData.INCOME_LIMIT_200;
    const sizes = Object.keys(table).map(Number);
    const largest = Math.max(...sizes);
    if (householdSize <= largest) {
      return table[householdSize];
    }
    return table[largest] + (householdSize - largest) * TownData.INCOME_LIMIT_EXTRA_PERSON;
  }

  /**
   * Evaluate one rule.
   *
   * :param rule: A rule from town-data.js.
   * :param answers: The visitor's answers.
   * :return: {result: "met"|"unmet"|"unknown", text, missing: [answer names]}
   */
  static evaluate(rule, answers) {
    const has = (name) => answers[name] !== undefined && answers[name] !== null;
    switch (rule.type) {
      case "resident":
        if (!has("fernhillResident")) {
          return { result: "unknown", text: "Lives in Fernhill", missing: ["fernhillResident"] };
        }
        return { result: answers.fernhillResident ? "met" : "unmet", text: "Lives in Fernhill", missing: [] };
      case "minAge":
        if (!has("age")) {
          return { result: "unknown", text: `Aged ${rule.value} or over`, missing: ["age"] };
        }
        return { result: answers.age >= rule.value ? "met" : "unmet", text: `Aged ${rule.value} or over`, missing: [] };
      case "ageRange":
        if (!has("age")) {
          return { result: "unknown", text: `Aged ${rule.min} to ${rule.max}`, missing: ["age"] };
        }
        return { result: answers.age >= rule.min && answers.age <= rule.max ? "met" : "unmet", text: `Aged ${rule.min} to ${rule.max}`, missing: [] };
      case "income": {
        const text = `Household income at or below ${rule.percent}% of the town guideline`;
        const missing = ["householdSize", "monthlyIncome"].filter((name) => !has(name));
        if (missing.length) {
          return { result: "unknown", text, missing };
        }
        const limit = Eligibility.incomeLimit(answers.householdSize, rule.percent);
        return {
          result: answers.monthlyIncome <= limit ? "met" : "unmet",
          text: `${text} ($${limit.toLocaleString("en-US")} a month for a household of ${answers.householdSize})`,
          missing: [],
        };
      }
      case "flag": {
        const text = rule.label || rule.flag;
        if (!has(rule.flag)) {
          return { result: "unknown", text, missing: [rule.flag] };
        }
        return { result: answers[rule.flag] ? "met" : "unmet", text, missing: [] };
      }
      case "anyOf": {
        const parts = rule.of.map((inner) => Eligibility.evaluate(inner, answers));
        if (parts.some((part) => part.result === "met")) {
          return { result: "met", text: rule.label, missing: [] };
        }
        if (parts.every((part) => part.result === "unmet")) {
          return { result: "unmet", text: rule.label, missing: [] };
        }
        return { result: "unknown", text: rule.label, missing: [...new Set(parts.flatMap((part) => part.missing))] };
      }
      default:
        throw new Error(`Unknown eligibility rule type: ${rule.type}`);
    }
  }

  /**
   * Screen a visitor for one service.
   *
   * :param serviceId: A service id.
   * :param answers: The visitor's answers; missing ones are undefined.
   * :return: {ok: true, ...result} or {ok: false, reason, field} for an unknown service.
   */
  static check(serviceId, answers = {}) {
    const service = TownData.service(serviceId);
    if (!service) {
      return { ok: false, reason: `There is no service with the id "${serviceId}".`, field: "serviceId" };
    }
    const results = service.eligibility.rules.map((rule) => Eligibility.evaluate(rule, answers));
    const missing = [...new Set(results.flatMap((result) => result.missing))];
    let status = "likely_eligible";
    if (results.some((result) => result.result === "unmet")) {
      status = "likely_not_eligible";
    } else if (results.some((result) => result.result === "unknown")) {
      status = "need_more_information";
    }
    const labels = {
      likely_eligible: "Likely eligible",
      likely_not_eligible: "Likely not eligible",
      need_more_information: "Need more information",
    };
    return {
      ok: true,
      serviceId: service.id,
      serviceName: service.name,
      status: status,
      statusLabel: labels[status],
      openToEveryone: service.eligibility.rules.length === 0,
      rulesMet: results.filter((result) => result.result === "met").map((result) => result.text),
      rulesNotMet: results.filter((result) => result.result === "unmet").map((result) => result.text),
      questionsToAsk: missing.map((name) => Eligibility.QUESTIONS[name]),
      documentsToBring: [...service.eligibility.documents],
      note: "This is a screening based on the published rules. Only the service can confirm eligibility.",
    };
  }
}
