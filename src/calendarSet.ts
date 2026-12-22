import { DEFAULT_FORMAT } from "./constants";
import { DEFAULT_PERIODIC_CONFIG } from "./settings/defaults";
import type { Granularity, ISettings, PeriodicConfig } from "./types";

// The note config of one granularity, with the default format filled in when the
// user hasn't set one.
export function configFor(settings: ISettings, granularity: Granularity): PeriodicConfig {
  const config = settings[granularity] ?? DEFAULT_PERIODIC_CONFIG;
  return { ...config, format: settings[granularity]?.format || DEFAULT_FORMAT[granularity] };
}
