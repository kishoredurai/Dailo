import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  canonicalTimeZone,
  dayDistanceLabel,
  daysBetween,
  daysFrom,
  formatDayRange,
  formatWeekRange,
  greetingFor,
  isDateKey,
  isoWeekKey,
  localTimeHHMM,
  monthDistanceLabel,
  monthWeek,
  monthWeekLabel,
  parseIsoWeekKey,
  parseMonthKey,
  relativeDayLabel,
  startOfIsoWeek,
  startOfMonth,
  todayKey,
  weekDays,
  weekDistanceLabel,
} from "@/lib/dates";

describe("todayKey / localTimeHHMM", () => {
  // 2026-12-13T20:15:00Z
  const instant = new Date(Date.UTC(2026, 11, 13, 20, 15));

  it("uses the user's time zone, not the server's", () => {
    expect(todayKey("Asia/Kolkata", instant)).toBe("2026-12-14");
    expect(localTimeHHMM("Asia/Kolkata", instant)).toBe("01:45");
    expect(todayKey("America/Los_Angeles", instant)).toBe("2026-12-13");
    expect(localTimeHHMM("America/Los_Angeles", instant)).toBe("12:15");
  });

  it("reports midnight as 00, not 24", () => {
    expect(localTimeHHMM("UTC", new Date(Date.UTC(2026, 0, 1, 0, 5)))).toBe("00:05");
  });
});

describe("date keys", () => {
  it("validates real calendar dates only", () => {
    expect(isDateKey("2026-02-28")).toBe(true);
    expect(isDateKey("2028-02-29")).toBe(true);
    expect(isDateKey("2026-02-29")).toBe(false);
    expect(isDateKey("2026-13-01")).toBe(false);
    expect(isDateKey("2026-1-01")).toBe(false);
    expect(isDateKey(20260101)).toBe(false);
  });

  it("adds days across month, year and DST boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
  });
});

