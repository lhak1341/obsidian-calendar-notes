import type { Moment } from "moment";

import { granularities, type Granularity, type PeriodicNoteCachedMetadata } from "./types";

function compareGranularity(a: Granularity, b: Granularity) {
  return granularities.indexOf(a) - granularities.indexOf(b);
}

function periodKey(granularity: Granularity, date: Moment): string {
  return `${granularity}:${date.clone().startOf(granularity).valueOf()}`;
}

// What the plugin knows about which vault files are periodic notes, and every
// query over that. Pure data — no Obsidian imports — so the lookups are tested
// directly; PeriodicNotesCache only feeds it from vault events.
export class PeriodicNoteIndex {
  private byPath = new Map<string, PeriodicNoteCachedMetadata>();
  // Paths of exact matches per period, in insertion order. Keeps
  // pathForPeriod O(1): the calendar grid calls it once per cell per paint.
  private exactByPeriod = new Map<string, string[]>();

  // Returns whether the index changed (new entry, or a different match).
  set(entry: PeriodicNoteCachedMetadata): boolean {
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

  clear(): void {
    this.byPath.clear();
    this.exactByPeriod.clear();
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

  // Path of the first exact match for this period, or null.
  pathForPeriod(granularity: Granularity, date: Moment): string | null {
    return this.exactByPeriod.get(periodKey(granularity, date))?.[0] ?? null;
  }

  getPeriodicNotes(
    granularity: Granularity,
    date: Moment,
    includeFinerGranularities = false
  ): PeriodicNoteCachedMetadata[] {
    const matches: PeriodicNoteCachedMetadata[] = [];
    for (const entry of this.byPath.values()) {
      if (
        (granularity === entry.granularity ||
          (includeFinerGranularities && compareGranularity(entry.granularity, granularity) <= 0)) &&
        entry.date.isSame(date, granularity)
      ) {
        matches.push(entry);
      }
    }
    return matches;
  }

  // Exact matches only, for the active note and its neighbours: a loose
  // filename guess is not a periodic note you can step from or to.
  findAdjacent(
    path: string,
    direction: "forwards" | "backwards"
  ): PeriodicNoteCachedMetadata | null {
    const current = this.byPath.get(path);
    if (!current?.matchData.exact) return null;

    const sorted = [...this.byPath.values()]
      .filter((m) => m.matchData.exact && m.granularity === current.granularity)
      .sort((a, b) => (a.canonicalDateStr < b.canonicalDateStr ? -1 : a.canonicalDateStr > b.canonicalDateStr ? 1 : 0));
    const index = sorted.findIndex((m) => m.filePath === path);
    return sorted[index + (direction === "forwards" ? 1 : -1)] ?? null;
  }

  // Nearest existing exact note strictly before `date`, regardless of gaps.
  // Loose guesses are skipped: rollover rewrites the file this returns.
  findNearestBefore(granularity: Granularity, date: Moment): PeriodicNoteCachedMetadata | null {
    let nearest: PeriodicNoteCachedMetadata | null = null;
    for (const entry of this.byPath.values()) {
      if (!entry.matchData.exact || entry.granularity !== granularity || !entry.date.isBefore(date, granularity)) continue;
      if (!nearest || entry.canonicalDateStr >= nearest.canonicalDateStr) nearest = entry;
    }
    return nearest;
  }
}
