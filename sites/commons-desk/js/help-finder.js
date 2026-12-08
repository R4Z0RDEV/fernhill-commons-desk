// The help finder: turns a request in plain words into ranked services. Deterministic
// keyword rules, no model, so the page's own search and the agent's find_help tool give
// the same answer, with or without an AI key.
import { Calendar, Clock } from "./calendar.js";
import { Eligibility } from "./eligibility.js";
import { TownData } from "./town-data.js";

/**
 * Finds services for a request.
 */
export class HelpFinder {
  /** Words that point at each category. */
  static CATEGORY_WORDS = {
    food: ["food", "hungry", "groceries", "grocery", "meal", "meals", "eat", "pantry", "fridge", "dinner", "lunch", "breakfast", "formula"],
    shelter: ["shelter", "sleep", "homeless", "bed", "nowhere to stay", "cold", "heat", "heatwave", "warm", "cool", "evicted tonight"],
    health: ["doctor", "clinic", "sick", "medical", "health", "prescription", "medicine", "nurse", "mental", "lonely", "stress", "anxious", "depressed", "sad", "talk to someone", "blood pressure"],
    legal: ["eviction", "evict", "landlord", "lease", "rent", "tenant", "lawyer", "legal", "deposit", "court"],
    benefits: ["benefits", "benefit", "snap", "food stamps", "energy bill", "heating bill", "assistance", "tax", "taxes", "apply for help", "welfare"],
    digital: ["computer", "internet", "email", "laptop", "online", "tech", "smartphone", "phone help", "video call", "password", "wifi"],
    transport: ["bus", "fare", "transit", "pass", "transport", "travel"],
    family: ["baby", "babies", "diaper", "diapers", "nappies", "infant", "toddler", "teen", "teenager", "youth", "kids", "child", "children"],
  };

  /** Words naming each language. */
  static LANGUAGE_WORDS = {
    es: ["spanish", "español", "espanol"],
    vi: ["vietnamese", "tiếng việt", "tieng viet"],
    ar: ["arabic", "العربية"],
    zh: ["chinese", "mandarin", "cantonese", "中文"],
    en: ["english"],
  };

  /** Words that need an emergency answer first. */
  static EMERGENCY_WORDS = ["suicide", "kill myself", "overdose", "chest pain", "can't breathe", "cannot breathe", "emergency", "in danger", "being attacked", "unconscious", "bleeding"];

  /** Kinds of help the Neighbor Exchange's volunteers give, not the town's services. */
  static VOLUNTEER_WORDS = ["ride", "drive me", "lift", "driver", "take me to", "grocery run", "pick up groceries", "deliver", "translate", "translation", "interpreter", "fill in a form", "fill out a form", "help at home", "companion", "visit me"];

  static STEP_FREE_WORDS = ["wheelchair", "step-free", "step free", "walker", "mobility", "can't do stairs", "cannot do stairs"];

  static MAX_MATCHES = 5;

  /**
   * Find services for a request.
   *
   * :param input: {query, category?, day?, language?, neighborhood?}. query is free text;
   *   the others are optional exact filters that win over what the text says.
   * :param now: The current time.
   * :return: The answer, what was understood, and up to MAX_MATCHES ranked matches.
   */
  static find(input, now = Clock.now()) {
    const query = String(input.query || "").trim();
    const text = ` ${query.toLowerCase()} `;
    const understood = HelpFinder.understand(text, input);
    const dayChoice = understood.day || "today";
    const day = Calendar.resolve(dayChoice, now);
    const today = Calendar.today(now);
    const scored = [];
    for (const service of TownData.SERVICES) {
      const scoredService = HelpFinder.score(service, text, understood, day, today);
      if (scoredService) {
        scored.push(scoredService);
      }
    }
    scored.sort((a, b) => b.score - a.score || a.match.name.localeCompare(b.match.name));
    const matches = scored.slice(0, HelpFinder.MAX_MATCHES).map((entry) => entry.match);
    return {
      answer: HelpFinder.answer(matches, understood, day),
      safety: understood.emergency ? TownData.DESK.emergency : null,
      alsoAsk: understood.volunteerHelp
        ? "For a volunteer ride, a grocery run, help at home or a translator, ask the Fernhill Neighbor Exchange."
        : null,
      today: { iso: today.iso, label: today.label, time: today.time },
      day: { choice: dayChoice, iso: day.iso, label: day.label, isToday: day.isToday },
      understood: {
        categories: understood.categories.map((id) => TownData.CATEGORIES[id]),
        language: understood.language ? TownData.LANGUAGES[understood.language] : null,
        stepFree: understood.stepFree,
        age: understood.age,
        neighborhood: understood.neighborhood,
      },
      matches: matches,
      demoData: TownData.DESK.demoNotice,
    };
  }

