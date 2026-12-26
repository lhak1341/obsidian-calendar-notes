import { describe, expect, it } from "vitest";

import { granularities } from "../types";
import { DEFAULT_SETTINGS, settingsFromSaved } from "./defaults";

describe("settingsFromSaved", () => {
  it("gives the defaults when nothing is saved", () => {
    expect(settingsFromSaved(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps what is saved and fills in the rest", () => {
    const day = { enabled: false, openAtStartup: false, format: "YYMMDD", folder: "Daily" };

    expect(settingsFromSaved({ day, wordsPerDot: 10 })).toEqual({ ...DEFAULT_SETTINGS, day, wordsPerDot: 10 });
  });

  it("gives settings that can be edited without changing the defaults", () => {
    const defaults = structuredClone(DEFAULT_SETTINGS);
    const settings = settingsFromSaved(null);
    for (const granularity of granularities) settings[granularity]!.folder = "Edited";

    expect(DEFAULT_SETTINGS).toEqual(defaults);
  });
});
