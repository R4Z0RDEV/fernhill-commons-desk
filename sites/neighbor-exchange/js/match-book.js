// Match requests: a resident asks for a volunteer's help on a day.
//
// DEMO: requests are kept in this browser tab only. No coordinator or volunteer is told.
import { Calendar, Clock } from "./calendar.js";
import { ExchangeData } from "./exchange-data.js";

/**
 * Checks and records match requests. check() changes nothing, and place() calls it
 * first, so the confirmation dialog and the operation refuse with the same reason.
 */
export class MatchBook {
  static NAME_MAX = 40;
  static NOTE_MAX = 200;

  constructor() {
    this.requests = [];
  }

  /**
   * :param offerId: An offer id.
   * :return: How many of the offer's weekly slots are still free in this tab.
   */
  slotsLeft(offerId) {
    const offer = ExchangeData.offer(offerId);
    if (!offer) {
      return 0;
    }
    return Math.max(0, offer.slotsPerWeek - this.requests.filter((request) => request.offerId === offerId).length);
  }

  /**
   * :return: Offer id → slots used in this tab.
   */
  slotsUsed() {
    const used = {};
    for (const request of this.requests) {
      used[request.offerId] = (used[request.offerId] || 0) + 1;
    }
    return used;
  }

  /**
   * Check a request without recording it.
   *
   * :param args: {offerId, day, firstName, phone, note?}
   * :return: {ok: true, offer, date, firstName, phone, note} or {ok: false, reason, field}.
   */
  check(args) {
    const offer = ExchangeData.offer(args.offerId);
    if (!offer) {
      return { ok: false, reason: "Choose a volunteer offer from the board.", field: "offerId" };
    }
    const date = Calendar.resolve(args.day);
    if (!date) {
      return { ok: false, reason: "Choose a day: today, tomorrow or a weekday.", field: "day" };
    }
    if (!offer.days[date.weekday]) {
      const days = Calendar.weeklyHours(offer.days).join("; ");
      return { ok: false, reason: `${offer.volunteer} is not available on ${date.label}. Available: ${days}.`, field: "day" };
    }
    if (this.slotsLeft(offer.id) === 0) {
      return { ok: false, reason: `${offer.volunteer} has no free slots left this week.`, field: "offerId" };
    }
    const firstName = String(args.firstName ?? "").trim();
    if (!firstName) {
      return { ok: false, reason: "Enter your first name.", field: "firstName" };
    }
    if (firstName.length > MatchBook.NAME_MAX) {
      return { ok: false, reason: `Keep your first name to ${MatchBook.NAME_MAX} characters.`, field: "firstName" };
    }
    const phone = String(args.phone ?? "").trim();
    if (!/^[0-9+()\-.\s]+$/.test(phone)) {
      return { ok: false, reason: "A phone number can only have digits, spaces and + - ( ) .", field: "phone" };
    }
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      return { ok: false, reason: "A phone number needs 7 to 15 digits.", field: "phone" };
    }
    const note = String(args.note ?? "").trim();
    if (note.length > MatchBook.NOTE_MAX) {
      return { ok: false, reason: `Keep the note to ${MatchBook.NOTE_MAX} characters.`, field: "note" };
    }
    return { ok: true, offer: offer, date: date, firstName: firstName, phone: phone, note: note };
  }

  /**
   * Record a request after check() passes.
   *
   * :return: The receipt, or check()'s refusal.
   */
  place(args) {
    const checked = this.check(args);
    if (!checked.ok) {
      return checked;
    }
    const request = {
      reference: MatchBook.newReference(this.requests),
      offerId: checked.offer.id,
      volunteer: checked.offer.volunteer,
      kind: ExchangeData.KINDS[checked.offer.kind],
      date: checked.date.label,
      window: Calendar.hoursText(checked.offer.days[checked.date.weekday]),
      firstName: checked.firstName,
      phone: checked.phone,
      note: checked.note,
      createdAt: Clock.now().toISOString(),
    };
    this.requests.push(request);
    return { ok: true, ...MatchBook.receipt(request) };
  }

  /**
   * A receipt with the phone masked.
   */
  static receipt(request) {
    return {
      reference: request.reference,
      volunteer: request.volunteer,
      help: request.kind,
      date: request.date,
      window: request.window,
      firstName: request.firstName,
      phone: `•••• ${request.phone.replace(/\D/g, "").slice(-2)}`,
      note: request.note,
      status: "Recorded in this browser tab (demo: no coordinator is told).",
    };
  }

  /**
   * :return: Receipts of every request in this tab, newest first.
   */
  receipts() {
    return this.requests.map(MatchBook.receipt).reverse();
  }

  /**
   * A new reference such as NX-4HTP that no request in the list has yet.
   */
  static newReference(existing) {
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    for (;;) {
      const bytes = new Uint8Array(4);
      globalThis.crypto.getRandomValues(bytes);
      const code = `NX-${[...bytes].map((byte) => alphabet[byte % alphabet.length]).join("")}`;
      if (!existing.some((request) => request.reference === code)) {
        return code;
      }
    }
  }
}