describe("ISO weeks", () => {
  it("starts weeks on Monday", () => {
    expect(startOfIsoWeek("2026-12-13")).toBe("2026-12-07");
    expect(startOfIsoWeek("2026-12-07")).toBe("2026-12-07");
    expect(weekDays("2026-12-07")).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it.each([
    ["2026-12-13", "2026-W50"],
    ["2026-01-01", "2026-W01"],
    ["2027-01-01", "2026-W53"],
    ["2024-12-30", "2025-W01"],
    ["2021-01-03", "2020-W53"],
  ])("%s is in %s", (day, week) => {
    expect(isoWeekKey(day)).toBe(week);
  });

  it("round-trips week keys to their Monday", () => {
    expect(parseIsoWeekKey("2026-W50")).toBe("2026-12-07");
    expect(parseIsoWeekKey("2025-W01")).toBe("2024-12-30");
    expect(parseIsoWeekKey("2026-W53")).toBe("2026-12-28");
  });

  it("rejects malformed or nonexistent weeks", () => {
    expect(parseIsoWeekKey("2025-W53")).toBeNull();
    expect(parseIsoWeekKey("2026-W00")).toBeNull();
    expect(parseIsoWeekKey("2026-50")).toBeNull();
  });
});

describe("weeks of the month", () => {
  it.each([
    ["2026-12-14", "2026-12-01", 3, "Week 3 of December"],
    ["2026-12-21", "2026-12-01", 4, "Week 4 of December"],
    // Runs from November into December, so it holds December 1st.
    ["2026-11-30", "2026-12-01", 1, "Week 1 of December"],
    ["2026-12-28", "2027-01-01", 1, "Week 1 of January"],
    // June 2026 starts on a Monday.
    ["2026-06-01", "2026-06-01", 1, "Week 1 of June"],
    ["2026-06-29", "2026-07-01", 1, "Week 1 of July"],
    ["2026-06-22", "2026-06-01", 4, "Week 4 of June"],
  ])("the week of %s is in %s as week %i", (weekStart, monthStart, week, label) => {
    expect(monthWeek(weekStart)).toEqual({ monthStart, week });
    expect(monthWeekLabel(weekStart)).toBe(label);
  });
});

describe("canonicalTimeZone", () => {
  it("maps legacy ICU names to current IANA names", () => {
    expect(canonicalTimeZone("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(canonicalTimeZone("Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(canonicalTimeZone("Europe/Kiev")).toBe("Europe/Kyiv");
    expect(canonicalTimeZone("Etc/UTC")).toBe("UTC");
  });

  it("returns null for unknown zones", () => {
    expect(canonicalTimeZone("Mars/Olympus")).toBeNull();
  });
});

describe("weekDistanceLabel", () => {
  it("describes weeks relative to the current one", () => {
    expect(weekDistanceLabel("2026-12-07", "2026-12-07")).toBe("This week");
    expect(weekDistanceLabel("2026-11-30", "2026-12-07")).toBe("Last week");
    expect(weekDistanceLabel("2026-12-14", "2026-12-07")).toBe("Next week");
    expect(weekDistanceLabel("2026-11-16", "2026-12-07")).toBe("3 weeks ago");
    expect(weekDistanceLabel("2027-01-04", "2026-12-07")).toBe("In 4 weeks");
  });
});

describe("months", () => {
  it("steps to the first of other months across year boundaries", () => {
    expect(startOfMonth("2026-12-14")).toBe("2026-12-01");
    expect(addMonths("2026-12-14", 1)).toBe("2027-01-01");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-01");
    expect(addMonths("2026-01-01", -13)).toBe("2024-12-01");
  });

  it("parses month keys and rejects malformed ones", () => {
    expect(parseMonthKey("2026-12")).toBe("2026-12-01");
    expect(parseMonthKey("2026-13")).toBeNull();
    expect(parseMonthKey("2026-00")).toBeNull();
    expect(parseMonthKey("2026-1")).toBeNull();
    expect(parseMonthKey("2026-12-01")).toBeNull();
  });

  it("describes months relative to the current one", () => {
    expect(monthDistanceLabel("2026-12-01", "2026-12-01")).toBe("This month");
    expect(monthDistanceLabel("2026-11-01", "2026-12-01")).toBe("Last month");
    expect(monthDistanceLabel("2027-01-01", "2026-12-01")).toBe("Next month");
    expect(monthDistanceLabel("2025-12-01", "2026-12-01")).toBe("12 months ago");
    expect(monthDistanceLabel("2027-03-01", "2026-12-01")).toBe("In 3 months");
  });
});

describe("formatWeekRange", () => {
  it("shortens ranges within a month or year", () => {
    expect(formatWeekRange("2026-12-07")).toBe("Dec 7 – 13, 2026");
    expect(formatWeekRange("2026-11-30")).toBe("Nov 30 – Dec 6, 2026");
    expect(formatWeekRange("2026-12-28")).toBe("Dec 28, 2026 – Jan 3, 2027");
  });
});

describe("formatDayRange / daysFrom", () => {
  it("formats any run of days the same way", () => {
    expect(formatDayRange("2026-12-01", "2026-12-14")).toBe("Dec 1 – 14, 2026");
    expect(formatDayRange("2026-11-20", "2026-12-14")).toBe("Nov 20 – Dec 14, 2026");
    expect(formatDayRange("2025-12-15", "2026-12-14")).toBe("Dec 15, 2025 – Dec 14, 2026");
    expect(formatDayRange("2026-12-14", "2026-12-14")).toBe("Dec 14, 2026");
  });

  it("lists every day in a range", () => {
    expect(daysFrom("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(daysFrom("2026-12-14", "2026-12-14")).toEqual(["2026-12-14"]);
  });
});

describe("daysBetween / dayDistanceLabel", () => {
  it("counts whole days across month and year boundaries", () => {
    expect(daysBetween("2026-12-13", "2026-12-13")).toBe(0);
    expect(daysBetween("2026-12-13", "2026-12-10")).toBe(-3);
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
  });

  it("describes the distance from today", () => {
    expect(dayDistanceLabel("2026-12-13", "2026-12-13")).toBe("Today");
    expect(dayDistanceLabel("2026-12-12", "2026-12-13")).toBe("Yesterday");
    expect(dayDistanceLabel("2026-12-14", "2026-12-13")).toBe("Tomorrow");
    expect(dayDistanceLabel("2026-12-09", "2026-12-13")).toBe("4 days ago");
    expect(dayDistanceLabel("2026-12-20", "2026-12-13")).toBe("In 7 days");
  });
});

describe("relativeDayLabel", () => {
  it("names nearby days and formats the rest", () => {
    expect(relativeDayLabel("2026-12-13", "2026-12-13")).toBe("Today");
    expect(relativeDayLabel("2026-12-12", "2026-12-13")).toBe("Yesterday");
    expect(relativeDayLabel("2026-12-14", "2026-12-13")).toBe("Tomorrow");
    expect(relativeDayLabel("2026-12-07", "2026-12-13")).toBe("Mon, Dec 7");
  });
});

describe("greetingFor", () => {
  it.each([
    ["03:00", "Working late"],
    ["09:30", "Good morning"],
    ["13:00", "Good afternoon"],
    ["20:30", "Good evening"],
  ])("%s → %s", (time, greeting) => {
    expect(greetingFor(time)).toBe(greeting);
  });
});
