// Fernhill Commons Desk: the town's service catalog.
//
// DEMO DATA. Fernhill is a fictional town. Every service, address, phone number and
// rule below is invented for this demonstration. The page says so too.
//
// This module is plain data with no DOM access, so the page, the agent's site actions
// and the action bridge that other agent sites load all read the same facts.

/**
 * The service catalog and the desk's own facts.
 */
export class TownData {
  static TOWN = "Fernhill";

  static DESK = {
    name: "Fernhill Commons Desk",
    address: "Town Hall, 1 Commons Square, Fernhill (ground floor, step-free)",
    phone: "555-0100",
    hours: "Mon–Fri 08:30–17:00",
    emergency: "If someone is in danger or needs urgent medical help, call your local emergency number (911 in the US) now. For a mental health crisis in the US, call or text 988.",
    demoNotice: "Demo data: Fernhill is a fictional town. Services, addresses, phone numbers and rules are invented.",
  };

  /** Category id → readable label. */
  static CATEGORIES = {
    food: "Food",
    shelter: "Shelter & warming/cooling",
    health: "Health & mental health",
    legal: "Legal help",
    benefits: "Benefits & taxes",
    digital: "Digital & phone help",
    transport: "Transport",
    family: "Families & youth",
  };

  /** Language code → readable label. */
  static LANGUAGES = {
    en: "English",
    es: "Spanish",
    vi: "Vietnamese",
    ar: "Arabic",
    zh: "Chinese",
  };

  static NEIGHBORHOODS = ["Northside", "Old Mill", "Harborview", "Eastside", "Hilltop"];

  /** Weekday keys in Date.getDay() order. */
  static WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

  static WEEKDAY_LABELS = {
    sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday",
    thu: "Thursday", fri: "Friday", sat: "Saturday",
  };

  /**
   * Monthly gross income limits at 200% of Fernhill's (fictional) 2026 guideline, by
   * household size. Each extra person adds EXTRA_PERSON.
   */
  static INCOME_LIMIT_200 = { 1: 2610, 2: 3525, 3: 4440, 4: 5355, 5: 6270, 6: 7185 };
  static INCOME_LIMIT_EXTRA_PERSON = 915;

