// Dates and opening hours, worked out from the clock each time they are read, so a page
// left open past midnight still gives the right day.

/**
 * The clock the page reads. Tests pin it with Clock.fixed = "2026-12-08T10:00:00".
 */
export class Clock {
  static fixed = null;

  /**
   * :return: The current time, or the pinned time in tests.
   */
  static now() {
    return Clock.fixed ? new Date(Clock.fixed) : new Date();
  }
}

/**
 * Weekdays, day labels and opening-hour checks.
 */
export class Calendar {
  static WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

  static WEEKDAY_NAMES = {
    sun: ["sunday", "sun"], mon: ["monday", "mon"], tue: ["tuesday", "tue", "tues"],
    wed: ["wednesday", "wed"], thu: ["thursday", "thu", "thurs"], fri: ["friday", "fri"],
    sat: ["saturday", "sat"],
  };

  /** The values the day argument of a read action accepts. */
  static DAY_CHOICES = ["today", "tomorrow", "mon", "tue", "wed", "thu", "fri", "sat", "sun"];

  /**
   * Describe one date: ISO form, readable label with weekday, and weekday key.
   *
   * :param date: A Date.
   * :return: {iso, label, weekday}
   */
  static describe(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return {
      iso: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      label: date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
      weekday: Calendar.WEEKDAYS[date.getDay()],
    };
  }

  /**
   * :param now: The current time.
   * :return: Today's date, described, with the time as HH:MM.
   */
  static today(now = Clock.now()) {
    const pad = (n) => String(n).padStart(2, "0");
    return { ...Calendar.describe(now), time: `${pad(now.getHours())}:${pad(now.getMinutes())}` };
  }

  /**
   * Resolve a day choice ("today", "tomorrow" or a weekday key) to the next such date,
   * today included.
   *
   * :param choice: One of DAY_CHOICES.
   * :param now: The current time.
   * :return: {iso, label, weekday, isToday}, or null for an unknown choice.
   */
  static resolve(choice, now = Clock.now()) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let offset = null;
    if (choice === "today") {
      offset = 0;
    } else if (choice === "tomorrow") {
      offset = 1;
    } else if (Calendar.WEEKDAYS.includes(choice)) {
      offset = (Calendar.WEEKDAYS.indexOf(choice) - start.getDay() + 7) % 7;
    }
    if (offset === null) {
      return null;
    }
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    return { ...Calendar.describe(date), isToday: offset === 0 };
  }

  /**
   * Find the day a visitor named in free text: "today", "tonight", "tomorrow" or a
   * weekday name.
   *
   * :param text: Lower-case free text.
   * :return: One of DAY_CHOICES, or null.
   */
  static dayInText(text) {
    if (/\b(today|tonight|this evening|right now|now)\b/.test(text)) {
      return "today";
    }
    if (/\btomorrow\b/.test(text)) {
      return "tomorrow";
    }
    for (const [key, names] of Object.entries(Calendar.WEEKDAY_NAMES)) {
      for (const name of names) {
        if (new RegExp(`\\b${name}\\b`).test(text)) {
          return key;
        }
      }
    }
    return null;
  }

  /**
   * :param windows: A list of [open, close] pairs.
   * :return: The windows as readable text, such as "10:00–14:00", or "Closed".
   */
  static hoursText(windows) {
    if (!windows || !windows.length) {
      return "Closed";
    }
    return windows.map(([open, close]) => (open === "00:00" && close === "24:00" ? "Open 24 hours" : `${open}–${close}`)).join(", ");
  }

  /**
   * Readable weekly hours, grouping consecutive days with the same hours.
   *
   * :param hours: weekday key → windows.
   * :return: Lines such as "Mon–Fri: 09:00–16:00", "Tue: 10:00–14:00" or "Every day: …".
   */
  static weeklyHours(hours) {
    const order = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    const label = (key) => `${key[0].toUpperCase()}${key.slice(1)}`;
    // Group consecutive days with the same hours: "Mon–Fri: 09:00–16:00".
    const runs = [];
    for (const key of order) {
      const text = hours[key] ? Calendar.hoursText(hours[key]) : null;
      const last = runs.at(-1);
      if (text && last && last.text === text && order.indexOf(last.end) === order.indexOf(key) - 1) {
        last.end = key;
      } else if (text) {
        runs.push({ start: key, end: key, text });
      }
    }
    if (runs.length === 1 && runs[0].start === "mon" && runs[0].end === "sun") {
      return [`Every day: ${runs[0].text}`];
    }
    return runs.map((run) => `${run.start === run.end ? label(run.start) : `${label(run.start)}–${label(run.end)}`}: ${run.text}`);
  }

  /**
   * :param hours: weekday key → windows.
   * :param weekday: A weekday key.
   * :param time: "HH:MM".
   * :return: True when one of that day's windows contains the time.
   */
  static isOpenAt(hours, weekday, time) {
    for (const [open, close] of hours[weekday] || []) {
      if (time >= open && time < close) {
        return true;
      }
    }
    return false;
  }

  /**
   * Find the next day, from the given date on, that has opening hours.
   *
   * :param hours: weekday key → windows.
   * :param from: A Date.
   * :return: {label, hours} or null when the service has no hours.
   */
  static nextOpenDay(hours, from) {
    for (let offset = 0; offset < 7; offset += 1) {
      const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
      const key = Calendar.WEEKDAYS[date.getDay()];
      if (hours[key]) {
        return { label: Calendar.describe(date).label, hours: Calendar.hoursText(hours[key]) };
      }
    }
    return null;
  }
}
