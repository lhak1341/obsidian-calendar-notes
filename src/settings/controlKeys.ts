import { DEFAULT_PERIODIC_CONFIG } from "./defaults";
import { granularities, type Granularity, type ISettings, type PeriodicConfig } from "../types";

// The settings tab's controls address values by key; this module maps each key
// to where the value lives and how it is written. Obsidian-free, so the routing
// is unit-tested, and other plugins whose settings live in a store or in vault
// config can copy it.
//
//   "<granularity>.<field>"  a periodic note config field, e.g. "day.format"
//   "vault:<key>"            vault-wide config shared with other plugins
//   "<field>"                a top-level settings field, e.g. "showWeekNums"

export type VaultConfigKey = "weekStart" | "localeOverride";

export interface SettingsPorts {
  getSettings(): ISettings;
  // Must mutate and return the object it is given (the store's own object),
  // so subscribers see the change; never keep a reference to it afterwards.
  updateSettings(fn: (settings: ISettings) => ISettings): void;
  getVaultConfig(key: VaultConfigKey): string;
  setVaultConfig(key: VaultConfigKey, value: string): void;
}

const VAULT_KEYS: readonly VaultConfigKey[] = ["weekStart", "localeOverride"];
const PERIODIC_FIELDS: readonly (keyof PeriodicConfig)[] = [
  "enabled",
  "openAtStartup",
  "format",
  "folder",
  "templatePath",
];
const TOP_LEVEL_FIELDS: readonly (keyof ISettings)[] = [
  "enableTimelineComplication",
  "showWeekNums",
  "useJapaneseWeekdays",
  "wordsPerDot",
  "shouldConfirmBeforeCreate",
  "rolloverUnfinishedTasks",
  "rolloverHeading",
];

type ParsedKey =
  | { kind: "vault"; key: VaultConfigKey }
  | { kind: "periodic"; granularity: Granularity; field: keyof PeriodicConfig }
  | { kind: "top"; field: keyof ISettings };

function parseKey(key: string): ParsedKey {
  if (key.startsWith("vault:")) {
    const vaultKey = key.slice("vault:".length) as VaultConfigKey;
    if (VAULT_KEYS.includes(vaultKey)) return { kind: "vault", key: vaultKey };
  } else if (key.includes(".")) {
    const [granularity, field] = key.split(".") as [Granularity, keyof PeriodicConfig];
    if (granularities.includes(granularity) && PERIODIC_FIELDS.includes(field)) {
      return { kind: "periodic", granularity, field };
    }
  } else if (TOP_LEVEL_FIELDS.includes(key as keyof ISettings)) {
    return { kind: "top", field: key as keyof ISettings };
  }
  throw new Error(`Unknown settings key: ${key}`);
}

export function readControl(key: string, ports: SettingsPorts): unknown {
  const parsed = parseKey(key);
  if (parsed.kind === "vault") return ports.getVaultConfig(parsed.key);
  const settings = ports.getSettings();
  if (parsed.kind === "top") {
    // Shown in a text control (a number control commits 0 when emptied).
    return parsed.field === "wordsPerDot" ? String(settings.wordsPerDot) : settings[parsed.field];
  }
  return (settings[parsed.granularity] ?? DEFAULT_PERIODIC_CONFIG)[parsed.field];
}

export function writeControl(key: string, value: unknown, ports: SettingsPorts): void {
  const parsed = parseKey(key);
  if (parsed.kind === "vault") {
    ports.setVaultConfig(parsed.key, String(value));
    return;
  }
  ports.updateSettings((settings) => {
    if (parsed.kind === "top") {
      const next = parsed.field === "wordsPerDot" ? Number.parseInt(String(value), 10) : value;
      (settings as unknown as Record<string, unknown>)[parsed.field] = next;
      return settings;
    }
    // Only one periodic note opens at startup: turning one on turns the rest off.
    if (parsed.field === "openAtStartup" && value === true) {
      for (const granularity of granularities) {
        const other = settings[granularity];
        if (other) other.openAtStartup = false;
      }
    }
    const config = settings[parsed.granularity] ?? { ...DEFAULT_PERIODIC_CONFIG };
    (config as unknown as Record<string, unknown>)[parsed.field] = value;
    settings[parsed.granularity] = config;
    return settings;
  });
}
