import { writable } from "svelte/store";
import { describe, expect, it } from "vitest";

import { DEFAULT_PERIODIC_CONFIG, DEFAULT_SETTINGS } from "./defaults";
import { findStartupNoteConfig } from "./utils";

describe("findStartupNoteConfig", () => {
  const withWeek = (enabled: boolean) =>
    writable({
      ...DEFAULT_SETTINGS,
      week: { ...DEFAULT_PERIODIC_CONFIG, enabled, openAtStartup: true },
    });

  it("finds the kind of note set to open at startup", () => {
    expect(findStartupNoteConfig(withWeek(true))).toEqual({ granularity: "week" });
  });

  it("skips a kind that is turned off", () => {
    expect(findStartupNoteConfig(withWeek(false))).toBeNull();
  });
});