  /**
   * Read the request: categories, language, day, age, step-free need, neighborhood.
   *
   * :param text: Lower-case request text, padded with spaces.
   * :param input: The exact filters, which win over the text.
   * :return: What the request asks for.
   */
  static understand(text, input) {
    const contains = (word) => new RegExp(`(^|[^\\p{L}])${HelpFinder.escape(word)}($|[^\\p{L}])`, "u").test(text);
    let categories = [];
    if (input.category) {
      categories = [input.category];
    } else {
      for (const [id, words] of Object.entries(HelpFinder.CATEGORY_WORDS)) {
        if (words.some(contains)) {
          categories.push(id);
        }
      }
    }
    let language = input.language || null;
    if (!language) {
      for (const [code, words] of Object.entries(HelpFinder.LANGUAGE_WORDS)) {
        if (code !== "en" && words.some(contains)) {
          language = code;
          break;
        }
      }
    }
    const ageMatch = text.match(/\b(?:i am|i'm|im|aged|age)\s+(\d{1,3})\b|\b(\d{1,3})\s*(?:years? old|yo)\b/);
    let age = ageMatch ? Number(ageMatch[1] || ageMatch[2]) : null;
    if (age !== null && (age < 1 || age > 120)) {
      age = null;
    }
    let neighborhood = input.neighborhood || null;
    if (!neighborhood) {
      neighborhood = TownData.NEIGHBORHOODS.find((name) => contains(name.toLowerCase())) || null;
    }
    return {
      categories: categories,
      language: language,
      day: input.day || Calendar.dayInText(text),
      age: age,
      stepFree: HelpFinder.STEP_FREE_WORDS.some(contains),
      neighborhood: neighborhood,
      emergency: HelpFinder.EMERGENCY_WORDS.some(contains),
      volunteerHelp: HelpFinder.VOLUNTEER_WORDS.some(contains),
    };
  }

  /**
   * Score one service, or return null when it is not relevant.
   *
   * :return: {score, match} or null.
   */
  static score(service, text, understood, day, today) {
    let score = 0;
    const why = [];
    if (understood.categories.includes(service.category)) {
      score += 10;
      why.push(`${TownData.CATEGORIES[service.category]} service`);
    }
    const keywordHits = service.keywords.filter((word) => text.includes(word));
    if (keywordHits.length) {
      score += 6 * Math.min(keywordHits.length, 2);
      why.push(`matches "${keywordHits.slice(0, 2).join('", "')}"`);
    }
    if (score === 0) {
      return null;
    }
    const windows = service.hours[day.weekday] || [];
    const openOnDay = windows.length > 0;
    score += openOnDay ? 3 : -5;
    const languageMatch = understood.language
      ? service.languages.includes(understood.language)
      : null;
    if (languageMatch === true) {
      score += 4;
      why.push(`staff speak ${TownData.LANGUAGES[understood.language]}`);
    } else if (languageMatch === false) {
      score -= 2;
    }
    if (understood.stepFree && !service.stepFree) {
      score -= 6;
    }
    if (understood.neighborhood && service.neighborhood === understood.neighborhood) {
      score += 1;
      why.push(`in ${service.neighborhood}`);
    }
    let ageNote = null;
    if (understood.age !== null && service.eligibility.rules.length) {
      const screen = Eligibility.check(service.id, { age: understood.age });
      if (screen.rulesNotMet.length) {
        score -= 8;
        ageNote = `Age rule: ${screen.rulesNotMet.join("; ")}`;
      }
    }
    const openNow = day.isToday ? Calendar.isOpenAt(service.hours, day.weekday, today.time) : null;
    const next = openOnDay ? null : Calendar.nextOpenDay(service.hours, new Date(day.iso + "T00:00:00"));
    return {
      score: score,
      match: {
        id: service.id,
        name: service.name,
        category: TownData.CATEGORIES[service.category],
        summary: service.summary,
        openOnDay: openOnDay,
        hoursOnDay: Calendar.hoursText(windows),
        openNow: openNow,
        nextOpen: next ? `${next.label}, ${next.hours}` : null,
        hoursNote: service.hoursNote || null,
        address: service.address,
        neighborhood: service.neighborhood,
        phone: service.phone,
        languages: service.languages.map((code) => TownData.LANGUAGES[code]),
        speaksRequestedLanguage: languageMatch,
        stepFree: service.stepFree,
        walkIn: service.walkIn,
        acceptsCallbackRequest: service.callback,
        cost: service.cost,
        whoCanUse: service.eligibility.rules.length ? "Has eligibility rules: check with check_eligibility" : "Open to everyone",
        ageNote: ageNote,
        whyMatched: why.join("; "),
        link: `#service-${service.id}`,
      },
    };
  }

  /**
   * Write the plain-language answer from the matches.
   */
  static answer(matches, understood, day) {
    const when = `${day.label}${day.isToday ? " (today)" : ""}`;
    if (!matches.length) {
      const kinds = Object.values(TownData.CATEGORIES).join(", ");
      return `I could not match that request to a Fernhill service. The desk lists: ${kinds}. Try naming what you need, such as "food on Saturday".`;
    }
    const lines = matches.map((match, index) => {
      const hours = match.openOnDay ? `open ${match.hoursOnDay}` : `closed that day (next: ${match.nextOpen || "no hours listed"})`;
      const language = match.speaksRequestedLanguage === true ? `, speaks ${understood.language ? TownData.LANGUAGES[understood.language] : ""}` : "";
      return `${index + 1}. ${match.name}: ${hours}, ${match.address}${language}.`;
    });
    return `Services for ${when}:\n${lines.join("\n")}`;
  }

  /**
   * Escape a word for use in a regular expression.
   */
  static escape(word) {
    return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
}
