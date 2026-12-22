import type { Moment } from "moment";

import { decide, shouldSeedEmptyNote, type MatchInput, type ResolveReason } from "./cacheDecision";
import { configFor } from "./calendarSet";
import { activeGranularities } from "./granularity";
import { noteFilePath } from "./notePath";
import { periodDate, periodKey } from "./period";
import {
  granularities,
  type Granularity,
  type ISettings,
  type PeriodicNoteCachedMetadata,
} from "./types";

function compareGranularity(a: Granularity, b: Granularity) {
  return granularities.indexOf(a) - granularities.indexOf(b);
}

// Everything the answers depend on besides the files themselves. A new input to
// `decide` or `periodKey` belongs here too, or changing it leaves the index
// stale. A string, because the settings UI edits the settings object in place.
function fingerprintOf(settings: ISettings): string {
  const localeData = window.moment.localeData();
  return JSON.stringify([
    granularities.map((g) => [settings[g]?.enabled ?? false, settings[g]?.format, settings[g]?.folder]),
    window.moment.locale(),
    localeData.firstDayOfWeek(),
    localeData.firstDayOfYear(),
  ]);
}

export interface UpdateResult {
  // The entry was added, removed, or differs from what the index held.
  // Listeners hear about changes only.
  changed: boolean;
  // Set when the file is a blank note to fill from its template. Independent of
  // `changed`: it depends on the event and the file, not on the index.
  seed: PeriodicNoteCachedMetadata | null;
}

// What the plugin knows about which vault files are periodic notes: what belongs,
// when that knowledge is out of date, and every query over it. The same files and
// settings give the same answers, whatever order events came in. No Obsidian
// imports, so it is tested directly; PeriodicNotesCache feeds it vault events.
export class PeriodicNoteIndex {
  // The fingerprint of the last rebuild, null before the first one.
  private builtFrom: string | null = null;
  private byPath = new Map<string, PeriodicNoteCachedMetadata>();
  // Paths of exact matches per period. Keeps pathForPeriod O(1): the calendar
  // grid calls it once per cell per paint.
  private exactByPeriod = new Map<string, string[]>();

  constructor(private readonly getSettings: () => ISettings) {}

  // Starts over from every markdown file in the vault.
  rebuild(files: Iterable<MatchInput>): void {
    const settings = this.getSettings();
    const active = activeGranularities(settings);
    this.byPath.clear();
    this.exactByPeriod.clear();
    for (const file of files) {
      const match = decide(file, settings, active);
      if (match) this.set(match);
    }
    this.builtFrom = fingerprintOf(settings);
  }

  // Whether the settings, locale or week start have changed since the last
  // rebuild in a way that can change an answer. Only a rebuild catches up: the
  // stored dates keep the week rules they were parsed with.
  isStale(): boolean {
    return this.builtFrom !== null && this.builtFrom !== fingerprintOf(this.getSettings());
  }

  // Re-decide what one file is, whatever event got us here: no match drops the
  // entry, a match sets it.
  update(file: MatchInput, reason: ResolveReason): UpdateResult {
    const settings = this.getSettings();
    const match = decide(file, settings, activeGranularities(settings));
    if (!match) return { changed: this.remove(file.path), seed: null };

    const seed = shouldSeedEmptyNote(reason, { stat: { size: file.size } }, match);
    return { changed: this.set(match), seed: seed ? match : null };
  }

  // Returns whether the index changed (new entry, or a different match).
  private set(entry: PeriodicNoteCachedMetadata): boolean {
    const prev = this.byPath.get(entry.filePath);
    if (
      prev &&
      prev.granularity === entry.granularity &&
      prev.canonicalDateStr === entry.canonicalDateStr &&
      prev.matchData.matchType === entry.matchData.matchType &&
      prev.matchData.exact === entry.matchData.exact
    ) {
      return false;
    }
    if (prev) this.remove(entry.filePath);

    this.byPath.set(entry.filePath, entry);
    if (entry.matchData.exact) {
      const key = periodKey(entry.granularity, entry.date);
      const paths = this.exactByPeriod.get(key);
      if (paths) paths.push(entry.filePath);
      else this.exactByPeriod.set(key, [entry.filePath]);
    }
    return true;
  }

