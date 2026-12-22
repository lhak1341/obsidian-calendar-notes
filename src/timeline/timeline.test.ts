import moment from "moment";
import { writable } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_SETTINGS } from "src/settings/defaults";
import { today } from "src/today";
import type { Granularity, PeriodicNoteCachedMetadata } from "src/types";

import { createTimeline, type TimelineContent } from "./timeline";

function note(granularity: Granularity, date: string, exact = true): PeriodicNoteCachedMetadata {
  return {
    filePath: `${date}.md`,
    date: moment(date),
    granularity,
    canonicalDateStr: date,
    matchData: { matchType: exact ? "filename" : "date-prefixed", exact },
  };
}

// Closes the panes a test leaves open: they share the one clock, so a pane left
// subscribed would keep its timer from starting in the next test.
const opened: (() => void)[] = [];

// A pane whose note the test swaps, on the real clock store.
function setup(shown: PeriodicNoteCachedMetadata | null) {
  const pane = { note: shown };
  const handlers = new Set<() => void>();
  const settings = writable({ ...DEFAULT_SETTINGS, enableTimelineComplication: true });
  const timeline = createTimeline({
    note: () => pane.note,
    onChange(refresh) {
      // Its own wrapper, so a second registration would be counted.
      const handler = () => refresh();
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    settings,
    today,
  });
  const view: { content: TimelineContent | null } = { content: null };
  const open = () => {
    const close = timeline.subscribe((content) => (view.content = content));
    opened.push(close);
    return close;
  };
  const change = () => handlers.forEach((handler) => handler());
  const marked = (mark: "selected" | "today") =>
    view.content?.week.filter((day) => day[mark]).map((day) => day.date.format("YYYY-MM-DD"));
  return { pane, handlers, settings, view, open, change, marked };
}

describe("createTimeline", () => {
  // Wednesday 2026-10-14, just before midnight. Weeks start on Sunday in "en".
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 14, 23, 59, 30));
    moment.locale("en");
  });
  afterEach(() => {
    opened.splice(0).forEach((close) => close());
    vi.useRealTimers();
  });

  it("shows the label and the week around the note", () => {
    const { view, open, marked } = setup(note("day", "2026-10-13"));
    open();
    expect(view.content?.label).toBe("Yesterday");
    expect(view.content?.week.map((day) => day.date.format("DD"))).toEqual(
      ["11", "12", "13", "14", "15", "16", "17"]
    );
    expect(marked("selected")).toEqual(["2026-10-13"]);
    expect(marked("today")).toEqual(["2026-10-14"]);
  });

  it.each(["week", "month", "quarter", "year"] as const)("selects no day for a %s note", (kind) => {
    const { view, open, marked } = setup(note(kind, "2026-10-11"));
    open();
    expect(view.content?.week).toHaveLength(7);
    expect(marked("selected")).toEqual([]);
  });

  it("flags a loose guess only", () => {
    const { pane, view, open, change } = setup(note("day", "2026-10-13", false));
    open();
    expect(view.content?.looseGuess).toBe(true);
    pane.note = note("day", "2026-10-13");
    change();
    expect(view.content?.looseGuess).toBe(false);
  });

  it("follows the pane to another note, and to none", () => {
    const { pane, view, open, change } = setup(note("day", "2026-10-13"));
    open();
    pane.note = note("day", "2026-10-15");
    change();
    expect(view.content?.label).toBe("Tomorrow");
    pane.note = null;
    change();
    expect(view.content).toBeNull();
  });

  it("moves the marker and the label at midnight", () => {
    const { view, open, marked } = setup(note("day", "2026-10-14"));
    open();
    expect(view.content?.label).toBe("Today");
    vi.advanceTimersByTime(60_000);
    expect(view.content?.label).toBe("Yesterday");
    expect(marked("today")).toEqual(["2026-10-15"]);
  });

  // The settings tab edits the stored object in place.
  it("hides and shows with the setting", () => {
    const { settings, view, open } = setup(note("day", "2026-10-14"));
    open();
    const toggle = (on: boolean) =>
      settings.update((s) => {
        s.enableTimelineComplication = on;
        return s;
      });
    toggle(false);
    expect(view.content).toBeNull();
    toggle(true);
    expect(view.content?.label).toBe("Today");
  });

  it("leaves no handler or timer behind when the pane closes", () => {
    const { handlers, open } = setup(note("day", "2026-10-14"));
    for (let i = 0; i < 3; i++) {
      const close = open();
      expect(handlers.size).toBe(1);
      expect(vi.getTimerCount()).toBe(1);
      close();
    }
    expect(handlers.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
