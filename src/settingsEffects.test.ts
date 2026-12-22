import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS } from "./settings/defaults";
import { createSettingsEffectsTracker } from "./settingsEffects";
import type { ISettings } from "./types";

const on = { enabled: true, openAtStartup: false, format: "YYYY-MM-DD", folder: "daily" };
const base = (): ISettings => ({ ...DEFAULT_SETTINGS, day: { ...on } });

function trackerAfter(first: ISettings) {
  const tracker = createSettingsEffectsTracker();
  tracker.next(first);
  return tracker;
}

describe("createSettingsEffectsTracker", () => {
  it("sets commands up for the first settings, even with everything off", () => {
    const allOff = { ...base(), day: { ...on, enabled: false } };
    expect(createSettingsEffectsTracker().next(allOff)).toEqual({ reconfigure: true });
  });

  it("does nothing for a change the commands do not depend on", () => {
    const next = { ...base(), rolloverHeading: "# Other", day: { ...on, format: "YYMMDD", folder: "x" } };
    expect(trackerAfter(base()).next(next)).toEqual({ reconfigure: false });
  });

  it("reconfigures when a granularity is enabled or disabled", () => {
    expect(trackerAfter(base()).next({ ...base(), week: { ...on } })).toEqual({ reconfigure: true });
    expect(trackerAfter(base()).next({ ...base(), day: { ...on, enabled: false } })).toEqual({
      reconfigure: true,
    });
  });

  it("sees an in-place edit of the same settings object, as the settings UI makes", () => {
    const settings = base();
    const tracker = trackerAfter(settings);

    settings.day!.enabled = false;
    expect(tracker.next(settings)).toEqual({ reconfigure: true });
  });
});
