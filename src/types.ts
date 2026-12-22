import type { Moment } from "moment";
import type { App, TFile } from "obsidian";
import type { Readable } from "svelte/store";

export type Granularity =
  | "day"
  | "week"
  | "month"
  | "quarter"
  | "year"; /*| "fiscal-year" */

export const granularities: Granularity[] = [
  "day",
  "week",
  "month",
  "quarter",
  "year" /*", fiscal-year" */,
];

export interface PeriodicConfig {
  enabled: boolean;
  openAtStartup: boolean;

  format: string;
  folder: string;
  templatePath?: string;
}

// PeriodicConfig plus derived fields, resolved for a specific granularity.
export interface ResolvedPeriodicConfig extends PeriodicConfig {
  possibleFormats: string[];
}

// --- Settings shape ---

export interface ISettings {
  installedVersion: string;

  enableTimelineComplication: boolean;

  // Per-granularity note configs (flat)
  day?: PeriodicConfig;
  week?: PeriodicConfig;
  month?: PeriodicConfig;
  quarter?: PeriodicConfig;
  year?: PeriodicConfig;

  // Calendar view settings
  showWeekNums: boolean;
  useJapaneseWeekdays: boolean;
  wordsPerDot: number;
  shouldConfirmBeforeCreate: boolean;

  // Rollover unfinished tasks (daily notes only)
  rolloverUnfinishedTasks: boolean;
  rolloverHeading: string;
}

// --- Cache data types ---

// How a note was recognized. A loose guess is never the period's note.
export type MatchKind = "frontmatter" | "filename" | "loose guess";

export interface PeriodicNoteCachedMetadata {
  filePath: string;
  date: Moment;
  granularity: Granularity;
  match: MatchKind;
}

// --- Options types ---

export interface IOpenOpts {
  inNewSplit?: boolean;
}

// --- Narrow interfaces replacing the plugin service-locator ---

export interface INoteOps {
  settings: Readable<ISettings>;

  // Resolves false when the note could not be created. Both report that to the
  // user themselves, so callers have nothing to handle.
  openPeriodicNote(granularity: Granularity, date: Moment, opts?: IOpenOpts): Promise<boolean>;
  getOrCreatePeriodicNote(granularity: Granularity, date: Moment): Promise<TFile | null>;
}

// Queries over which vault files are periodic notes. PeriodicNotesCache implements it.
export interface INoteIndex {
  find(filePath: string | undefined): PeriodicNoteCachedMetadata | null;
  getPeriodicNote(granularity: Granularity, date: Moment): TFile | null;
  findAdjacent(
    note: Pick<PeriodicNoteCachedMetadata, "granularity" | "date">,
    direction: "forwards" | "backwards"
  ): PeriodicNoteCachedMetadata | null;
  relatedNotes(
    granularity: Granularity,
    date: Moment,
    opts?: { finer?: boolean }
  ): PeriodicNoteCachedMetadata[];
}

export interface IHasNoteIndex {
  cache: INoteIndex;
}

export interface IPeriodicNoteController extends INoteOps, IHasNoteIndex {
  app: App;
}
