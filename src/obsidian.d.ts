import "obsidian";
import type { ILocaleOverride, IWeekStartOption } from "./settings/localization";
import type { PeriodicNoteCachedMetadata } from "./types";

declare module "obsidian" {
  export interface Workspace extends Events {
    // Paths whose index entry was added, changed or removed; null after a
    // full (re)build of the index.
    on(
      name: "periodic-notes:index-changed",
      callback: (paths: string[] | null) => void,
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      ctx?: any
    ): EventRef;
    // For other plugins: which notes exist may have changed, or `api` came or went.
    on(
      name: "calendar-notes:changed",
      callback: () => void,
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      ctx?: any
    ): EventRef;
    on(
      name: "periodic-notes:empty-note-created",
      callback: (file: TFile, match: PeriodicNoteCachedMetadata) => void,
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      ctx?: any
    ): EventRef;
  }

  interface CommandManager {
    removeCommand(commandName: string): void;
  }

  interface VaultSettings {
    // XXX: Added from Periodic Notes
    localeOverride: ILocaleOverride;
    weekStart: IWeekStartOption;
  }

  interface Vault {
    config: Record<string, unknown>;
    getConfig<T extends keyof VaultSettings>(setting: T): VaultSettings[T];
    setConfig<T extends keyof VaultSettings>(setting: T, value: VaultSettings[T]): void;
  }

  export interface App {
    commands: CommandManager;
  }
}
