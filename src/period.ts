import type { Moment } from "moment";

import { isIsoFormat } from "./formatRules";
import type { Granularity } from "./types";

// What makes two dates the same period, and which date names it. A week is
// always the locale's week, one calendar row, even when the format numbers it
// the ISO way.

// The rules weeks and dates are worked out by: the locale, the day a week starts
// on, and which week is the first of the year. Moment does not announce a change,
// and a moment keeps the rules it was made with, so whatever holds dates compares
// this to know when to make them again.
export function weekRules(): string {
  const localeData = window.moment.localeData();
  return JSON.stringify([
    window.moment.locale(),
    localeData.firstDayOfWeek(),
    localeData.firstDayOfYear(),
  ]);
}

// Same period, same key; different granularities never share one.
export function periodKey(granularity: Granularity, date: Moment): string {
  return `${granularity}:${date.clone().startOf(granularity).valueOf()}`;
}

// The date to format when naming the period, whichever of its days `date` is:
// its first day. An ISO week format takes the Monday inside the week instead.
// A week starting on Sunday opens on the last day of the previous ISO week, so
// its first day would give the previous week's name.
export function periodDate(granularity: Granularity, date: Moment, format: string): Moment {
  const start = date.clone().startOf(granularity);
  if (granularity !== "week" || !isIsoFormat(format)) return start;
  return start.add((8 - start.isoWeekday()) % 7, "days");
}
