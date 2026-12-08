// The volunteer finder: turns a request in plain words into ranked volunteer offers.
// Deterministic keyword rules, no model: the page's search, the agent's tool and the
// bridge that other sites call all give the same answer.
import { Calendar, Clock } from "./calendar.js";
import { ExchangeData } from "./exchange-data.js";

/**
 * Finds volunteer offers for a request.
 */
export class VolunteerFinder {
  static KIND_WORDS = {
    ride: ["ride", "drive", "driver", "lift", "take me", "transport", "appointment", "car", "van", "clinic", "doctor", "hospital"],
    groceries: ["grocery", "groceries", "shopping", "food parcel", "food bank", "pick up food", "deliver"],
    tech_help: ["phone", "tablet", "computer", "laptop", "email", "video call", "tech", "online", "app", "internet", "smartphone"],
    translation: ["translate", "translation", "translator", "interpreter", "interpret", "speak", "language"],
    forms_help: ["form", "forms", "letter", "letters", "paperwork", "application", "fill in", "fill out"],
    companionship: ["lonely", "visit", "company", "chat", "companion", "friend"],
  };

  static LANGUAGE_WORDS = {
    es: ["spanish", "español", "espanol"],
    vi: ["vietnamese", "tiếng việt", "tieng viet"],
    ar: ["arabic", "العربية"],
    zh: ["chinese", "mandarin", "cantonese", "中文"],
  };

  static ACCESSIBLE_WORDS = ["wheelchair", "accessible", "ramp", "mobility scooter"];

  static EMERGENCY_WORDS = ["emergency", "ambulance", "chest pain", "can't breathe", "cannot breathe", "overdose", "in danger", "suicide"];

  /** Kinds of help that belong to the town's official services, not volunteers. */
  static SERVICE_WORDS = ["food bank", "free meal", "shelter", "clinic", "benefits", "legal", "eviction", "lawyer", "bus pass", "diapers", "tax"];

  static MAX_MATCHES = 5;