  // Returns whether there was an entry to remove.
  remove(path: string): boolean {
    const prev = this.byPath.get(path);
    if (!prev) return false;
    this.byPath.delete(path);
    if (!prev.matchData.exact) return true;

    const key = periodKey(prev.granularity, prev.date);
    const paths = this.exactByPeriod.get(key)?.filter((p) => p !== path);
    if (paths?.length) this.exactByPeriod.set(key, paths);
    else this.exactByPeriod.delete(key);
    return true;
  }

  // A deleted folder takes its notes with it. Returns the removed paths.
  removeUnder(folderPath: string): string[] {
    const prefix = `${folderPath}/`;
    const removed = [...this.byPath.keys()].filter((path) => path.startsWith(prefix));
    for (const path of removed) this.remove(path);
    return removed;
  }

  size(): number {
    return this.byPath.size;
  }

  find(path: string | undefined): PeriodicNoteCachedMetadata | null {
    if (!path) return null;
    return this.byPath.get(path) ?? null;
  }

  isPeriodic(path: string, granularity?: Granularity): boolean {
    const entry = this.byPath.get(path);
    if (!entry) return false;
    return !granularity || granularity === entry.granularity;
  }

  // Path of this period's note, or null.
  pathForPeriod(granularity: Granularity, date: Moment): string | null {
    const paths = this.exactByPeriod.get(periodKey(granularity, date));
    return paths ? this.periodNote(paths).filePath : null;
  }

  // Which of the notes matching one period is that period's note: the one at the
  // path the plugin itself would create, else the first path in order.
  private periodNote(paths: string[]): PeriodicNoteCachedMetadata {
    const first = this.byPath.get(paths[0]) as PeriodicNoteCachedMetadata;
    if (paths.length === 1) return first;

    const { granularity, date } = first;
    const { folder, format } = configFor(this.getSettings(), granularity);
    const name = periodDate(granularity, date, format).format(format);
    const ownPath = noteFilePath(folder, name).replace(/^\//, "");
    const chosen = paths.includes(ownPath) ? ownPath : [...paths].sort()[0];
    return this.byPath.get(chosen) as PeriodicNoteCachedMetadata;
  }

  // One note per period of this granularity.
  private periodNotes(granularity: Granularity): PeriodicNoteCachedMetadata[] {
    return [...this.exactByPeriod.values()]
      .filter((paths) => this.byPath.get(paths[0])?.granularity === granularity)
      .map((paths) => this.periodNote(paths));
  }

  // Every note for this period, loose guesses included, in path order.
  getPeriodicNotes(
    granularity: Granularity,
    date: Moment,
    includeFinerGranularities = false
  ): PeriodicNoteCachedMetadata[] {
    const key = periodKey(granularity, date);
    const matches: PeriodicNoteCachedMetadata[] = [];
    for (const entry of this.byPath.values()) {
      if (
        (granularity === entry.granularity ||
          (includeFinerGranularities && compareGranularity(entry.granularity, granularity) <= 0)) &&
        periodKey(granularity, entry.date) === key
      ) {
        matches.push(entry);
      }
    }
    return matches.sort((a, b) => (a.filePath < b.filePath ? -1 : 1));
  }

  // The note of the nearest other period that has one. Exact matches only, for
  // the active note and its neighbours: a loose filename guess is not a periodic
  // note you can step from or to.
  findAdjacent(
    path: string,
    direction: "forwards" | "backwards"
  ): PeriodicNoteCachedMetadata | null {
    const current = this.byPath.get(path);
    if (!current?.matchData.exact) return null;

    const { granularity, date } = current;
    const key = periodKey(granularity, date);
    const sign = direction === "forwards" ? 1 : -1;
    let nearest: PeriodicNoteCachedMetadata | null = null;
    for (const note of this.periodNotes(granularity)) {
      if (periodKey(granularity, note.date) === key) continue;
      if (sign * (note.date.valueOf() - date.valueOf()) < 0) continue;
      if (!nearest || sign * (note.date.valueOf() - nearest.date.valueOf()) < 0) nearest = note;
    }
    return nearest;
  }

  // The note of the nearest period strictly before `date` that has one,
  // regardless of gaps. Loose guesses are skipped: rollover rewrites the file
  // this returns.
  findNearestBefore(granularity: Granularity, date: Moment): PeriodicNoteCachedMetadata | null {
    let nearest: PeriodicNoteCachedMetadata | null = null;
    for (const note of this.periodNotes(granularity)) {
      if (!note.date.isBefore(date, granularity)) continue;
      if (!nearest || note.date.isAfter(nearest.date)) nearest = note;
    }
    return nearest;
  }
}
