import { activeGranularities } from "./granularity";
import type { ISettings } from "./types";

export interface SettingsEffects {
  // Commands and the ribbon icon follow which granularities are enabled.
  reconfigure: boolean;
}

// Tells what each successive settings value obliges the plugin to redo. It
// remembers a fingerprint of the previous value, not the value itself: the
// settings UI edits the store's object in place, so a held reference would
// always equal the new one. The first value needs commands set up. Whether the
// note index must be rebuilt is the index's own call (`isStale`).
export function createSettingsEffectsTracker(): { next(settings: ISettings): SettingsEffects } {
  let prevEnabled: string | null = null;
  return {
    next(settings) {
      const enabled = activeGranularities(settings).join(",");
      const reconfigure = prevEnabled !== enabled;
      prevEnabled = enabled;
      return { reconfigure };
    },
  };
}
