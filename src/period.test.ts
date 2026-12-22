import moment from "moment";
import { afterEach, describe, expect, it } from "vitest";

import { periodDate, periodKey, weekRules } from "./period";
import type { Granularity } from "./types";

const SUNDAY = { dow: 0, doy: 6 };
const MONDAY = { dow: 1, doy: 4 };
const weekStartsOn = (week: { dow: number; doy: number }) => moment.updateLocale("en", { week });

afterEach(() => {
  weekStartsOn(SUNDAY); // moment's own "en"
});

const nameOf = (granularity: Granularity, date: string, format: string) =>
  periodDate(granularity, moment(date), format).format(format);

describe("periodKey", () => {
  it("is shared by every date in a period, and by no date outside it", () => {
    const key = (date: string) => periodKey("month", moment(date));
    expect(key("2026-03-31T23:59:59")).toBe(key("2026-03-01"));
    expect(key("2026-04-01")).not.toBe(key("2026-03-31"));
  });

  it("differs between granularities that start on the same day", () => {
    const date = moment("2026-01-01");
    const keys = (["day", "month", "quarter", "year"] as const).map((g) => periodKey(g, date));
    expect(new Set(keys).size).toBe(4);
  });

  it("takes a week as the locale's week", () => {
    const sameWeek = (a: string, b: string) =>
      periodKey("week", moment(a)) === periodKey("week", moment(b));

    // 1 March 2026 is a Sunday.
    expect(sameWeek("2026-03-01", "2026-03-02")).toBe(true);
    weekStartsOn(MONDAY);
    expect(sameWeek("2026-03-01", "2026-03-02")).toBe(false);
  });
});

describe("weekRules", () => {
  it("changes with the week start, the first week of the year and the locale", () => {
    const seen = [weekRules()];
    weekStartsOn({ dow: 1, doy: 6 });
    seen.push(weekRules());
    weekStartsOn({ dow: 1, doy: 4 });
    seen.push(weekRules());
    moment.defineLocale("x-same-week", { week: { dow: 1, doy: 4 } });
    seen.push(weekRules());
    moment.locale("en");
    moment.defineLocale("x-same-week", null);

    expect(new Set(seen).size).toBe(4);
  });
});

describe("periodDate", () => {
  it.each([
    ["week", "2026-03-04", "gggg-[W]ww MM-DD", "2026-W10 03-01"],
    ["month", "2026-03-04", "YYYY-MM-DD", "2026-03-01"],
    ["quarter", "2026-03-04", "YYYY-MM-DD", "2026-01-01"],
    ["year", "2026-03-04", "YYYY-MM-DD", "2026-01-01"],
  ] as const)("names a %s from its first day", (granularity, date, format, name) => {
    expect(nameOf(granularity, date, format)).toBe(name);
  });

  it("names an ISO-numbered week from the Monday inside the locale's week", () => {
    for (const date of ["2026-03-01", "2026-03-02", "2026-03-07"]) {
      expect(nameOf("week", date, "GGGG-[W]WW MM-DD")).toBe("2026-W10 03-02");
    }
  });

  it("does not mutate the date", () => {
    const date = moment("2026-03-04T10:00:00");
    periodDate("week", date, "GGGG-[W]WW");
    expect(date.format("YYYY-MM-DD HH")).toBe("2026-03-04 10");
  });

  // A name that parses back into another week files the note on the wrong row.
  it.each([0, 1, 2, 3, 4, 5, 6])(
    "gives every week a name that leads back to it, weeks starting on day %i",
    (dow) => {
      weekStartsOn({ dow, doy: 6 });
      const strays: string[] = [];
      for (const format of ["gggg-[W]ww", "GGGG-[W]WW"]) {
        for (let day = 0; day < 3653; day++) {
          const d = moment("2020-01-01").add(day, "days");
          const name = periodDate("week", d, format).format(format);
          const parsed = moment(name, format, true);
          if (periodKey("week", parsed) !== periodKey("week", d)) strays.push(`${d.format("YYYY-MM-DD")} -> ${name}`);
        }
      }
      expect(strays).toEqual([]);
    }
  );
});
