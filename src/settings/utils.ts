import { get, type Readable } from "svelte/store";

import type { Granularity, ISettings } from "src/types";
import { granularities } from "src/types";

export function getLocaleOptions() {
  const sysLocale = navigator.language?.toLowerCase();
  return [
    { label: `Same as system (${sysLocale})`, value: "system-default" },
    ...window.moment.locales().map((locale) => ({
      label: locale,
      value: locale,
    })),
  ];
}

export function getWeekStartOptions() {
  const weekdays = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  const localizedWeekdays = window.moment.weekdays();
  const localeWeekStartNum = window._bundledLocaleWeekSpec.dow;
  const localeWeekStart = localizedWeekdays[localeWeekStartNum];
  return [
    { label: `Locale default (${localeWeekStart})`, value: "locale" },
    ...localizedWeekdays.map((day, i) => ({ value: weekdays[i], label: day })),
  ];
}

export function findStartupNoteConfig(
  settings: Readable<ISettings>
): { granularity: Granularity } | null {
  const s = get(settings);
  for (const granularity of granularities) {
    if (s[granularity]?.enabled && s[granularity]?.openAtStartup) {
      return { granularity };
    }
  }
  return null;
}