  /**
   * The services. hours maps a weekday key to [open, close] windows in 24-hour time.
   * eligibility.rules use the rule types in eligibility.js. callback is true when the
   * service accepts a callback request through the desk.
   */
  static SERVICES = [
    {
      id: "fernhill-food-bank",
      name: "Fernhill Community Food Bank",
      category: "food",
      summary: "Free groceries once a week: fresh produce, dairy, bread and pantry staples.",
      address: "214 Mill Street",
      neighborhood: "Old Mill",
      phone: "555-0111",
      hours: { tue: [["10:00", "14:00"]], thu: [["10:00", "14:00"]], sat: [["09:00", "12:00"]] },
      languages: ["en", "es", "vi"],
      stepFree: true,
      walkIn: true,
      callback: true,
      cost: "Free",
      eligibility: {
        rules: [{ type: "resident" }, { type: "income", percent: 200 }],
        documents: ["Any mail with a Fernhill address (no ID needed)"],
      },
      keywords: ["groceries", "pantry", "food bank", "produce"],
    },
    {
      id: "st-brigid-community-meal",
      name: "Community Meal at St. Brigid's Hall",
      category: "food",
      summary: "A free hot dinner every evening. Everyone is welcome, no questions asked.",
      address: "40 Chapel Lane",
      neighborhood: "Harborview",
      phone: "555-0112",
      hours: {
        sun: [["17:00", "18:30"]], mon: [["17:00", "18:30"]], tue: [["17:00", "18:30"]],
        wed: [["17:00", "18:30"]], thu: [["17:00", "18:30"]], fri: [["17:00", "18:30"]],
        sat: [["17:00", "18:30"]],
      },
      languages: ["en", "es"],
      stepFree: true,
      walkIn: true,
      callback: false,
      cost: "Free",
      eligibility: { rules: [], documents: [] },
      keywords: ["meal", "dinner", "hot food", "eat tonight"],
    },
    {
      id: "northside-community-fridge",
      name: "Northside Community Fridge",
      category: "food",
      summary: "A public fridge and shelf stocked by neighbors and local shops. Take what you need.",
      address: "Corner of Birch Road and 3rd Avenue",
      neighborhood: "Northside",
      phone: null,
      hours: {
        sun: [["00:00", "24:00"]], mon: [["00:00", "24:00"]], tue: [["00:00", "24:00"]],
        wed: [["00:00", "24:00"]], thu: [["00:00", "24:00"]], fri: [["00:00", "24:00"]],
        sat: [["00:00", "24:00"]],
      },
      languages: [],
      stepFree: true,
      walkIn: true,
      callback: false,
      cost: "Free",
      eligibility: { rules: [], documents: [] },
      keywords: ["fridge", "snack", "24 hours", "any time"],
    },
    {
      id: "harbor-house-shelter",
      name: "Harbor House Overnight Shelter",
      category: "shelter",
      summary: "Overnight beds for adults, with a hot shower and breakfast. Check-in is in the evening.",
      address: "9 Quay Street",
      neighborhood: "Harborview",
      phone: "555-0121",
      hours: {
        sun: [["19:00", "22:00"]], mon: [["19:00", "22:00"]], tue: [["19:00", "22:00"]],
        wed: [["19:00", "22:00"]], thu: [["19:00", "22:00"]], fri: [["19:00", "22:00"]],
        sat: [["19:00", "22:00"]],
      },
      hoursNote: "Hours are check-in times. Beds are first come, first served.",
      languages: ["en", "es"],
      stepFree: true,
      walkIn: true,
      callback: true,
      cost: "Free",
      eligibility: { rules: [{ type: "minAge", value: 18 }], documents: [] },
      keywords: ["bed", "sleep", "homeless", "overnight", "nowhere to stay"],
    },
    {
      id: "library-warming-cooling-center",
      name: "Library Warming & Cooling Center",
      category: "shelter",
      summary: "A warm (or cool) place to sit, charge a phone and get water during the day.",
      address: "Fernhill Public Library, 77 Elm Street",
      neighborhood: "Hilltop",
      phone: "555-0122",
      hours: {
        mon: [["09:00", "20:00"]], tue: [["09:00", "20:00"]], wed: [["09:00", "20:00"]],
        thu: [["09:00", "20:00"]], fri: [["09:00", "20:00"]], sat: [["09:00", "17:00"]],
      },
      languages: ["en", "es", "vi", "zh"],
      stepFree: true,
      walkIn: true,
      callback: false,
      cost: "Free",
      eligibility: { rules: [], documents: [] },
      keywords: ["cold", "heat", "warm", "cool", "charge phone", "heatwave"],
    },
    {
      id: "eastside-free-clinic",
      name: "Eastside Free Clinic",
      category: "health",
      summary: "Walk-in primary care, prescriptions refills and health checks for people without full insurance.",
      address: "301 Kestrel Avenue",
      neighborhood: "Eastside",
      phone: "555-0131",
      hours: { mon: [["13:00", "19:00"]], wed: [["13:00", "19:00"]], sat: [["09:00", "13:00"]] },
      languages: ["en", "es", "ar"],
      stepFree: true,
      walkIn: true,
      callback: true,
      cost: "Free",
      eligibility: {
        rules: [{ type: "flag", flag: "uninsured", label: "no health insurance, or insurance that does not cover this care" }],
        documents: ["Photo ID if you have one (not required)", "A list of your current medicines"],
      },
      keywords: ["doctor", "clinic", "sick", "medical", "prescription", "nurse", "medicine", "checkup", "blood pressure"],
    },
    {
      id: "fernhill-peer-warmline",
      name: "Fernhill Peer Warmline",
      category: "health",
      summary: "Talk with a trained peer when you feel low, stressed or lonely. Not a crisis line.",
      address: "By phone only",
      neighborhood: null,
      phone: "555-0142",
      hours: {
        sun: [["16:00", "23:00"]], mon: [["16:00", "23:00"]], tue: [["16:00", "23:00"]],
        wed: [["16:00", "23:00"]], thu: [["16:00", "23:00"]], fri: [["16:00", "23:00"]],
        sat: [["16:00", "23:00"]],
      },
      hoursNote: "Not for emergencies. In a crisis in the US, call or text 988.",
      languages: ["en", "es"],
      stepFree: true,
      walkIn: false,
      callback: false,
      cost: "Free",
      eligibility: { rules: [], documents: [] },
      keywords: ["lonely", "stress", "anxious", "depressed", "talk to someone", "mental health", "sad"],
    },
    {
      id: "tenant-legal-clinic",
      name: "Tenant Legal Aid Clinic",
      category: "legal",
      summary: "Free advice from volunteer lawyers on eviction notices, repairs, deposits and leases.",
      address: "Town Hall, Room 12, 1 Commons Square",
      neighborhood: "Old Mill",
      phone: "555-0151",
      hours: { thu: [["17:30", "20:00"]] },
      languages: ["en", "es"],
      stepFree: true,
      walkIn: true,
      callback: true,
      cost: "Free",
      eligibility: {
        rules: [{ type: "resident" }, { type: "flag", flag: "renter", label: "you rent your home" }, { type: "income", percent: 200 }],
        documents: ["Your lease, if you have one", "Any notice or letter from your landlord or the court"],
      },
      keywords: ["eviction", "landlord", "lease", "rent", "tenant", "lawyer", "legal", "deposit", "repairs"],
    },
    {
      id: "benefits-enrollment-help",
      name: "Benefits Enrollment Help",
      category: "benefits",
      summary: "One-to-one help applying for food assistance, energy bill assistance and other public benefits.",
      address: "Town Hall, Room 3, 1 Commons Square",
      neighborhood: "Old Mill",
      phone: "555-0161",
      hours: {
        mon: [["09:00", "16:00"]], tue: [["09:00", "16:00"]], wed: [["09:00", "16:00"]],
        thu: [["09:00", "16:00"]], fri: [["09:00", "16:00"]],
      },
      languages: ["en", "es", "vi", "zh"],
      stepFree: true,
      walkIn: true,
      callback: true,
      cost: "Free",
      eligibility: {
        rules: [{ type: "resident" }],
        documents: ["Photo ID", "Proof of income for the last 30 days", "Proof of address"],
      },
      keywords: ["benefits", "food stamps", "snap", "energy bill", "heating bill", "assistance", "apply", "welfare"],
    },
    {
      id: "senior-tax-help",
      name: "Free Tax Help for Seniors",
      category: "benefits",
      summary: "Volunteers prepare and file simple tax returns and property tax relief forms for older residents.",
      address: "Hilltop Senior Center, 12 Orchard Way",
      neighborhood: "Hilltop",
      phone: "555-0162",
      hours: { wed: [["10:00", "15:00"]] },
      languages: ["en", "zh"],
      stepFree: true,
      walkIn: false,
      callback: true,
      cost: "Free",
      eligibility: {
        rules: [{ type: "minAge", value: 60 }],
        documents: ["Last year's tax return", "This year's income statements", "Photo ID"],
      },
      keywords: ["tax", "taxes", "tax return", "property tax"],
    },
    {
      id: "library-tech-help",
      name: "Library Tech Help Hour",
      category: "digital",
      summary: "Get help with a phone, laptop, email, online forms or video calls. Bring your device.",
      address: "Fernhill Public Library, 77 Elm Street",
      neighborhood: "Hilltop",
      phone: "555-0171",
      hours: { tue: [["15:00", "17:00"]], thu: [["15:00", "17:00"]], sat: [["10:00", "12:00"]] },
      languages: ["en", "es", "vi"],
      stepFree: true,
      walkIn: true,
      callback: false,
      cost: "Free",
      eligibility: { rules: [], documents: [] },
      keywords: ["computer", "internet", "phone help", "email", "laptop", "online", "tech", "smartphone", "video call", "password reset"],
    },
    {
      id: "reduced-fare-bus-pass",
      name: "Reduced Fare Bus Pass",
      category: "transport",
      summary: "Half-price monthly bus pass on all Fernhill Transit routes.",
      address: "Fernhill Transit Office, 5 Station Road",
      neighborhood: "Northside",
      phone: "555-0181",
      hours: {
        mon: [["08:30", "16:30"]], tue: [["08:30", "16:30"]], wed: [["08:30", "16:30"]],
        thu: [["08:30", "16:30"]], fri: [["08:30", "16:30"]],
      },
      languages: ["en", "es", "vi"],
      stepFree: true,
      walkIn: true,
      callback: true,
      cost: "Pass costs $18 a month (full fare $36)",
      eligibility: {
        rules: [{
          type: "anyOf",
          label: "aged 65 or over, or with a disability, or enrolled in a public benefit",
          of: [{ type: "minAge", value: 65 }, { type: "flag", flag: "hasDisability" }, { type: "flag", flag: "receivesBenefits" }],
        }],
        documents: ["Photo ID", "Proof of disability or benefit enrollment, if not applying by age"],
      },
      keywords: ["bus", "fare", "transit", "pass", "travel", "ride"],
    },
    {
      id: "diaper-formula-bank",
      name: "Fernhill Diaper & Formula Bank",
      category: "family",
      summary: "Free diapers, wipes and infant formula for families with babies and toddlers.",
      address: "Eastside Family Center, 18 Kestrel Avenue",
      neighborhood: "Eastside",
      phone: "555-0191",
      hours: { fri: [["10:00", "13:00"]] },
      languages: ["en", "es", "ar"],
      stepFree: true,
      walkIn: true,
      callback: true,
      cost: "Free",
      eligibility: {
        rules: [{ type: "flag", flag: "hasChildUnder3", label: "you care for a child under 3" }],
        documents: [],
      },
      keywords: ["diaper", "diapers", "nappies", "formula", "baby", "infant", "toddler", "wipes"],
    },
    {
      id: "youth-drop-in-center",
      name: "Youth Drop-in Center",
      category: "family",
      summary: "A safe after-school space for teens and young adults: snacks, homework help, laundry and showers.",
      address: "22 Foundry Lane",
      neighborhood: "Old Mill",
      phone: "555-0192",
      hours: {
        mon: [["15:00", "21:00"]], tue: [["15:00", "21:00"]], wed: [["15:00", "21:00"]],
        thu: [["15:00", "21:00"]], fri: [["15:00", "21:00"]],
      },
      languages: ["en", "es"],
      stepFree: false,
      walkIn: true,
      callback: false,
      cost: "Free",
      eligibility: { rules: [{ type: "ageRange", min: 14, max: 24 }], documents: [] },
      keywords: ["teen", "teenager", "youth", "young", "homework", "laundry", "shower", "kids"],
    },
  ];

  /**
   * Find a service by id.
   *
   * :param id: The service id.
   * :return: The service, or null.
   */
  static service(id) {
    return TownData.SERVICES.find((service) => service.id === id) || null;
  }

  /**
   * :return: Every service id, in catalog order.
   */
  static serviceIds() {
    return TownData.SERVICES.map((service) => service.id);
  }

  /**
   * :return: The ids of services that accept a callback request.
   */
  static callbackServiceIds() {
    return TownData.SERVICES.filter((service) => service.callback).map((service) => service.id);
  }
}
