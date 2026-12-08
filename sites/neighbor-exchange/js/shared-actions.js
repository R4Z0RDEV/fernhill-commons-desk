// The read actions both this page and its action bridge offer: one definition, the same
// description, schema and code for this site's assistant and for partner sites' agents.
// No DOM, so the bridge frame, which has no page, can load it.
import { Calendar } from "./calendar.js";
import { ExchangeData } from "./exchange-data.js";
import { SiteConfig } from "./site-config.js";
import { VolunteerFinder } from "./volunteer-finder.js";

/**
 * Definitions of the shared reads.
 */
export class SharedActions {
  /**
   * :param slotsUsed: A function returning offer id → requests made, for the page. The
   *   bridge, which starts fresh like a new page, passes none.
   * :return: The find_volunteer_help action definition.
   */
  static findVolunteerHelp(slotsUsed = () => ({})) {
    return {
      name: "find_volunteer_help",
      description: "Find Fernhill volunteer neighbors who offer rides to appointments, grocery runs, phone and tech help, translation, help with letters and forms, or friendly visits. Returns each match's times on the day, languages, areas, wheelchair-accessible vehicle, slots left this week and how to request. Read-only and rule-based. Call it before answering about volunteers.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 1, maxLength: 300, description: "The need in plain words, such as \"a ride to a clinic on Monday, Vietnamese speaker\". No names or phone numbers." },
          kind: { type: "string", enum: Object.keys(ExchangeData.KINDS), description: "Optional: only this kind of help." },
          day: { type: "string", enum: Calendar.DAY_CHOICES, description: "Optional: the day needed." },
          language: { type: "string", enum: Object.keys(ExchangeData.LANGUAGES), description: "Optional: a language needed." },
          area: { type: "string", enum: ExchangeData.AREAS, description: "Optional: the visitor's neighborhood." },
        },
      },
      execute: (args) => VolunteerFinder.find(args, slotsUsed()),
    };
  }

  /**
   * :return: The get_exchange_info action definition.
   */
  static getExchangeInfo() {
    return {
      name: "get_exchange_info",
      description: "Read how the Neighbor Exchange works, its safety rules, what it cannot do, its phone and coordinator hours, the kinds of help and areas, today's date, and the links to its page and partner sites. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SharedActions.exchangeInfo,
    };
  }

  /**
   * :return: The exchange's public facts.
   */
  static exchangeInfo() {
    const today = Calendar.today();
    return {
      today: { iso: today.iso, label: today.label },
      name: ExchangeData.EXCHANGE.name,
      phone: ExchangeData.EXCHANGE.phone,
      coordinatorHours: ExchangeData.EXCHANGE.hours,
      howItWorks: ExchangeData.EXCHANGE.howItWorks,
      safety: ExchangeData.EXCHANGE.safety,
      cannotDo: ExchangeData.EXCHANGE.cannotDo,
      kindsOfHelp: Object.values(ExchangeData.KINDS),
      areas: ExchangeData.AREAS,
      page: new URL("../", import.meta.url).href,
      partnerSites: [{
        name: SiteConfig.partnerName,
        page: SiteConfig.partnerPage,
        offers: "Fernhill's official free services: food, shelter, health, legal aid, benefits, digital help, transport and families.",
      }],
      demoData: ExchangeData.EXCHANGE.demoNotice,
    };
  }
}
