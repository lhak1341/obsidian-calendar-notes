import type { ISettings, PeriodicConfig } from "src/types";

export const DEFAULT_PERIODIC_CONFIG: PeriodicConfig = Object.freeze({
  enabled: false,
  openAtStartup: false,

  format: "",
  templatePath: "",
  folder: "",
});

export const DEFAULT_SETTINGS: ISettings = {
  installedVersion: "1.0.0-beta3",

  enableTimelineComplication: true,

  // Per-granularity defaults (day enabled by default)
  day: { ...DEFAULT_PERIODIC_CONFIG, enabled: true },
  week: { ...DEFAULT_PERIODIC_CONFIG },
  month: { ...DEFAULT_PERIODIC_CONFIG },
  quarter: { ...DEFAULT_PERIODIC_CONFIG },
  year: { ...DEFAULT_PERIODIC_CONFIG },

  // Calendar view
  showWeekNums: false,
  useJapaneseWeekdays: false,
  wordsPerDot: 250,
  shouldConfirmBeforeCreate: true,

  rolloverUnfinishedTasks: false,
  rolloverHeading: "# Plan",
};

// The saved settings, with defaults for whatever they leave out. A copy: the
// settings UI edits the loaded settings in place.
export function settingsFromSaved(saved: Partial<ISettings> | null): ISettings {
  return Object.assign(structuredClone(DEFAULT_SETTINGS), saved);
}