  /**
   * Find offers for a request.
   *
   * :param input: {query, kind?, day?, language?, area?}; the optional filters win over
   *   what the text says.
   * :param slotsUsed: Offer id → requests already made (a fresh page has none).
   * :param now: The current time.
   * :return: The answer, what was understood and up to MAX_MATCHES ranked offers.
   */
  static find(input, slotsUsed = {}, now = Clock.now()) {
    const text = ` ${String(input.query || "").trim().toLowerCase()} `;
    const contains = (word) => new RegExp(`(^|[^\\p{L}])${VolunteerFinder.escape(word)}($|[^\\p{L}])`, "u").test(text);
    let kinds = input.kind ? [input.kind] : Object.entries(VolunteerFinder.KIND_WORDS).filter(([, words]) => words.some(contains)).map(([id]) => id);
    // "I speak Vietnamese" names a language, not a need for an interpreter, when the
    // request asks for something else too (such as a ride with a Vietnamese speaker).
    if (!input.kind && kinds.length > 1 && kinds.includes("translation")) {
      const asked = VolunteerFinder.KIND_WORDS.translation.filter(contains);
      if (asked.every((word) => ["speak", "language"].includes(word))) {
        kinds = kinds.filter((kind) => kind !== "translation");
      }
    }
    let language = input.language || null;
    if (!language) {
      for (const [code, words] of Object.entries(VolunteerFinder.LANGUAGE_WORDS)) {
        if (words.some(contains)) {
          language = code;
          break;
        }
      }
    }
    // A named language with no other need usually means an interpreter.
    if (!kinds.length && language) {
      kinds = ["translation"];
    }
    const area = input.area || ExchangeData.AREAS.find((name) => contains(name.toLowerCase())) || null;
    const dayChoice = input.day || Calendar.dayInText(text) || null;
    const day = dayChoice ? Calendar.resolve(dayChoice, now) : null;
    const needsAccessible = VolunteerFinder.ACCESSIBLE_WORDS.some(contains);
    const scored = [];
    for (const offer of ExchangeData.OFFERS) {
      if (!kinds.includes(offer.kind)) {
        continue;
      }
      let score = 10;
      const why = [ExchangeData.KINDS[offer.kind]];
      const windows = day ? offer.days[day.weekday] || [] : null;
      if (day) {
        score += windows.length ? 5 : -6;
      }
      const speaks = language ? offer.languages.includes(language) : null;
      if (speaks === true) {
        score += 5;
        why.push(`speaks ${ExchangeData.LANGUAGES[language]}`);
      } else if (speaks === false) {
        score -= 4;
      }
      const servesArea = area ? offer.areas.includes(area) : null;
      if (servesArea === true) {
        score += 2;
        why.push(`covers ${area}`);
      } else if (servesArea === false) {
        score -= 3;
      }
      if (needsAccessible && offer.kind === "ride") {
        score += offer.accessibleVehicle ? 6 : -8;
      }
      const slotsLeft = Math.max(0, offer.slotsPerWeek - (slotsUsed[offer.id] || 0));
      // A full offer cannot be requested, so it ranks below any offer that can.
      if (slotsLeft === 0) {
        score -= 30;
      }
      scored.push({
        score: score,
        match: {
          id: offer.id,
          volunteer: offer.volunteer,
          help: ExchangeData.KINDS[offer.kind],
          availableOnDay: day ? windows.length > 0 : null,
          timesOnDay: day ? Calendar.hoursText(windows) : null,
          weeklyTimes: Calendar.weeklyHours(offer.days),
          areas: offer.areas,
          languages: offer.languages.map((code) => ExchangeData.LANGUAGES[code]),
          speaksRequestedLanguage: speaks,
          servesRequestedArea: servesArea,
          wheelchairAccessibleVehicle: offer.kind === "ride" ? offer.accessibleVehicle : null,
          slotsLeftThisWeek: slotsLeft,
          note: offer.note,
          whyMatched: why.join("; "),
          link: `#offer-${offer.id}`,
        },
      });
    }
    scored.sort((a, b) => b.score - a.score || a.match.volunteer.localeCompare(b.match.volunteer));
    const matches = scored.slice(0, VolunteerFinder.MAX_MATCHES).map((entry) => entry.match);
    const today = Calendar.today(now);
    return {
      answer: VolunteerFinder.answer(matches, kinds, day),
      safety: VolunteerFinder.EMERGENCY_WORDS.some(contains)
        ? "The exchange is not emergency help. If someone is in danger or needs urgent medical help, call your local emergency number (911 in the US) now."
        : null,
      alsoAsk: VolunteerFinder.SERVICE_WORDS.some(contains)
        ? "For the town's official services, such as food banks, clinics, shelters, benefits or legal aid, ask the Fernhill Commons Desk."
        : null,
      today: { iso: today.iso, label: today.label },
      day: day ? { iso: day.iso, label: day.label, isToday: day.isToday } : null,
      understood: {
        help: kinds.map((id) => ExchangeData.KINDS[id]),
        language: language ? ExchangeData.LANGUAGES[language] : null,
        area: area,
        wheelchairAccessible: needsAccessible,
      },
      matches: matches,
      howToRequest: "Request a match on the Neighbor Exchange page. A coordinator confirms it. Everything is free.",
      demoData: ExchangeData.EXCHANGE.demoNotice,
    };
  }

  /**
   * Write the plain-language answer.
   */
  static answer(matches, kinds, day) {
    if (!kinds.length) {
      return `I could not tell what kind of help you need. Volunteers offer: ${Object.values(ExchangeData.KINDS).join(", ")}.`;
    }
    if (!matches.length) {
      return "No volunteer offers match that request.";
    }
    const when = day ? ` on ${day.label}` : "";
    const lines = matches.map((match, index) => {
      const times = day ? (match.availableOnDay ? match.timesOnDay : "not available that day") : match.weeklyTimes.join("; ");
      return `${index + 1}. ${match.volunteer} (${match.help}): ${times}; speaks ${match.languages.join(", ")}; ${match.slotsLeftThisWeek} slots left this week.`;
    });
    return `Volunteer offers${when}:\n${lines.join("\n")}`;
  }

  /**
   * Escape a word for a regular expression.
   */
  static escape(word) {
    return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
}
