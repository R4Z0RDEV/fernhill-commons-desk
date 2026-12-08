// The Fernhill Neighbor Exchange page. One page object, App.page, owns the page state;
// the page's own forms and the assistant's site actions call the same methods.
// Operations refuse bad input by returning {ok: false, reason, field} and change
// nothing; they never move focus (the page's handlers do that).
import { Calendar } from "./calendar.js";
import { ExchangeData } from "./exchange-data.js";
import { MatchBook } from "./match-book.js";
import { SharedActions } from "./shared-actions.js";
import { SiteConfig } from "./site-config.js";
import { VolunteerFinder } from "./volunteer-finder.js";

/**
 * The page object and the page's own event handlers.
 */
class ExchangePage {
  /**
   * :param doc: The page document.
   */
  constructor(doc) {
    this.doc = doc;
    this.matches = new MatchBook();
  }

  el(id) {
    return this.doc.getElementById(id);
  }

  /**
   * Fill the page and connect its forms.
   */
  mount() {
    const dayPairs = [["tomorrow", "Tomorrow"], ...["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((key) => [key, Calendar.WEEKDAY_NAMES[key][0][0].toUpperCase() + Calendar.WEEKDAY_NAMES[key][0].slice(1)])];
    this.fillSelect("finder-kind", [["", "Any kind of help"], ...Object.entries(ExchangeData.KINDS)]);
    this.fillSelect("finder-day", [["", "Any day"], ["today", "Today"], ...dayPairs]);
    this.fillSelect("finder-language", [["", "Any language"], ...Object.entries(ExchangeData.LANGUAGES)]);
    this.fillSelect("finder-area", [["", "Any area"], ...ExchangeData.AREAS.map((name) => [name, name])]);
    this.fillSelect("match-offer", ExchangeData.OFFERS.map((offer) => [offer.id, `${offer.volunteer}: ${ExchangeData.KINDS[offer.kind]}`]));
    this.fillSelect("match-day", [["today", "Today"], ...dayPairs]);
    this.el("today-label").textContent = Calendar.today().label;
    this.renderBoard();
    this.renderMatches();
    this.el("finder-form").addEventListener("submit", this.onFinderSubmit.bind(this));
    this.el("match-form").addEventListener("submit", this.onMatchSubmit.bind(this));
    this.watchFieldErrors("match-error", ["match-offer", "match-day", "match-first-name", "match-phone", "match-note"]);
    if (typeof window !== "undefined") {
      this.el("network-url").textContent = `${new URL("./", this.doc.baseURI).href}fernhill_neighbor_exchange`;
    }
  }

  /**
   * Clear a form's refusal as soon as the visitor changes a field, so a corrected value
   * can be submitted (a custom validity message would otherwise block the next submit).
   */
  watchFieldErrors(errorId, fieldIds) {
    const clear = () => {
      for (const id of fieldIds) {
        this.el(id).setCustomValidity("");
        this.el(id).removeAttribute("aria-invalid");
        this.el(id).removeAttribute("aria-describedby");
      }
      this.el(errorId).textContent = "";
    };
    for (const id of fieldIds) {
      this.el(id).addEventListener("input", clear);
      this.el(id).addEventListener("change", clear);
    }
  }

  fillSelect(id, pairs) {
    const select = this.el(id);
    select.replaceChildren(...pairs.map(([value, label]) => new Option(label, value)));
    select.value = pairs.length ? pairs[0][0] : "";
  }

  // ---- State and operations (the site actions wrap these) ----------------------------

  /**
   * :return: The page's state as plain JSON, for the assistant's read action.
   */
  getState() {
    return {
      ...SharedActions.exchangeInfo(),
      slotsLeftThisWeek: Object.fromEntries(ExchangeData.OFFERS.map((offer) => [offer.id, this.matches.slotsLeft(offer.id)])),
      // Reference, what and when, and status; never names, phones or notes: this state
      // can reach a model.
      matchRequestsThisTab: this.matches.receipts().map(({ reference, volunteer, help, date, window, status }) => ({ reference, volunteer, help, date, window, status })),
    };
  }

  /**
   * Find volunteer offers, counting requests made on this page. Changes nothing.
   */
  findVolunteerHelp(input) {
    return VolunteerFinder.find(input, this.matches.slotsUsed());
  }

  /**
   * :return: Offer id → requests made in this tab.
   */
  slotsUsed() {
    return this.matches.slotsUsed();
  }

  /**
   * Check a match request without recording it, for the confirmation dialog.
   *
   * :return: {ok: true, details} or {ok: false, reason, field}.
   */
  checkMatch(args) {
    const checked = this.matches.check(args);
    if (!checked.ok) {
      return checked;
    }
    return {
      ok: true,
      details: {
        "Volunteer": checked.offer.volunteer,
        "Help": ExchangeData.KINDS[checked.offer.kind],
        "Day": `${checked.date.label}, ${Calendar.hoursText(checked.offer.days[checked.date.weekday])}`,
        "Your first name": checked.firstName,
        "Your phone": checked.phone,
        "Note": checked.note || "(none)",
        "Stays on": "This page only. Demo: no coordinator is told.",
      },
    };
  }

  /**
   * Record a match request and show it on the page.
   *
   * :return: The receipt, or {ok: false, reason, field}.
   */
  requestMatch(args) {
    const receipt = this.matches.place(args);
    if (receipt.ok) {
      this.el("match-error").textContent = "";
      this.renderMatches();
      this.renderBoard();
    }
    return receipt;
  }

  // ---- Rendering --------------------------------------------------------------------

  renderBoard() {
    this.el("offer-list").replaceChildren(...ExchangeData.OFFERS.map((offer) => {
      const card = this.doc.createElement("article");
      card.className = "service-card";
      card.id = `offer-${offer.id}`;
      const tag = this.doc.createElement("p");
      tag.className = "tag";
      tag.textContent = ExchangeData.KINDS[offer.kind];
      const heading = this.doc.createElement("h3");
      heading.textContent = offer.volunteer;
      const note = this.doc.createElement("p");
      note.textContent = offer.note;
      const facts = this.doc.createElement("dl");
      const rows = [
        ["When", Calendar.weeklyHours(offer.days).join(" · ")],
        ["Areas", offer.areas.join(", ")],
        ["Languages", offer.languages.map((code) => ExchangeData.LANGUAGES[code]).join(", ")],
        ["Slots left", `${this.matches.slotsLeft(offer.id)} of ${offer.slotsPerWeek} this week`],
      ];
      if (offer.kind === "ride") {
        rows.push(["Vehicle", offer.accessibleVehicle ? "Wheelchair-accessible" : "Not wheelchair-accessible"]);
      }
      for (const [label, value] of rows) {
        const term = this.doc.createElement("dt");
        term.textContent = label;
        const detail = this.doc.createElement("dd");
        detail.textContent = value;
        facts.append(term, detail);
      }
      card.append(tag, heading, note, facts);
      return card;
    }));
  }

  renderFinderResults(result) {
    this.el("finder-summary").textContent = result.matches.length
      ? `${result.matches.length} volunteer offer${result.matches.length === 1 ? "" : "s"}${result.day ? ` for ${result.day.label}` : ""}.`
      : result.answer;
    this.el("finder-safety").textContent = result.safety || "";
    this.el("finder-safety").hidden = !result.safety;
    this.el("finder-also").textContent = result.alsoAsk ? `${result.alsoAsk} Ask the assistant below, or visit ${SiteConfig.partnerPage}` : "";
    this.el("finder-also").hidden = !result.alsoAsk;
    this.el("finder-results").replaceChildren(...result.matches.map((match) => {
      const item = this.doc.createElement("li");
      item.className = "result";
      const link = this.doc.createElement("a");
      link.href = match.link;
      link.textContent = `${match.volunteer}: ${match.help}`;
      const when = this.doc.createElement("p");
      if (match.availableOnDay === null) {
        when.textContent = match.weeklyTimes.join(" · ");
      } else {
        when.className = match.availableOnDay ? "open" : "closed";
        when.textContent = match.availableOnDay ? `Available ${match.timesOnDay}` : "Not available that day";
      }
      const detail = this.doc.createElement("p");
      detail.textContent = `Speaks ${match.languages.join(", ")} · ${match.areas.join(", ")}${match.wheelchairAccessibleVehicle ? " · wheelchair-accessible van" : ""} · ${match.slotsLeftThisWeek} slots left`;
      item.append(link, when, detail);
      return item;
    }));
  }

  renderMatches() {
    const receipts = this.matches.receipts();
    this.el("match-list").replaceChildren(...receipts.map((receipt) => {
      const item = this.doc.createElement("li");
      item.textContent = `${receipt.reference}: ${receipt.volunteer} (${receipt.help}), ${receipt.date} ${receipt.window}, for ${receipt.firstName} (${receipt.phone}). ${receipt.status}`;
      return item;
    }));
    this.el("match-empty").hidden = receipts.length > 0;
  }

  // ---- The page's own handlers --------------------------------------------------------

  onFinderSubmit(event) {
    event?.preventDefault?.();
    const query = this.el("finder-query").value.trim();
    if (!query) {
      this.el("finder-query").setCustomValidity("Describe the help you need, in your own words.");
      this.el("finder-query").reportValidity();
      return;
    }
    this.el("finder-query").setCustomValidity("");
    const input = { query: query };
    for (const [id, key] of [["finder-kind", "kind"], ["finder-day", "day"], ["finder-language", "language"], ["finder-area", "area"]]) {
      if (this.el(id).value) {
        input[key] = this.el(id).value;
      }
    }
    this.renderFinderResults(this.findVolunteerHelp(input));
  }

  onMatchSubmit(event) {
    event?.preventDefault?.();
    const args = {
      offerId: this.el("match-offer").value,
      day: this.el("match-day").value,
      firstName: this.el("match-first-name").value,
      phone: this.el("match-phone").value,
      note: this.el("match-note").value,
    };
    for (const id of ["match-offer", "match-day", "match-first-name", "match-phone", "match-note"]) {
      this.el(id).setCustomValidity("");
    }
    const receipt = this.requestMatch(args);
    if (!receipt.ok) {
      const fieldIds = { offerId: "match-offer", day: "match-day", firstName: "match-first-name", phone: "match-phone", note: "match-note" };
      this.el("match-error").textContent = receipt.reason;
      const field = this.el(fieldIds[receipt.field] || "match-offer");
      field.setCustomValidity(receipt.reason);
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", "match-error");
      field.focus();
      return;
    }
    this.el("match-first-name").value = "";
    this.el("match-phone").value = "";
    this.el("match-note").value = "";
    this.el("match-list").focus();
  }
}

/**
 * The page's one page object.
 */
export class App {
  static page = new ExchangePage(document);
}

App.page.mount();
