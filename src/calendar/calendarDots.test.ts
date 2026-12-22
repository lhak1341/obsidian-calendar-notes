import moment from "moment";
import { get } from "svelte/store";
import { describe, expect, it } from "vitest";

import { periodKey } from "src/period";
import type { Granularity } from "src/types";

import { createCalendarDots, type ShownPeriod } from "./calendarDots";

const day = (date: string): ShownPeriod => ({ granularity: "day", date: moment(date) });
const week = (date: string): ShownPeriod => ({ granularity: "week", date: moment(date) });
const words = (n: number) => "word ".repeat(n);
const settle = () => new Promise((resolve) => window.setTimeout(resolve, 0));

// A vault of day notes named by date and week notes named by ISO week. Reads
// answer at once unless `hold` is set; then each waits to be settled by the test.
function setup(texts: Record<string, string> = {}, wordsPerDot = 10) {
  const notes = new Map(Object.entries(texts));
  const reads: string[] = [];
  const held: { path: string; resolve: (text: string) => void; reject: (e: Error) => void }[] = [];
  const state = { hold: false, pathOf: null as ((g: Granularity, d: moment.Moment) => string) | null };

  const dots = createCalendarDots({
    noteFor(granularity, date) {
      const path =
        state.pathOf?.(granularity, date) ??
        date.format(granularity === "week" ? "GGGG-[W]WW" : "YYYY-MM-DD");
      return notes.has(path) ? { path } : null;
    },
    readText({ path }) {
      reads.push(path);
      if (!state.hold) return Promise.resolve(notes.get(path) ?? "");
      return new Promise<string>((resolve, reject) => held.push({ path, resolve, reject }));
    },
  });
  dots.setWordsPerDot(wordsPerDot);

  const count = ({ granularity, date }: ShownPeriod) =>
    get(dots.counts)[periodKey(granularity, date)] ?? 0;
  // The notes read since the last call.
  const takeReads = () => reads.splice(0);
  return { dots, notes, held, state, count, takeReads };
}

describe("how many dots", () => {
  it.each([
    ["no note", null, 0],
    ["an empty note", "", 1],
    ["less than one dot's words", words(9), 1],
    ["words for two", words(29), 2],
    ["more words than five dots' worth", words(500), 5],
    ["Japanese, one word per character", "今日は良い天気、".repeat(3), 2],
    ["katakana", "カタカナ".repeat(5), 2],
    ["Latin letters touching Japanese", "Obsidian日本 ".repeat(7), 2],
    ["Korean, by its spaces", "안녕하세요 ".repeat(20), 2],
  ])("%s", async (_name, text, expected) => {
    const { dots, count } = setup(text === null ? {} : { "2026-12-22": text });
    dots.show([day("2026-12-22")]);
    await settle();
    expect(count(day("2026-12-22"))).toBe(expected);
  });

  it("counts a week's own note, apart from the day that opens it", async () => {
    const { dots, count } = setup({ "2026-W52": words(30), "2026-12-21": words(10) });
    dots.show([day("2026-12-21"), week("2026-12-21")]);
    await settle();
    expect(count(week("2026-12-21"))).toBe(3);
    expect(count(day("2026-12-21"))).toBe(1);
  });
});

describe("words per dot", () => {
  it("applies a new value without reading any note again", async () => {
    const { dots, count, takeReads } = setup({ "2026-12-22": words(40) });
    dots.show([day("2026-12-22")]);
    await settle();
    takeReads();

    dots.setWordsPerDot(20);
    expect(count(day("2026-12-22"))).toBe(2);
    await settle();
    expect(takeReads()).toEqual([]);
  });

  it("reads nothing while it is 0, and catches up when it is raised", async () => {
    const { dots, count, takeReads } = setup({ "2026-12-22": words(20) }, 0);
    dots.show([day("2026-12-22")]);
    await settle();
    expect(takeReads()).toEqual([]);
    expect(count(day("2026-12-22"))).toBe(0);

    dots.setWordsPerDot(10);
    await settle();
    expect(count(day("2026-12-22"))).toBe(2);
  });

  it("hides dots already shown when it becomes 0", async () => {
    const { dots, count } = setup({ "2026-12-22": words(20) });
    dots.show([day("2026-12-22")]);
    await settle();
    dots.setWordsPerDot(0);
    expect(count(day("2026-12-22"))).toBe(0);
  });
});

