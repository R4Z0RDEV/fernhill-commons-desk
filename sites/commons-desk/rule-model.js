// Fernhill rule model: a deterministic, rule-based stand-in for an LLM, served by this
// site's service worker (sw.js) as an OpenAI-compatible chat-completions endpoint. It is
// the site's published default router (agent-manifest.json llm_router.base_url): it needs
// no key, runs inside the visitor's browser, and sends nothing anywhere.
//
// It is NOT an AI. It knows the three Fernhill agents (the Commons Desk front agent, its
// eligibility screener, and the Neighbor Exchange front agent), picks their tools from
// keywords, and writes answers only from tool results. For anything else, a visitor adds
// their own AI key in the settings panel and the runtime moves to that router.
//
// The same file is published by both Fernhill sites, because a partner network runs on
// the CALLER's router (spec section 4): the Exchange's agents, loaded into the Desk's
// page, are answered by the Desk's service worker, and the other way round.
//
// A classic script (no modules), so a service worker can importScripts() it everywhere.
(function attach(root) {
  "use strict";

  const MODEL_NAME = "fernhill-rules-1";
  const PARTNER_PREFIX = "Hand off to the ";

  const WORDS = {
    emergency: ["emergency", "in danger", "chest pain", "can't breathe", "cannot breathe", "overdose", "suicide", "kill myself", "unconscious", "bleeding"],
    eligibility: ["qualify", "eligible", "eligibility", "can i use", "can i get", "am i allowed", "who can use"],
    volunteer: ["ride", "rides", "drive me", "driver", "drivers", "lift to", "take me", "volunteer", "volunteers", "grocery run", "pick up groceries", "deliver", "translator", "translate", "interpreter", "help at home", "visit me", "companion"],
    official: ["food bank", "free food", "free meal", "free meals", "meal", "meals", "shelter", "shelters", "clinic", "clinics", "doctor", "benefits", "legal", "eviction", "landlord", "lawyer", "bus pass", "diaper", "diapers", "formula", "tax", "taxes", "food stamps", "energy bill"],
    directory: ["other sites", "other site", "who else", "what else can help", "directory", "other agents", "agentic", "other services online"],
    callback: ["call me back", "callback", "call back", "phone me", "ring me"],
    match: ["request", "book", "sign me up", "arrange", "please ask"],
    deskCannot: ["apply for me", "fill in", "fill out", "submit my", "submit an application", "lend", "money", "legal advice", "medical advice", "which medicine", "diagnose", "guarantee"],
    exchangeCannot: ["lend", "money", "medical advice", "which medicine", "legal advice", "ambulance", "pay a volunteer"],
  };

  const TIMES = ["morning", "afternoon", "evening"];
  const FOOTER = "ⓘ Answered by Fernhill's rule-based router in your browser (no AI). Add your own AI key in ⚙ AI model settings for a real conversation.";

  /** What a partner may be asked, by kind: recognized fields only, never free text. */
  const VOLUNTEER_KINDS = {
    ride: ["ride", "rides", "drive", "driver", "lift", "take me", "transport"],
    "grocery run": ["grocery", "groceries", "shopping", "deliver"],
    "tech help": ["phone help", "computer", "laptop", "tablet", "email", "tech", "online", "video call"],
    translation: ["translator", "translate", "translation", "interpreter"],
    "help with forms": ["form", "forms", "paperwork", "letter", "letters"],
    "friendly visit": ["lonely", "visit", "companion", "company"],
  };
  const SERVICE_KINDS = {
    food: ["food", "meal", "meals", "hungry", "pantry", "food bank"],
    shelter: ["shelter", "homeless", "sleep", "bed"],
    health: ["clinic", "clinics", "doctor", "health", "medical", "prescription"],
    "legal help": ["legal", "eviction", "landlord", "lawyer", "tenant"],
    benefits: ["benefits", "food stamps", "energy bill", "tax", "taxes"],
    "bus pass": ["bus pass", "bus"],
    "baby supplies": ["diaper", "diapers", "formula", "baby"],
  };
  const LANGUAGE_NAMES = {
    Spanish: ["spanish", "español", "espanol"],
    Vietnamese: ["vietnamese"],
    Arabic: ["arabic"],
    Chinese: ["chinese", "mandarin", "cantonese"],
  };
  const DAY_PHRASES = { today: "today", tomorrow: "tomorrow", mon: "on Monday", tue: "on Tuesday", wed: "on Wednesday", thu: "on Thursday", fri: "on Friday", sat: "on Saturday", sun: "on Sunday" };
  const DAYS = { monday: "mon", tuesday: "tue", wednesday: "wed", thursday: "thu", friday: "fri", saturday: "sat", sunday: "sun" };

  /**
   * Lower-case text padded with spaces; typographic apostrophes ("don’t") read as plain
   * ones ("don't").
   */
  function lower(text) {
    return ` ${String(text || "").toLowerCase().replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g, "'")} `;
  }

  function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /**
   * True when the text contains one of the words or phrases as whole words, so "ride"
   * does not match "provide".
   */
  function has(text, words) {
    const t = lower(text);
    return words.some((word) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(word)}($|[^\\p{L}\\p{N}])`, "u").test(t));
  }

  /** A phone-like run of digits: 7 to 15 digits, and not a date such as 2026-12-08. */
  const PHONE = /\+?\d[\d\s().-]{5,}\d/g;

  function isPhone(candidate) {
    const digits = candidate.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(candidate.trim());
  }

  function clip(text, max) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length <= max) {
      return clean;
    }
    const cut = clean.slice(0, max - 1);
    return `${cut.slice(0, cut.lastIndexOf(" ") > 40 ? cut.lastIndexOf(" ") : cut.length)}…`;
  }

  /**
   * Remove personal details from a search query (defense in depth: queries to this
   * site's own read actions; partner requests are built from fields, see
   * volunteerRequest and serviceRequest).
   */
  function scrub(text) {
    return String(text || "")
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "")
      .replace(PHONE, (match) => (isPhone(match) ? "" : match))
      .replace(/\b(?:[A-Z]{2}-[A-Z0-9]{4})\b/g, "")
      .replace(/\b(?:[Mm]y name is|[Tt]his is|I'm|I am)\s+[A-Z][a-zA-Z'-]+\b,?/g, "")
      .replace(/^[\s,.;:]+/, "")
      .replace(/\s+([,.])/g, "$1")
      .replace(/(^[\s,.]+)|([\s,]+$)/g, "")
      .replace(/\s{2,}/g, " ");
  }

  function kindsIn(text, kinds) {
    return Object.entries(kinds).filter(([, words]) => has(text, words)).map(([kind]) => kind);
  }

  function languageIn(text) {
    return Object.entries(LANGUAGE_NAMES).find(([, words]) => has(text, words))?.[0] || null;
  }

  /**
   * The request the Commons Desk sends the Neighbor Exchange: built only from recognized
   * fields (kind of help, day, language, wheelchair need), so no name, phone number, note
   * or other free text the visitor typed can reach the partner.
   */
  function volunteerRequest(text) {
    const kinds = kindsIn(text, VOLUNTEER_KINDS);
    const day = dayIn(text);
    const language = languageIn(text);
    const parts = [`Volunteer ${kinds.length ? kinds.join(" or ") : "help"}`];
    if (day) {
      parts.push(DAY_PHRASES[day]);
    }
    let request = parts.join(" ");
    if (language) {
      request += `, ${language} speaker`;
    }
    // The same accessibility words the Exchange's own finder recognizes.
    if (has(text, ["wheelchair", "wheelchair-accessible", "accessible", "ramp", "mobility scooter"])) {
      request += ", wheelchair-accessible vehicle";
    }
    return `${request}?`;
  }

  /**
   * The request the Neighbor Exchange sends the Commons Desk: recognized fields only.
   */
  function serviceRequest(text) {
    const kinds = kindsIn(text, SERVICE_KINDS);
    const day = dayIn(text);
    const language = languageIn(text);
    let request = `Free ${kinds.length ? kinds.join(" and ") : "help"} services`;
    if (day) {
      request += ` ${DAY_PHRASES[day]}`;
    }
    if (language) {
      request += `, staff who speak ${language}`;
    }
    return `${request}?`;
  }

  function firstName(text) {
    const match = String(text || "").match(/\b(?:[Mm]y name is|[Tt]his is|I'm|I am)\s+([A-Z][a-zA-Z'-]{0,39})\b/);
    return match ? match[1] : null;
  }

  function phone(text) {
    const match = (String(text || "").match(PHONE) || []).find(isPhone);
    return match ? match.trim() : null;
  }

  function dayIn(text) {
    const t = lower(text);
    if (/\b(today|tonight)\b/.test(t)) {
      return "today";
    }
    if (/\btomorrow\b/.test(t)) {
      return "tomorrow";
    }
    for (const [name, key] of Object.entries(DAYS)) {
      if (new RegExp(`\\b${name}\\b`).test(t)) {
        return key;
      }
    }
    return null;
  }

  // ---- Eligibility answers ------------------------------------------------------------

  /**
   * The visitor's answers for the eligibility screener, read from free text: none, by
   * design. Keywords cannot tell who a statement is about ("my neighbor is 70"), when
   * ("I used to"), whether it is meant (quotes, "assuming", irony) or later retracted, and
   * a wrong answer could turn into a "Likely eligible" the visitor never earned. So this
   * rule router passes no answers: the screener lists every question, and the page's
   * "Check eligibility" form (or a real model, with a key) gives the exact screening. It
   * can leave answers out, but it can never invent one.
   *
   * :return: An empty object.
   */
  function answersIn() {
    return {};
  }

  // ---- Reading tool results ------------------------------------------------------------

  /**
   * Parse one tool message's content: a site action receipt, an agent's {cruse, text}
   * answer, or a plain runtime message such as "The user declined ...".
   */
  function parse(content) {
    const raw = String(content ?? "");
    try {
      const value = JSON.parse(raw);
      if (value && typeof value === "object") {
        if (typeof value.text === "string" && value.cruse !== undefined) {
          return { kind: "text", text: value.text };
        }
        if (value.status !== undefined && Object.hasOwn(value, "action")) {
          return { kind: "receipt", status: value.status, result: value.result, error: value.error };
        }
        return { kind: "data", value };
      }
    } catch {
      // Plain text.
    }
    return { kind: "text", text: raw };
  }

  /**
   * Describe a failed or skipped call honestly, or return null when it succeeded.
   */
  function failure(name, parsed) {
    if (parsed.kind === "text") {
      const text = parsed.text.trim();
      if (!text) {
        return `${name} gave no answer.`;
      }
      if (/^The user declined/.test(text)) {
        return `You declined, so ${name} was not contacted.`;
      }
      if (/^(Skipped|Error from)/.test(text)) {
        return `${name} could not answer: ${clip(text, 200)}`;
      }
      if (/^Error/.test(text)) {
        return `That did not run: ${clip(text, 200)}`;
      }
      return null;
    }
    if (parsed.kind === "receipt") {
      if (parsed.status === "cancelled") {
        return "You declined, so nothing was sent.";
      }
      if (parsed.status === "unknown") {
        return `It is not known whether that went through (${clip(parsed.error || "no answer", 120)}). Please check the page before trying again.`;
      }
    }
    return null;
  }

  /**
   * A partner's answer, without its own footer (the caller adds one for the whole answer).
   */
  function partnerText(text) {
    return String(text || "").split(FOOTER).join("").trim();
  }

  /**
   * Split a conversation into the system prompt, the current user message and the tool
   * results since that message.
   */
  function turnState(messages) {
    let userIndex = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "user") {
        userIndex = i;
        break;
      }
    }
    const results = [];
    for (let i = userIndex + 1; i < messages.length; i += 1) {
      if (messages[i].role === "tool") {
        results.push({ name: messages[i].name, parsed: parse(messages[i].content) });
      }
    }
    const user = userIndex >= 0 ? String(messages[userIndex].content || "") : "";
    return { system: String(messages[0]?.content || ""), user, results };
  }

  function result(state, name) {
    return state.results.filter((entry) => entry.name === name);
  }

  function call(name, args) {
    return { name, args };
  }

  function partnerTool(tools) {
    return tools.find((tool) => String(tool.function?.description || "").startsWith(PARTNER_PREFIX)) || null;
  }

  function partnerLabel(tool) {
    return String(tool.function.description).slice(PARTNER_PREFIX.length).replace(/ network\..*$/, "");
  }

  function findHelpLines(receipt) {
    const value = receipt.result || {};
    const lines = [];
    if (value.safety) {
      lines.push(`**${value.safety}**`);
    }
    if (Array.isArray(value.matches) && value.matches.length) {
      lines.push(`Services for ${value.day.label}${value.day.isToday ? " (today)" : ""}:`);
      for (const match of value.matches) {
        const when = !match.openOnDay ? `closed that day, next ${match.nextOpen || "not listed"}` : /^Open/.test(match.hoursOnDay) ? match.hoursOnDay.toLowerCase() : `open ${match.hoursOnDay}`;
        const extra = [match.phone ? `phone ${match.phone}` : null, match.languages.length ? `speaks ${match.languages.join(", ")}` : null, match.whoCanUse === "Open to everyone" ? "open to everyone" : "has eligibility rules"].filter(Boolean).join("; ");
        lines.push(`- **${match.name}**: ${when}, ${match.address}. ${extra}.`);
      }
    } else if (value.answer) {
      lines.push(value.answer);
    }
    return lines;
  }

  function volunteerLines(receipt) {
    const value = receipt.result || {};
    const lines = [];
    if (value.safety) {
      lines.push(`**${value.safety}**`);
    }
    if (Array.isArray(value.matches) && value.matches.length) {
      lines.push(`Volunteers${value.day ? ` for ${value.day.label}` : ""}:`);
      for (const match of value.matches) {
        const when = match.availableOnDay === null ? match.weeklyTimes.join("; ") : match.availableOnDay ? match.timesOnDay : "not available that day";
        const van = match.wheelchairAccessibleVehicle ? ", wheelchair-accessible van" : "";
        lines.push(`- **${match.volunteer}** (${match.help}): ${when}; speaks ${match.languages.join(", ")}; covers ${match.areas.join(", ")}${van}; ${match.slotsLeftThisWeek} slots left this week.`);
      }
      lines.push(value.howToRequest);
    } else if (value.answer) {
      lines.push(value.answer);
    }
    return lines;
  }

  // ---- Agents -------------------------------------------------------------------------

  /**
   * The Commons Desk front agent.
   */
  function deskFront(state, tools) {
    const names = tools.map((tool) => tool.function.name);
    const partner = partnerTool(tools);
    const text = state.user;
    const done = new Set(state.results.map((entry) => entry.name));
    if (!state.results.length) {
      const calls = [call("website_find_help", { query: clip(scrub(text), 300) || "help" })];
      if (has(text, WORDS.emergency) || has(text, WORDS.deskCannot) || has(text, WORDS.callback)) {
        calls.push(call("website_get_desk_state", {}));
      }
      if (has(text, WORDS.eligibility) && names.includes("eligibility_screener")) {
        calls.push(call("eligibility_screener", { request: clip(text, 400) }));
      }
      if (partner && has(text, WORDS.volunteer)) {
        calls.push(call(partner.function.name, { request: volunteerRequest(text) }));
        if (!calls.some((entry) => entry.name === "website_get_desk_state") && names.includes("website_get_desk_state")) {
          calls.push(call("website_get_desk_state", {}));
        }
      }
      if (has(text, WORDS.directory) && names.includes("website_get_agent_directory")) {
        calls.push(call("website_get_agent_directory", {}));
      }
      return { calls };
    }
    // A callback request: once the services are known, ask for it (the browser asks the
    // visitor to confirm), or ask for what is missing.
    const wantsCallback = has(text, WORDS.callback) && names.includes("website_request_callback");
    let missing = [];
    if (wantsCallback && !done.has("website_request_callback")) {
      const find = result(state, "website_find_help")[0]?.parsed;
      const desk = result(state, "website_get_desk_state")[0]?.parsed;
      const callbackIds = new Set((desk?.result?.callbackServices || []).map((service) => service.id));
      const matches = (find?.result?.matches || []).filter((match) => callbackIds.size ? callbackIds.has(match.id) : match.acceptsCallbackRequest);
      const named = matches.find((match) => lower(text).includes(match.name.toLowerCase())) || matches[0];
      const details = { serviceId: named?.id, firstName: firstName(text), phone: phone(text), preferredTime: TIMES.find((time) => lower(text).includes(time)) };
      missing = Object.entries({ serviceId: "which service", firstName: "your first name", phone: "your phone number", preferredTime: "the best time (morning, afternoon or evening)" }).filter(([key]) => !details[key]).map(([, label]) => label);
      if (!missing.length) {
        return { calls: [call("website_request_callback", details)] };
      }
    }
    return { content: deskAnswer(state, partner, missing) };
  }

  function deskAnswer(state, partner, missing) {
    const lines = [];
    const desk = result(state, "website_get_desk_state")[0]?.parsed;
    if (has(state.user, WORDS.deskCannot) && desk?.result?.cannotDo) {
      lines.push(`I can't do that here. ${desk.result.cannotDo}`);
    }
    for (const entry of result(state, "website_find_help")) {
      const problem = failure("The service search", entry.parsed);
      lines.push(...(problem ? [problem] : findHelpLines(entry.parsed)));
    }
    for (const entry of result(state, "eligibility_screener")) {
      const problem = failure("The eligibility screener", entry.parsed);
      lines.push("", "**Eligibility** (a screening; only the service can confirm):", problem || entry.parsed.text);
    }
    if (partner) {
      const label = partnerLabel(partner);
      for (const entry of result(state, partner.function.name)) {
        const problem = failure(label, entry.parsed);
        lines.push("", `**${label}** (asked after your OK):`, problem || partnerText(entry.parsed.text));
        const link = (desk?.result?.partnerSites || [])[0]?.page;
        if (!problem && link) {
          lines.push(`Request a volunteer on their page: ${link}`);
        }
      }
    }
    for (const entry of result(state, "website_get_agent_directory")) {
      const problem = failure("The directory", entry.parsed);
      if (problem) {
        lines.push(problem);
        continue;
      }
      lines.push("", "**Other open agentic websites that can help:**");
      for (const site of entry.parsed.result?.sites || []) {
        lines.push(`- **${site.name}**: ${site.offers} ${site.page}${site.callable_from_here ? " (I can ask this one, after your OK)" : ""}`);
      }
    }
    for (const entry of result(state, "website_request_callback")) {
      const problem = failure("The callback request", entry.parsed);
      const value = entry.parsed.result || {};
      if (problem) {
        lines.push("", problem);
      } else if (value.ok === false) {
        lines.push("", `The callback request was not sent: ${value.reason}`);
      } else {
        lines.push("", `Callback request **${value.reference}** recorded: ${value.service}, ${value.preferredTime}, for ${value.firstName} (${value.phone}). ${value.status}`);
      }
    }
    if (missing.length) {
      lines.push("", `To request a callback, tell me ${missing.join(", ")}.`);
    }
    if (desk?.result?.emergency && has(state.user, WORDS.emergency)) {
      lines.unshift(`**${desk.result.emergency}**`);
    }
    lines.push("", FOOTER);
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  /**
   * The Commons Desk's eligibility screener (an internal agent: its answer goes to the
   * front agent, not the visitor).
   */
  function deskScreener(state, tools) {
    const names = tools.map((tool) => tool.function.name);
    const finds = result(state, "website_find_help");
    const checks = result(state, "website_check_eligibility");
    if (!finds.length && names.includes("website_find_help")) {
      return { calls: [call("website_find_help", { query: clip(scrub(state.user), 300) || "help" })] };
    }
    if (!checks.length && finds.length && names.includes("website_check_eligibility")) {
      const matches = (finds[0].parsed.result?.matches || []).filter((match) => match.whoCanUse !== "Open to everyone").slice(0, 2);
      if (matches.length) {
        const answers = answersIn(state.user);
        return { calls: matches.map((match) => call("website_check_eligibility", { serviceId: match.id, ...answers })) };
      }
    }
    const lines = [];
    for (const entry of checks) {
      const problem = failure("The screening", entry.parsed);
      const value = entry.parsed.result || {};
      if (problem || value.ok === false) {
        lines.push(problem || value.reason);
        continue;
      }
      const parts = [`${value.serviceName}: ${value.statusLabel}.`];
      if (value.rulesNotMet.length) {
        parts.push(`Not met: ${value.rulesNotMet.join("; ")}.`);
      }
      if (value.questionsToAsk.length) {
        parts.push(`Still to ask: ${value.questionsToAsk.join(" ")}`);
      }
      if (value.documentsToBring.length) {
        parts.push(`Bring: ${value.documentsToBring.join("; ")}.`);
      }
      lines.push(`- ${parts.join(" ")}`);
    }
    const open = (finds[0]?.parsed.result?.matches || []).filter((match) => match.whoCanUse === "Open to everyone").map((match) => match.name);
    if (open.length) {
      lines.push(`- Open to everyone, no screening needed: ${open.join(", ")}.`);
    }
    if (checks.some((entry) => (entry.parsed.result?.questionsToAsk || []).length)) {
      lines.push("- This rule-based router does not guess answers from your words. Answer the questions in \"Check eligibility\" on this page for an exact screening, or add an AI key.");
    }
    return { content: lines.length ? lines.join("\n") : "No service with eligibility rules matched that request." };
  }

  /**
   * The Neighbor Exchange front agent.
   */
  function exchangeFront(state, tools) {
    const names = tools.map((tool) => tool.function.name);
    const partner = partnerTool(tools);
    const text = state.user;
    const done = new Set(state.results.map((entry) => entry.name));
    if (!state.results.length) {
      const calls = [call("website_find_volunteer_help", { query: clip(scrub(text), 300) || "help" })];
      const askPartner = partner && has(text, WORDS.official);
      if (names.includes("website_get_exchange_info") && (askPartner || has(text, WORDS.exchangeCannot) || has(text, WORDS.emergency) || has(text, WORDS.match))) {
        calls.push(call("website_get_exchange_info", {}));
      }
      if (askPartner) {
        calls.push(call(partner.function.name, { request: serviceRequest(text) }));
      }
      return { calls };
    }
    let missing = [];
    if (has(text, WORDS.match) && names.includes("website_request_match") && !done.has("website_request_match") && !has(text, WORDS.official)) {
      const find = result(state, "website_find_volunteer_help")[0]?.parsed;
      const matches = find?.result?.matches || [];
      const named = matches.find((match) => lower(text).includes(match.volunteer.split(" ")[0].toLowerCase())) || matches[0];
      const details = { offerId: named?.id, day: dayIn(text), firstName: firstName(text), phone: phone(text) };
      missing = Object.entries({ offerId: "which volunteer", day: "which day", firstName: "your first name", phone: "your phone number" }).filter(([key]) => !details[key]).map(([, label]) => label);
      if (!missing.length) {
        return { calls: [call("website_request_match", details)] };
      }
    }
    const lines = [];
    const info = result(state, "website_get_exchange_info")[0]?.parsed;
    if (info?.result && has(text, WORDS.exchangeCannot)) {
      lines.push(`I can't do that here. ${info.result.cannotDo}`);
    }
    const partnerAsked = partner && result(state, partner.function.name).length > 0;
    for (const entry of result(state, "website_find_volunteer_help")) {
      const problem = failure("The volunteer search", entry.parsed);
      if (!problem && partnerAsked && !(entry.parsed.result?.matches || []).length) {
        continue;
      }
      lines.push(...(problem ? [problem] : volunteerLines(entry.parsed)));
    }
    if (partner) {
      const label = partnerLabel(partner);
      for (const entry of result(state, partner.function.name)) {
        const problem = failure(label, entry.parsed);
        lines.push("", `**${label}** (asked after your OK):`, problem || partnerText(entry.parsed.text));
        const link = (info?.result?.partnerSites || [])[0]?.page;
        if (!problem && link) {
          lines.push(`More on their page: ${link}`);
        }
      }
    }
    for (const entry of result(state, "website_request_match")) {
      const problem = failure("The match request", entry.parsed);
      const value = entry.parsed.result || {};
      if (problem) {
        lines.push("", problem);
      } else if (value.ok === false) {
        lines.push("", `The match request was not sent: ${value.reason}`);
      } else {
        lines.push("", `Match request **${value.reference}** recorded: ${value.volunteer} (${value.help}), ${value.date} ${value.window}, for ${value.firstName} (${value.phone}). ${value.status}`);
      }
    }
    if (missing.length) {
      lines.push("", `To request a volunteer, tell me ${missing.join(", ")}.`);
    }
    lines.push("", FOOTER);
    return { content: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
  }

  /**
   * Answer one chat-completions request.
   *
   * :param request: {messages, tools}
   * :return: {content} or {calls: [{name, args}]}
   */
  function respond(request) {
    const tools = request.tools || [];
    const names = tools.map((tool) => tool.function?.name);
    const state = turnState(request.messages || []);
    if (names.includes("website_find_volunteer_help")) {
      return exchangeFront(state, tools);
    }
    if (names.includes("eligibility_screener")) {
      return deskFront(state, tools);
    }
    if (/screen eligibility/.test(state.system) && names.includes("website_check_eligibility")) {
      return deskScreener(state, tools);
    }
    if (names.includes("website_find_help")) {
      return deskFront(state, tools);
    }
    return {
      content: "Fernhill's rule-based router only knows the Fernhill agents. To use this network, add your own AI key in ⚙ AI model settings.",
    };
  }

  /**
   * Turn a response into an OpenAI-compatible server-sent-event stream body.
   */
  function toSse(response) {
    const chunks = [];
    const send = (choice) => chunks.push(`data: ${JSON.stringify({ id: "fernhill-rules", object: "chat.completion.chunk", model: MODEL_NAME, choices: [choice] })}\n\n`);
    if (response.calls) {
      response.calls.forEach((entry, index) => {
        send({ index: 0, delta: { tool_calls: [{ index, id: `rule_${index}_${entry.name}`, type: "function", function: { name: entry.name, arguments: JSON.stringify(entry.args) } }] }, finish_reason: null });
      });
      send({ index: 0, delta: {}, finish_reason: "tool_calls" });
    } else {
      send({ index: 0, delta: { role: "assistant", content: response.content }, finish_reason: null });
      send({ index: 0, delta: {}, finish_reason: "stop" });
    }
    chunks.push("data: [DONE]\n\n");
    return chunks.join("");
  }

  root.FernhillRuleModel = { MODEL_NAME, respond, toSse, scrub, answersIn, firstName, phone, has, WORDS, volunteerRequest, serviceRequest };
})(typeof self !== "undefined" ? self : globalThis);
