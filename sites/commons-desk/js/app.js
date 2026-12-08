// The Fernhill Commons Desk page. One page object, App.page, owns the page state. The
// page's own forms and the assistant's site actions call the same methods, so both
// follow one set of rules. Operations refuse bad input by returning {ok: false, reason,
// field} and change nothing; they never move focus (the page's handlers do that).
import { CallbackBook } from "./callback-book.js";
import { Calendar } from "./calendar.js";
import { Eligibility } from "./eligibility.js";
import { HelpFinder } from "./help-finder.js";
import { SiteConfig } from "./site-config.js";
import { TownData } from "./town-data.js";

/**
 * The page object and the page's own event handlers.
 */
class CommonsPage {
  /**
   * Private details the visitor may set. They go to the runtime as private context
   * (sly_data), never into model-visible state; the network's allow rule lets only
   * "neighborhood" reach a partner network.
   */
  static PRIVATE_FIELDS = ["neighborhood", "firstName", "phone"];
  static STORAGE_KEY = "fernhill-commons-private-details";

  /**
   * :param doc: The page document.
   */
  constructor(doc) {
    this.doc = doc;
    this.callbacks = new CallbackBook();
    this.privateDetails = { neighborhood: "", firstName: "", phone: "" };
    this.directory = null;
  }

  /**
   * :param id: An element id.
   * :return: The element.
   */
  el(id) {
    return this.doc.getElementById(id);
  }

