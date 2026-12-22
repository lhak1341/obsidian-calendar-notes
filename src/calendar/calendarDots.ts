import type { Moment } from "moment";
import { writable, type Readable } from "svelte/store";

import { periodKey } from "src/period";
import type { Granularity } from "src/types";

const MAX_DOTS = 5;

// Chinese and Japanese put no spaces between words, so each of their characters
// counts as one. Any other run of letters and digits is a word ("42nd" is one).
const WORD =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}])+/gu;

function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

export interface ShownPeriod {
  granularity: Granularity;
  date: Moment;
}

export interface CalendarDotsPorts<Note extends { path: string }> {
  noteFor(granularity: Granularity, date: Moment): Note | null;
  readText(note: Note): Promise<string>;
}

export interface CalendarDots {
  // How many dots each period on screen has, by `periodKey`. No entry means none.
  counts: Readable<Record<string, number>>;
  // These periods, and no others, are on screen now.
  show(periods: ShownPeriod[]): void;
  // Notes at these paths were edited, created, deleted or moved. null: the note
  // index was rebuilt, so any period may have a different note.
  notesChanged(paths: string[] | null): void;
  // 0 hides the dots, and is the value until this is first called.
  setWordsPerDot(wordsPerDot: number): void;
}

interface Cell extends ShownPeriod {
  // The note the words were counted in, or are being counted in.
  path: string | null;
  // null until the note has been read, and while there is no note.
  words: number | null;
  // Nothing has read the note since it last changed.
  unread: boolean;
  // Identifies the newest read. Reads can finish out of order, and only the
  // newest one may set `words`.
  read: symbol | null;
}

// Keeps the dots of the periods on screen up to date, rereading a note only when
// its text or its place may have changed. A period that leaves the screen is
// forgotten, so changes to notes nobody is looking at cost nothing.
export function createCalendarDots<Note extends { path: string }>(
  ports: CalendarDotsPorts<Note>
): CalendarDots {
  const counts = writable<Record<string, number>>({});
  let cells = new Map<string, Cell>();
  let wordsPerDot = 0;

  // A note always gets a dot, however short it is.
  function dotsFor(words: number): number {
    return Math.min(Math.max(Math.floor(words / wordsPerDot), 1), MAX_DOTS);
  }

  function publish(): void {
    const next: Record<string, number> = {};
    if (wordsPerDot > 0) {
      for (const [key, { words }] of cells) if (words !== null) next[key] = dotsFor(words);
    }
    counts.set(next);
  }

  async function read(cell: Cell, note: Note): Promise<void> {
    const token = Symbol();
    cell.read = token;
    cell.unread = false;
    try {
      const words = countWords(await ports.readText(note));
      if (cell.read === token) cell.words = words;
    } catch {
      // Most likely deleted while being read. Keeps the old dots until something
      // checks this cell again.
      if (cell.read === token) cell.unread = true;
    }
  }

  // Looks up every cell's note again and reads those that need it.
  function check(changed: ReadonlySet<string>): void {
    const reads: Promise<void>[] = [];
    for (const cell of cells.values()) {
      const note = ports.noteFor(cell.granularity, cell.date);
      const path = note?.path ?? null;
      if (path !== cell.path || (path !== null && changed.has(path))) cell.unread = true;
      cell.path = path;
      if (!note) {
        cell.words = null;
        cell.read = null;
        cell.unread = false;
      } else if (cell.unread && wordsPerDot > 0) {
        reads.push(read(cell, note));
      }
    }
    publish();
    // Once for the whole batch, so a month's dots appear together.
    if (reads.length) void Promise.all(reads).then(publish);
  }

  return {
    counts: { subscribe: counts.subscribe },
    show(periods) {
      const next = new Map<string, Cell>();
      for (const { granularity, date } of periods) {
        const key = periodKey(granularity, date);
        const known = cells.get(key);
        // The new date, even for a known period: a moment keeps the locale it
        // was made with, and a note's path is formatted from it.
        if (known) known.date = date;
        next.set(key, known ?? { granularity, date, path: null, words: null, unread: false, read: null });
      }
      cells = next;
      check(new Set());
    },
    notesChanged(paths) {
      check(new Set(paths));
    },
    setWordsPerDot(value) {
      if (value === wordsPerDot) return;
      wordsPerDot = value;
      check(new Set());
    },
  };
}
