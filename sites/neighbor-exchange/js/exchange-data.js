// Fernhill Neighbor Exchange: the volunteer board.
//
// DEMO DATA. Fernhill is a fictional town. Every volunteer, schedule and rule below is
// invented. Volunteers are shown by first name and initial only, as on the public board.
//
// Plain data with no DOM access: the page, its site actions and its action bridge all
// read the same facts.

/**
 * The volunteer offers and the exchange's own facts.
 */
export class ExchangeData {
  static EXCHANGE = {
    name: "Fernhill Neighbor Exchange",
    phone: "555-0300",
    hours: "Coordinators answer Mon–Fri 09:00–17:00",
    howItWorks: "Neighbors post what they can offer. You request a match on this site's page; a coordinator confirms it with you and the volunteer. Everything is free.",
    safety: "Volunteers are background-checked by the exchange (demo). Never pay a volunteer or give them your bank card. Volunteers do not give medical or legal advice, handle money or lend it.",
    demoNotice: "Demo data: Fernhill is a fictional town. Volunteers, schedules and rules are invented.",
    cannotDo: "The exchange cannot lend or handle money, give medical or legal advice, provide emergency transport, or guarantee a volunteer before a coordinator confirms.",
  };

  /** Kind id → readable label. */
  static KINDS = {
    ride: "Rides to appointments",
    groceries: "Grocery runs",
    tech_help: "Phone & tech help",
    translation: "Translation & interpreting",
    forms_help: "Help with letters & forms",
    companionship: "Friendly visits",
  };

  static LANGUAGES = {
    en: "English",
    es: "Spanish",
    vi: "Vietnamese",
    ar: "Arabic",
    zh: "Chinese",
  };

  static AREAS = ["Northside", "Old Mill", "Harborview", "Eastside", "Hilltop"];

  /**
   * The offers. days maps a weekday key to [start, end] windows. slotsPerWeek is how
   * many requests a volunteer takes each week.
   */
  static OFFERS = [
    {
      id: "ride-rosa", volunteer: "Rosa M.", kind: "ride",
      days: { tue: [["08:00", "13:00"]], thu: [["08:00", "13:00"]] },
      areas: ["Northside", "Old Mill", "Harborview", "Eastside", "Hilltop"],
      languages: ["en", "es"], accessibleVehicle: true, slotsPerWeek: 3,
      note: "Wheelchair-accessible van with a ramp. Can wait during an appointment.",
    },
    {
      id: "ride-minh", volunteer: "Minh T.", kind: "ride",
      days: { mon: [["09:00", "15:00"]], wed: [["09:00", "15:00"]], fri: [["09:00", "15:00"]] },
      areas: ["Eastside", "Old Mill", "Harborview"],
      languages: ["en", "vi"], accessibleVehicle: false, slotsPerWeek: 3,
      note: "Sedan. Can wait up to two hours during an appointment.",
    },
    {
      id: "ride-ahmed", volunteer: "Ahmed K.", kind: "ride",
      days: { mon: [["15:00", "18:00"]], sat: [["09:00", "14:00"]] },
      areas: ["Northside", "Hilltop"],
      languages: ["en", "ar"], accessibleVehicle: false, slotsPerWeek: 2,
      note: "Hatchback. Room for a folding walker.",
    },
    {
      id: "groceries-june", volunteer: "June P.", kind: "groceries",
      days: { tue: [["10:00", "13:00"]], sat: [["10:00", "13:00"]] },
      areas: ["Hilltop", "Northside"],
      languages: ["en"], accessibleVehicle: false, slotsPerWeek: 4,
      note: "Picks up a food bank parcel or a shop order you have paid for, and brings it to your door.",
    },
    {
      id: "groceries-tuan", volunteer: "Tuan N.", kind: "groceries",
      days: { thu: [["10:00", "14:00"]] },
      areas: ["Old Mill", "Eastside"],
      languages: ["en", "vi"], accessibleVehicle: false, slotsPerWeek: 3,
      note: "Can collect from the Fernhill Community Food Bank on Thursdays.",
    },
    {
      id: "tech-priya", volunteer: "Priya S.", kind: "tech_help",
      days: { mon: [["17:00", "19:00"]], wed: [["17:00", "19:00"]] },
      areas: ["Northside", "Old Mill", "Harborview", "Eastside", "Hilltop"],
      languages: ["en"], accessibleVehicle: false, slotsPerWeek: 4,
      note: "Phones, tablets, email, video calls with family and online forms, at your home or by phone.",
    },
    {
      id: "tech-li", volunteer: "Li W.", kind: "tech_help",
      days: { sat: [["10:00", "12:00"]] },
      areas: ["Hilltop", "Old Mill"],
      languages: ["en", "zh"], accessibleVehicle: false, slotsPerWeek: 2,
      note: "Setting up a new phone, messaging apps and online banking safety.",
    },
    {
      id: "translate-carmen", volunteer: "Carmen D.", kind: "translation",
      days: { mon: [["09:00", "12:00"]], tue: [["09:00", "12:00"]], wed: [["09:00", "12:00"]], thu: [["09:00", "12:00"]], fri: [["09:00", "12:00"]] },
      areas: ["Northside", "Old Mill", "Harborview", "Eastside", "Hilltop"],
      languages: ["en", "es"], accessibleVehicle: false, slotsPerWeek: 5,
      note: "Joins appointments in person or by phone.",
    },
    {
      id: "translate-hoa", volunteer: "Hoa L.", kind: "translation",
      days: { mon: [["13:00", "17:00"]], wed: [["13:00", "17:00"]] },
      areas: ["Eastside", "Old Mill"],
      languages: ["en", "vi"], accessibleVehicle: false, slotsPerWeek: 3,
      note: "Comfortable at clinics and the benefits office.",
    },
    {
      id: "translate-samira", volunteer: "Samira B.", kind: "translation",
      days: { tue: [["10:00", "14:00"]], thu: [["10:00", "14:00"]] },
      areas: ["Northside", "Old Mill", "Harborview", "Eastside", "Hilltop"],
      languages: ["en", "ar"], accessibleVehicle: false, slotsPerWeek: 3,
      note: "In person or by phone.",
    },
    {
      id: "forms-george", volunteer: "George A.", kind: "forms_help",
      days: { wed: [["10:00", "13:00"]], fri: [["10:00", "13:00"]] },
      areas: ["Old Mill", "Hilltop"],
      languages: ["en"], accessibleVehicle: false, slotsPerWeek: 4,
      note: "Help reading letters and filling in forms. No legal advice.",
    },
    {
      id: "companion-ruth", volunteer: "Ruth O.", kind: "companionship",
      days: { sun: [["14:00", "17:00"]] },
      areas: ["Hilltop"],
      languages: ["en"], accessibleVehicle: false, slotsPerWeek: 2,
      note: "Friendly visits and phone chats.",
    },
  ];

  /**
   * :param id: An offer id.
   * :return: The offer, or null.
   */
  static offer(id) {
    return ExchangeData.OFFERS.find((offer) => offer.id === id) || null;
  }

  /**
   * :return: Every offer id, in board order.
   */
  static offerIds() {
    return ExchangeData.OFFERS.map((offer) => offer.id);
  }
}
