// Callback requests: a resident asks a service to phone them back.
//
// DEMO: requests are kept in this browser tab only. Nothing is sent and nobody will call.
// The page says so next to the form and in the receipt.
import { Clock } from "./calendar.js";
import { TownData } from "./town-data.js";

/**
 * Checks and records callback requests.
 *
 * check() changes nothing, and place() calls it first, so the confirmation dialog and
 * the operation give the same reason when they refuse.
 */
export class CallbackBook {
  static TIMES = {
    morning: "Morning (9:00–12:00)",
    afternoon: "Afternoon (12:00–17:00)",
    evening: "Evening (17:00–20:00)",
  };

  static NAME_MAX = 40;
  static NOTE_MAX = 200;

  constructor() {
    this.requests = [];
  }

  /**
   * Check a request without recording it.
   *
   * :param args: {serviceId, firstName, phone, preferredTime, note?}
   * :return: {ok: true, service, firstName, phone, preferredTime, note} with cleaned
   *   values, or {ok: false, reason, field}.
   */
  check(args) {
    const service = TownData.service(args.serviceId);
    if (!service) {
      return { ok: false, reason: "Choose a service from the list.", field: "serviceId" };
    }
    if (!service.callback) {
      return { ok: false, reason: `${service.name} does not take callback requests. Visit or phone them instead.`, field: "serviceId" };
    }
    const firstName = String(args.firstName ?? "").trim();
    if (!firstName) {
      return { ok: false, reason: "Enter your first name.", field: "firstName" };
    }
    if (firstName.length > CallbackBook.NAME_MAX) {
      return { ok: false, reason: `Keep your first name to ${CallbackBook.NAME_MAX} characters.`, field: "firstName" };
    }
    const phone = String(args.phone ?? "").trim();
    if (!/^[0-9+()\-.\s]+$/.test(phone)) {
      return { ok: false, reason: "A phone number can only have digits, spaces and + - ( ) .", field: "phone" };
    }
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      return { ok: false, reason: "A phone number needs 7 to 15 digits.", field: "phone" };
    }
    if (!Object.hasOwn(CallbackBook.TIMES, args.preferredTime)) {
      return { ok: false, reason: "Choose morning, afternoon or evening.", field: "preferredTime" };
    }
    const note = String(args.note ?? "").trim();
    if (note.length > CallbackBook.NOTE_MAX) {
      return { ok: false, reason: `Keep the note to ${CallbackBook.NOTE_MAX} characters.`, field: "note" };
    }
    return {
      ok: true,
      service: service,
      firstName: firstName,
      phone: phone,
      preferredTime: args.preferredTime,
      note: note,
    };
  }

  /**
   * Record a request after check() passes.
   *
   * :param args: As for check().
   * :return: The receipt, or check()'s refusal. The receipt masks the phone number.
   */
  place(args) {
    const checked = this.check(args);
    if (!checked.ok) {
      return checked;
    }
    const request = {
      reference: CallbackBook.newReference(this.requests),
      serviceId: checked.service.id,
      serviceName: checked.service.name,
      firstName: checked.firstName,
      phone: checked.phone,
      preferredTime: checked.preferredTime,
      note: checked.note,
      createdAt: Clock.now().toISOString(),
    };
    this.requests.push(request);
    return { ok: true, ...CallbackBook.receipt(request) };
  }

  /**
   * The receipt for a request: what was recorded, with the phone masked.
   */
  static receipt(request) {
    return {
      reference: request.reference,
      service: request.serviceName,
      firstName: request.firstName,
      phone: CallbackBook.mask(request.phone),
      preferredTime: CallbackBook.TIMES[request.preferredTime],
      note: request.note,
      status: "Recorded in this browser tab (demo: no call will be made).",
    };
  }

  /**
   * :return: Receipts of every request made in this tab, newest first.
   */
  receipts() {
    return this.requests.map(CallbackBook.receipt).reverse();
  }

  /**
   * Show only the last two digits of a phone number.
   */
  static mask(phone) {
    const digits = phone.replace(/\D/g, "");
    return `•••• ${digits.slice(-2)}`;
  }

  /**
   * A new reference such as FC-7KQ2 that no request in the list has yet.
   */
  static newReference(existing) {
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    for (;;) {
      const bytes = new Uint8Array(4);
      globalThis.crypto.getRandomValues(bytes);
      const code = `FC-${[...bytes].map((byte) => alphabet[byte % alphabet.length]).join("")}`;
      if (!existing.some((request) => request.reference === code)) {
        return code;
      }
    }
  }
}