describe("which notes are read", () => {
  const two = { "2026-12-21": words(10), "2026-12-22": words(10) };
  const both = [day("2026-12-21"), day("2026-12-22")];

  it("reads only the edited note", async () => {
    const { dots, notes, count, takeReads } = setup(two);
    dots.show(both);
    await settle();
    takeReads();

    notes.set("2026-12-22", words(30));
    dots.notesChanged(["2026-12-22", "elsewhere"]);
    await settle();
    expect(takeReads()).toEqual(["2026-12-22"]);
    expect(count(day("2026-12-22"))).toBe(3);
  });

  it("reads nothing when the same periods are shown again or the index is rebuilt", async () => {
    const { dots, takeReads } = setup(two);
    dots.show(both);
    await settle();
    takeReads();

    dots.show(both);
    dots.notesChanged(null);
    await settle();
    expect(takeReads()).toEqual([]);
  });

  it("follows a period's note as it appears, moves and goes", async () => {
    const { dots, notes, state, count } = setup();
    const shown = day("2026-12-22");
    dots.show([shown]);
    await settle();
    expect(count(shown)).toBe(0);

    notes.set("2026-12-22", words(20));
    dots.notesChanged(["2026-12-22"]);
    await settle();
    expect(count(shown)).toBe(2);

    // Only a rebuild tells: the note for this day is now another file.
    notes.set("daily/2026-12-22", words(30));
    state.pathOf = (_g, date) => date.format("[daily/]YYYY-MM-DD");
    dots.notesChanged(null);
    await settle();
    expect(count(shown)).toBe(3);

    notes.delete("daily/2026-12-22");
    dots.notesChanged(["daily/2026-12-22"]);
    expect(count(shown)).toBe(0);
  });

  it("forgets a period that leaves the screen and reads it again on return", async () => {
    const { dots, notes, count } = setup(two);
    dots.show(both);
    await settle();

    dots.show([both[0]]);
    expect(count(both[1])).toBe(0);
    // An edit nobody is told about: the period is off screen.
    notes.set("2026-12-22", words(40));

    dots.show(both);
    await settle();
    expect(count(both[1])).toBe(4);
  });

  it("looks a known period up by the date it was last shown with", async () => {
    const { dots, state, notes, count } = setup({ "Dezember 22": words(30) });
    const inGerman = { granularity: "day" as const, date: moment("2026-12-22").locale("de") };
    state.pathOf = (_g, date) => (date.locale() === "de" ? "Dezember 22" : "December 22");
    notes.set("December 22", words(10));

    dots.show([day("2026-12-22")]);
    await settle();
    expect(count(day("2026-12-22"))).toBe(1);
    dots.show([inGerman]);
    await settle();
    expect(count(day("2026-12-22"))).toBe(3);
  });
});

describe("slow and failed reads", () => {
  it("keeps the newest read when an older one finishes last", async () => {
    const { dots, held, state, count } = setup({ "2026-12-22": "" });
    state.hold = true;
    dots.show([day("2026-12-22")]);
    dots.notesChanged(["2026-12-22"]);
    expect(held).toHaveLength(2);

    held[1].resolve(words(30));
    await settle();
    held[0].resolve(words(10));
    await settle();
    expect(count(day("2026-12-22"))).toBe(3);
  });

  it("ignores a read that finishes after the note is gone", async () => {
    const { dots, notes, held, state, count } = setup({ "2026-12-22": "" });
    state.hold = true;
    dots.show([day("2026-12-22")]);
    notes.clear();
    dots.notesChanged(["2026-12-22"]);

    held[0].resolve(words(30));
    await settle();
    expect(count(day("2026-12-22"))).toBe(0);
  });

  it("a failed read leaves the other notes' dots alone", async () => {
    const { dots, held, state, count } = setup({ "2026-12-21": "", "2026-12-22": "" });
    state.hold = true;
    dots.show([day("2026-12-21"), day("2026-12-22")]);
    held[0].reject(new Error("gone"));
    held[1].resolve(words(20));
    await settle();
    expect(count(day("2026-12-22"))).toBe(2);
  });

  it("a failed read keeps the old dots and is tried again at the next change", async () => {
    const { dots, notes, held, state, count } = setup({ "2026-12-22": words(20) });
    dots.show([day("2026-12-22")]);
    await settle();

    notes.set("2026-12-22", words(40));
    state.hold = true;
    dots.notesChanged(["2026-12-22"]);
    held[0].reject(new Error("busy"));
    await settle();
    expect(count(day("2026-12-22"))).toBe(2);

    state.hold = false;
    dots.notesChanged(["another note"]);
    await settle();
    expect(count(day("2026-12-22"))).toBe(4);
  });
});