  /**
   * Fill the page and connect its forms.
   */
  mount() {
    this.fillSelect("finder-category", [["", "Any kind of help"], ...Object.entries(TownData.CATEGORIES)]);
    this.fillSelect("finder-day", [["", "Today"], ["tomorrow", "Tomorrow"], ...["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((key) => [key, TownData.WEEKDAY_LABELS[key]])]);
    this.fillSelect("finder-language", [["", "Any language"], ...Object.entries(TownData.LANGUAGES)]);
    this.fillSelect("elig-service", TownData.SERVICES.map((service) => [service.id, service.name]));
    this.fillSelect("cb-service", TownData.SERVICES.filter((service) => service.callback).map((service) => [service.id, service.name]));
    this.fillSelect("cb-time", Object.entries(CallbackBook.TIMES));
    this.fillSelect("pc-neighborhood", [["", "Not set"], ...TownData.NEIGHBORHOODS.map((name) => [name, name])]);
    for (const id of ["elig-resident", "elig-renter", "elig-uninsured", "elig-child", "elig-disability", "elig-benefits"]) {
      this.fillSelect(id, [["", "Not sure / skip"], ["yes", "Yes"], ["no", "No"]]);
    }
    this.el("desk-emergency").textContent = TownData.DESK.emergency;
    this.el("today-label").textContent = Calendar.today().label;
    this.renderServiceList();
    this.renderCallbacks();
    this.loadPrivateDetails();
    this.el("finder-form").addEventListener("submit", this.onFinderSubmit.bind(this));
    this.el("elig-form").addEventListener("submit", this.onEligibilitySubmit.bind(this));
    this.el("cb-form").addEventListener("submit", this.onCallbackSubmit.bind(this));
    this.watchFieldErrors("cb-error", ["cb-service", "cb-first-name", "cb-phone", "cb-time", "cb-note"]);
    this.el("pc-form").addEventListener("submit", this.onPrivateDetailsSubmit.bind(this));
    this.el("pc-clear").addEventListener("click", this.onPrivateDetailsClear.bind(this));
    if (typeof window !== "undefined") {
      this.renderNetworkLinks();
      void this.renderDirectory();
    }
  }

  /**
   * Clear a form's refusal as soon as the visitor changes a field, so a corrected value
   * can be submitted (a custom validity message would otherwise block the next submit).
   *
   * :param errorId: The id of the form's error message.
   * :param fieldIds: The form's field ids.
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

  /**
   * Replace a select's options.
   *
   * :param id: The select's id.
   * :param pairs: [value, label] pairs.
   */
  fillSelect(id, pairs) {
    const select = this.el(id);
    select.replaceChildren(...pairs.map(([value, label]) => new Option(label, value)));
    select.value = pairs.length ? pairs[0][0] : "";
  }

  // ---- State and operations (the site actions wrap these) ----------------------------

  /**
   * The page's state as plain JSON, for the assistant's read action. Everything here can
   * reach a model (with a key, the visitor's AI provider), so it holds no private details:
   * not the visitor's saved neighborhood, name or phone, and, for the callback requests
   * made in this tab, only reference, service, time and status (no name, phone or note).
   *
   * :return: The state.
   */
  getState() {
    const today = Calendar.today();
    return {
      today: { iso: today.iso, label: today.label, time: today.time },
      desk: {
        name: TownData.DESK.name,
        address: TownData.DESK.address,
        phone: TownData.DESK.phone,
        hours: TownData.DESK.hours,
        emergency: TownData.DESK.emergency,
      },
      demoData: TownData.DESK.demoNotice,
      categories: Object.values(TownData.CATEGORIES),
      languages: Object.values(TownData.LANGUAGES),
      callbackServices: TownData.SERVICES.filter((service) => service.callback).map((service) => ({ id: service.id, name: service.name })),
      callbackRequestsThisTab: this.callbacks.receipts().map(({ reference, service, preferredTime, status }) => ({ reference, service, preferredTime, status })),
      partnerSites: [{
        name: SiteConfig.partnerName,
        page: SiteConfig.partnerPage,
        offers: "Volunteer neighbors: rides to appointments, grocery runs, phone and tech help at home, translation, help filling in forms.",
      }],
      cannotDo: "This desk cannot book appointments, apply for benefits for you, give legal or medical advice, send money, or confirm eligibility: only each service can.",
    };
  }

  /**
   * Find services. Changes nothing on the page.
   */
  findHelp(input) {
    return HelpFinder.find(input);
  }

  /**
   * Screen eligibility. Changes nothing on the page.
   */
  checkEligibility(serviceId, answers) {
    return Eligibility.check(serviceId, answers);
  }

  /**
   * Check a callback request without recording it, for the confirmation dialog.
   *
   * :return: {ok: true, details} with readable details, or {ok: false, reason, field}.
   */
  checkCallback(args) {
    const checked = this.callbacks.check(args);
    if (!checked.ok) {
      return checked;
    }
    return {
      ok: true,
      details: {
        "Service": checked.service.name,
        "Service phone": checked.service.phone,
        "Your first name": checked.firstName,
        "Your phone": checked.phone,
        "Best time": CallbackBook.TIMES[checked.preferredTime],
        "Note": checked.note || "(none)",
        "Stays on": "This page only. Demo: nobody will call.",
      },
    };
  }

  /**
   * Record a callback request and show it on the page.
   *
   * :return: The receipt, or {ok: false, reason, field}.
   */
  requestCallback(args) {
    const receipt = this.callbacks.place(args);
    if (receipt.ok) {
      this.el("cb-error").textContent = "";
      this.renderCallbacks();
    }
    return receipt;
  }

  /**
   * :return: The visitor's private details, for the runtime's private context (sly_data).
   */
  getPrivateDetails() {
    return { ...this.privateDetails };
  }

  // ---- Rendering --------------------------------------------------------------------

  /**
   * Render every service as a card in the directory.
   */
  renderServiceList() {
    const list = this.el("service-list");
    list.replaceChildren(...TownData.SERVICES.map((service) => this.serviceCard(service)));
  }

  /**
   * :param service: A service from TownData.
   * :return: An article element describing it.
   */
  serviceCard(service) {
    const card = this.doc.createElement("article");
    card.className = "service-card";
    card.id = `service-${service.id}`;
    const heading = this.doc.createElement("h3");
    heading.textContent = service.name;
    const tag = this.doc.createElement("p");
    tag.className = `tag tag-${service.category}`;
    tag.textContent = TownData.CATEGORIES[service.category];
    const summary = this.doc.createElement("p");
    summary.textContent = service.summary;
    const facts = this.doc.createElement("dl");
    const screen = Eligibility.check(service.id, {});
    const rows = [
      ["Hours", Calendar.weeklyHours(service.hours).join(" · ") + (service.hoursNote ? ` (${service.hoursNote})` : "")],
      ["Where", service.address],
      ["Phone", service.phone || "No phone"],
      ["Languages", service.languages.length ? service.languages.map((code) => TownData.LANGUAGES[code]).join(", ") : "—"],
      ["Access", service.stepFree ? "Step-free" : "Has steps"],
      ["Cost", service.cost],
      ["Who can use it", screen.openToEveryone ? "Everyone" : service.eligibility.rules.map((rule) => Eligibility.evaluate(rule, {}).text).join("; ")],
    ];
    if (service.eligibility.documents.length) {
      rows.push(["Bring", service.eligibility.documents.join("; ")]);
    }
    for (const [label, value] of rows) {
      const term = this.doc.createElement("dt");
      term.textContent = label;
      const detail = this.doc.createElement("dd");
      detail.textContent = value;
      facts.append(term, detail);
    }
    card.append(tag, heading, summary, facts);
    return card;
  }

  /**
   * Render finder results.
   *
   * :param result: The help finder's result.
   */
  renderFinderResults(result) {
    this.el("finder-summary").textContent = result.matches.length
      ? `${result.matches.length} service${result.matches.length === 1 ? "" : "s"} for ${result.day.label}${result.day.isToday ? " (today)" : ""}.`
      : result.answer;
    this.el("finder-safety").textContent = result.safety || "";
    this.el("finder-safety").hidden = !result.safety;
    this.el("finder-also").textContent = result.alsoAsk ? `${result.alsoAsk} Ask the assistant below, or visit ${SiteConfig.partnerPage}` : "";
    this.el("finder-also").hidden = !result.alsoAsk;
    const items = result.matches.map((match) => {
      const item = this.doc.createElement("li");
      item.className = "result";
      const link = this.doc.createElement("a");
      link.href = match.link;
      link.textContent = match.name;
      const when = this.doc.createElement("p");
      when.className = match.openOnDay ? "open" : "closed";
      when.textContent = match.openOnDay
        ? `Open ${match.hoursOnDay}${match.openNow === true ? " · open now" : ""}`
        : `Closed that day · next: ${match.nextOpen || "no hours listed"}`;
      const where = this.doc.createElement("p");
      where.textContent = `${match.address}${match.phone ? ` · ${match.phone}` : ""} · ${match.languages.join(", ") || "any language"}${match.stepFree ? " · step-free" : ""}`;
      const who = this.doc.createElement("p");
      who.className = "muted";
      who.textContent = [match.whoCanUse === "Open to everyone" ? "Open to everyone" : "Has eligibility rules", match.ageNote].filter(Boolean).join(" · ");
      item.append(link, when, where, who);
      return item;
    });
    this.el("finder-results").replaceChildren(...items);
  }

  /**
   * Render the callback requests made in this tab.
   */
  renderCallbacks() {
    const receipts = this.callbacks.receipts();
    const items = receipts.map((receipt) => {
      const item = this.doc.createElement("li");
      item.textContent = `${receipt.reference}: ${receipt.service}, ${receipt.preferredTime}, for ${receipt.firstName} (${receipt.phone}). ${receipt.status}`;
      return item;
    });
    this.el("cb-list").replaceChildren(...items);
    this.el("cb-empty").hidden = receipts.length > 0;
  }

  /**
   * Show this site's network address and public files.
   */
  renderNetworkLinks() {
    const base = new URL("./", this.doc.baseURI).href;
    this.el("network-url").textContent = `${base}fernhill_commons_desk`;
  }

  /**
   * Load the published discovery index and list it.
   */
  async renderDirectory() {
    const list = this.el("directory-list");
    try {
      const response = await fetch(new URL("./directory.json", this.doc.baseURI));
      if (!response.ok) {
        throw new Error(`directory.json answered ${response.status}`);
      }
      this.directory = await response.json();
    } catch (error) {
      this.el("directory-status").textContent = `Could not load the directory: ${error.message}`;
      return;
    }
    this.el("directory-status").textContent = `${this.directory.sites.length} agent sites listed. Updated ${this.directory.updated}.`;
    list.replaceChildren(...this.directory.sites.map((site) => {
      const item = this.doc.createElement("li");
      const link = this.doc.createElement("a");
      link.href = site.page;
      link.textContent = site.name;
      const offers = this.doc.createElement("p");
      offers.textContent = site.offers;
      const how = this.doc.createElement("p");
      how.className = "muted";
      how.textContent = site.callable_from_here
        ? `Our assistant can ask this network, after you agree: ${site.network_url}`
        : `Listed for you to visit. Our assistant does not call it. Network: ${site.network_url}`;
      item.append(link, offers, how);
      return item;
    }));
  }

  // ---- The page's own handlers --------------------------------------------------------

  /**
   * :param event: The submit event.
   */
  onFinderSubmit(event) {
    event?.preventDefault?.();
    const query = this.el("finder-query").value.trim();
    if (!query) {
      this.el("finder-query").setCustomValidity("Describe what you need, in your own words.");
      this.el("finder-query").reportValidity();
      return;
    }
    this.el("finder-query").setCustomValidity("");
    const input = { query: query };
    for (const [id, key] of [["finder-category", "category"], ["finder-day", "day"], ["finder-language", "language"]]) {
      if (this.el(id).value) {
        input[key] = this.el(id).value;
      }
    }
    if (this.privateDetails.neighborhood) {
      input.neighborhood = this.privateDetails.neighborhood;
    }
    this.renderFinderResults(this.findHelp(input));
  }

  /**
   * :param event: The submit event.
   */
  onEligibilitySubmit(event) {
    event?.preventDefault?.();
    const answers = {};
    for (const [id, key] of [["elig-age", "age"], ["elig-household", "householdSize"], ["elig-income", "monthlyIncome"]]) {
      const raw = this.el(id).value.trim();
      if (raw !== "") {
        answers[key] = Number(raw);
      }
    }
    for (const [id, key] of [["elig-resident", "fernhillResident"], ["elig-renter", "renter"], ["elig-uninsured", "uninsured"], ["elig-child", "hasChildUnder3"], ["elig-disability", "hasDisability"], ["elig-benefits", "receivesBenefits"]]) {
      if (this.el(id).value) {
        answers[key] = this.el(id).value === "yes";
      }
    }
    const result = this.checkEligibility(this.el("elig-service").value, answers);
    const output = this.el("elig-result");
    if (!result.ok) {
      output.textContent = result.reason;
      return;
    }
    const parts = [`${result.statusLabel}: ${result.serviceName}.`];
    if (result.openToEveryone) {
      parts.push("Open to everyone.");
    }
    if (result.rulesMet.length) {
      parts.push(`Meets: ${result.rulesMet.join("; ")}.`);
    }
    if (result.rulesNotMet.length) {
      parts.push(`Does not meet: ${result.rulesNotMet.join("; ")}.`);
    }
    if (result.questionsToAsk.length) {
      parts.push(`Still needed: ${result.questionsToAsk.join(" ")}`);
    }
    if (result.documentsToBring.length) {
      parts.push(`Bring: ${result.documentsToBring.join("; ")}.`);
    }
    parts.push(result.note);
    output.textContent = parts.join(" ");
  }

  /**
   * :param event: The submit event.
   */
  onCallbackSubmit(event) {
    event?.preventDefault?.();
    const args = {
      serviceId: this.el("cb-service").value,
      firstName: this.el("cb-first-name").value,
      phone: this.el("cb-phone").value,
      preferredTime: this.el("cb-time").value,
      note: this.el("cb-note").value,
    };
    for (const id of ["cb-service", "cb-first-name", "cb-phone", "cb-time", "cb-note"]) {
      this.el(id).setCustomValidity("");
    }
    const receipt = this.requestCallback(args);
    if (!receipt.ok) {
      const fieldIds = { serviceId: "cb-service", firstName: "cb-first-name", phone: "cb-phone", preferredTime: "cb-time", note: "cb-note" };
      this.el("cb-error").textContent = receipt.reason;
      const field = this.el(fieldIds[receipt.field] || "cb-service");
      field.setCustomValidity(receipt.reason);
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", "cb-error");
      field.focus();
      return;
    }
    this.el("cb-first-name").value = "";
    this.el("cb-phone").value = "";
    this.el("cb-note").value = "";
    this.el("cb-list").focus();
  }

  /**
   * Save the visitor's private details in this tab.
   */
  onPrivateDetailsSubmit(event) {
    event?.preventDefault?.();
    this.privateDetails = {
      neighborhood: this.el("pc-neighborhood").value,
      firstName: this.el("pc-first-name").value.trim().slice(0, 40),
      phone: this.el("pc-phone").value.trim().slice(0, 25),
    };
    this.savePrivateDetails();
    this.el("pc-status").textContent = "Saved in this browser tab only.";
    if (this.privateDetails.firstName && !this.el("cb-first-name").value) {
      this.el("cb-first-name").value = this.privateDetails.firstName;
    }
    if (this.privateDetails.phone && !this.el("cb-phone").value) {
      this.el("cb-phone").value = this.privateDetails.phone;
    }
  }

  /**
   * Forget the visitor's private details.
   */
  onPrivateDetailsClear() {
    this.privateDetails = { neighborhood: "", firstName: "", phone: "" };
    this.el("pc-neighborhood").value = "";
    this.el("pc-first-name").value = "";
    this.el("pc-phone").value = "";
    this.savePrivateDetails();
    this.el("pc-status").textContent = "Cleared.";
  }

  /**
   * Keep private details for this tab only (sessionStorage), where available.
   */
  savePrivateDetails() {
    try {
      globalThis.sessionStorage?.setItem(CommonsPage.STORAGE_KEY, JSON.stringify(this.privateDetails));
    } catch {
      // Storage may be unavailable (private mode, tests); the details stay in memory.
    }
  }

  /**
   * Restore private details saved earlier in this tab.
   */
  loadPrivateDetails() {
    let saved = null;
    try {
      saved = JSON.parse(globalThis.sessionStorage?.getItem(CommonsPage.STORAGE_KEY) || "null");
    } catch {
      saved = null;
    }
    if (saved && typeof saved === "object") {
      for (const key of CommonsPage.PRIVATE_FIELDS) {
        this.privateDetails[key] = typeof saved[key] === "string" ? saved[key] : "";
      }
    }
    this.el("pc-neighborhood").value = this.privateDetails.neighborhood;
    this.el("pc-first-name").value = this.privateDetails.firstName;
    this.el("pc-phone").value = this.privateDetails.phone;
  }
}

/**
 * The page's one page object.
 */
export class App {
  static page = new CommonsPage(document);
}

App.page.mount();
