import moment from "moment";
import { afterEach, describe, expect, it } from "vitest";

import type { MatchInput } from "./cacheDecision";
import { PeriodicNoteIndex } from "./periodicNoteIndex";
import { DEFAULT_PERIODIC_CONFIG, DEFAULT_SETTINGS } from "./settings/defaults";
import type { ISettings, PeriodicConfig, PeriodicNoteCachedMetadata } from "./types";

const SUNDAY = { dow: 0, doy: 6 };
const MONDAY = { dow: 1, doy: 4 };
const weekStartsOn = (week: { dow: number; doy: number }) => moment.updateLocale("en", { week });

afterEach(() => {
  moment.locale("en");
  weekStartsOn(SUNDAY); // moment's own "en"
});

const on = (overrides: Partial<PeriodicConfig> = {}): PeriodicConfig => ({
  ...DEFAULT_PERIODIC_CONFIG,
  enabled: true,
  ...overrides,
});

const settingsWith = (overrides: Partial<ISettings> = {}): ISettings => ({
  ...DEFAULT_SETTINGS,
  day: on(),
  ...overrides,
});

function note(path: string, overrides: Partial<MatchInput> = {}): MatchInput {
  const name = path.split("/").pop() ?? path;
  const dot = name.lastIndexOf(".");
  return {
    path,
    basename: name.slice(0, dot),
    extension: name.slice(dot + 1),
    size: 5,
    frontmatter: {},
    ...overrides,
  };
}

function indexOf(paths: string[], settings = settingsWith()): PeriodicNoteIndex {
  const index = new PeriodicNoteIndex(() => settings);
  index.rebuild(paths.map((path) => note(path)));
  return index;
}

function found(index: PeriodicNoteIndex, path: string): PeriodicNoteCachedMetadata {
  const entry = index.find(path);
  if (!entry) throw new Error(`not indexed: ${path}`);
  return entry;
}

describe("the period's note", () => {
  it("is the exact match, for any time in the period", () => {
    const index = indexOf(["2024-01-15.md"]);

    expect(index.pathForPeriod("day", moment("2024-01-15T13:00:00"))).toBe("2024-01-15.md");
    expect(index.pathForPeriod("day", moment("2024-01-16"))).toBeNull();
  });

  it("is never a loose match", () => {
    const index = indexOf(["2024-01-15 Meeting.md"]);

    expect(index.pathForPeriod("day", moment("2024-01-15"))).toBeNull();
    expect(index.find("2024-01-15 Meeting.md")?.match).toBe("loose guess");
  });

  it("is, among duplicates, the one at the path the plugin would create", () => {
    // By path order alone the other one comes first.
    const settings = settingsWith({ day: on({ folder: "/Daily/", format: "YYYY/YYYY-MM-DD" }) });
    const index = indexOf(["Daily/0/2024-01-15.md", "Daily/2024/2024-01-15.md"], settings);

    expect(index.pathForPeriod("day", moment("2024-01-15"))).toBe("Daily/2024/2024-01-15.md");
  });

  it("is not another year's, when only the folder names the year", () => {
    const settings = settingsWith({ month: on({ format: "YYYY/MM" }) });
    const index = indexOf(["2023/01.md"], settings);
    const january = (year: number) => index.pathForPeriod("month", moment([year, 0, 1]));

    expect(january(moment().year())).toBeNull();
    expect(january(2023)).toBe("2023/01.md");
  });

  it("is found at the vault root too, where the plugin's path has no folder", () => {
    const index = indexOf(["0/2024-01-15.md", "2024-01-15.md"]);
    expect(index.pathForPeriod("day", moment("2024-01-15"))).toBe("2024-01-15.md");
  });

  it("is the first duplicate by path when none is where the plugin would create it", () => {
    const index = indexOf(["b/2024-01-15.md", "a/2024-01-15.md"]);
    expect(index.pathForPeriod("day", moment("2024-01-15"))).toBe("a/2024-01-15.md");
  });

  it("falls to another note when the chosen one is removed", () => {
    const index = indexOf(["2024-01-15.md", "b/2024-01-15.md"]);

    expect(index.remove("2024-01-15.md")).toBe(true);
    expect(index.pathForPeriod("day", moment("2024-01-15"))).toBe("b/2024-01-15.md");
  });
});

describe("what belongs", () => {
  const settings = settingsWith({
    day: on({ folder: "Daily" }),
    week: on({ folder: "Weekly" }),
  });

  it.each(["rebuild", "create", "rename", "metadata"] as const)(
    "takes a loose guess only from its own granularity's folder, on %s",
    (how) => {
      const index = new PeriodicNoteIndex(() => settings);
      const files = ["Daily/2026-03-04 a.md", "Weekly/2026-03-04 b.md", "Meetings/2026-03-04 c.md"].map(
        (path) => note(path)
      );
      if (how === "rebuild") index.rebuild(files);
      else for (const file of files) index.update(file, how);

      expect(index.relatedNotes("day", moment("2026-03-04")).map((m) => m.filePath)).toEqual([
        "Daily/2026-03-04 a.md",
      ]);
    }
  );

  it("does not take a loose guess for a disabled granularity", () => {
    const index = indexOf(["2026-03 plan.md"]);
    expect(index.find("2026-03 plan.md")).toBeNull();
  });

  it("drops a note that moves out of the folder", () => {
    const index = indexOf(["Daily/2026-03-04.md"], settings);
    expect(index.update(note("Daily/2026-03-04.md", { basename: "todo" }), "rename").changed).toBe(true);
    expect(index.size()).toBe(0);
  });

  it("drops a note on its next event once every granularity is off", () => {
    let current = settings;
    const index = new PeriodicNoteIndex(() => current);
    index.rebuild([note("Daily/2026-03-04.md")]);
    current = settingsWith({ day: on({ folder: "Daily", enabled: false }) });

    expect(index.update(note("Daily/2026-03-04.md"), "metadata")).toEqual({ changed: true, seed: null });
    expect(index.size()).toBe(0);
  });
});

describe("history", () => {
  it("gives the same answers whatever order and events the files came in", () => {
    const settings = settingsWith({ day: on({ folder: "Daily" }) });
    const paths = [
      "Daily/2026-03-03.md",
      "Daily/2026-03-04 notes.md",
      "Daily/2026-03-04.md",
      "Daily/Archive/2026-03-03.md",
      "Daily/Archive/2026-03-04.md",
      "Daily/x/2026-03-06.md",
      "Daily/y/2026-03-06.md",
      "Elsewhere/2026-03-04 notes.md",
    ];
    const answers = (index: PeriodicNoteIndex) => ({
      size: index.size(),
      day3: index.pathForPeriod("day", moment("2026-03-03")),
      day6: index.pathForPeriod("day", moment("2026-03-06")),
      related: index.relatedNotes("day", moment("2026-03-04")).map((m) => m.filePath),
      before: index.findNearestBefore("day", moment("2026-03-04"))?.filePath,
      after: index.findAdjacent(found(index, "Daily/2026-03-04.md"), "forwards")?.filePath,
    });

    const viaEvents = (order: string[], reason: "create" | "rename") => {
      const index = new PeriodicNoteIndex(() => settings);
      for (const path of order) index.update(note(path), reason);
      return answers(index);
    };
    const expected = {
      size: 7,
      day3: "Daily/2026-03-03.md",
      day6: "Daily/x/2026-03-06.md",
      related: ["Daily/2026-03-04 notes.md", "Daily/Archive/2026-03-04.md"],
      before: "Daily/2026-03-03.md",
      after: "Daily/x/2026-03-06.md",
    };
    const reversed = [...paths].reverse();

    expect(answers(indexOf(paths, settings))).toEqual(expected);
    expect(answers(indexOf(reversed, settings))).toEqual(expected);
    expect(viaEvents(paths, "create")).toEqual(expected);
    expect(viaEvents(reversed, "rename")).toEqual(expected);
  });
});

describe("isStale", () => {
  it("has nothing to refresh before the first rebuild", () => {
    expect(new PeriodicNoteIndex(() => settingsWith()).isStale()).toBe(false);
  });

  it("is false after a rebuild, and for settings no answer depends on", () => {
    const settings = settingsWith();
    const index = indexOf([], settings);
    expect(index.isStale()).toBe(false);

    settings.rolloverHeading = "# Other";
    settings.day!.templatePath = "t.md";
    expect(index.isStale()).toBe(false);
  });

  it.each<[string, Partial<PeriodicConfig>]>([
    ["enabled", { enabled: false }],
    ["format", { format: "YYMMDD" }],
    ["folder", { folder: "Daily" }],
  ])("sees an in-place edit of %s, as the settings UI makes, until rebuilt", (_, change) => {
    const settings = settingsWith();
    const index = indexOf([], settings);

    Object.assign(settings.day!, change);
    expect(index.isStale()).toBe(true);
    index.rebuild([]);
    expect(index.isStale()).toBe(false);
  });

  it("sees a change of locale that keeps the week rules", () => {
    moment.defineLocale("x-test", { parentLocale: "en" });
    moment.locale("en");
    const index = indexOf([]);

    moment.locale("x-test");
    expect(index.isStale()).toBe(true);
    moment.locale("en");
    moment.defineLocale("x-test", null);
  });

  it.each([
    ["first day of the week", { dow: 1, doy: 6 }],
    ["first week of the year", { dow: 0, doy: 4 }],
  ])("sees a change of the %s", (_, week) => {
    const index = indexOf([]);
    weekStartsOn(week);
    expect(index.isStale()).toBe(true);
  });

  it("finds a week note again once rebuilt after the week start changes", () => {
    const settings = settingsWith({ week: on({ format: "GGGG-[W]WW" }) });
    const files = [note("2026-W10.md")];
    const index = new PeriodicNoteIndex(() => settings);
    const thatWeek = () => index.pathForPeriod("week", moment("2026-03-04"));
    index.rebuild(files);
    expect(thatWeek()).toBe("2026-W10.md");

    weekStartsOn(MONDAY);
    expect(thatWeek()).toBeNull();
    index.rebuild(files);
    expect(thatWeek()).toBe("2026-W10.md");
  });
});

describe("update", () => {
  it("reports a change only when the entry differs", () => {
    const index = indexOf([]);
    const update = (frontmatter: MatchInput["frontmatter"] = {}) =>
      index.update(note("2024-01-15.md", { frontmatter }), "metadata").changed;

    expect(update()).toBe(true);
    expect(update()).toBe(false);
    expect(update({ day: "2024-01-15" })).toBe(true);
    expect(update({ day: "2024-01-16" })).toBe(true);
    expect(index.pathForPeriod("day", moment("2024-01-15"))).toBeNull();
    expect(index.pathForPeriod("day", moment("2024-01-16"))).toBe("2024-01-15.md");
  });

  it("ignores a file that neither matches nor was indexed, and anything but markdown", () => {
    const index = indexOf([]);
    expect(index.update(note("notes.md"), "create")).toEqual({ changed: false, seed: null });
    expect(index.update(note("2024-01-15.png"), "create")).toEqual({ changed: false, seed: null });
  });

  it("asks to seed a blank strict note on create, even when already indexed", () => {
    const index = indexOf(["2024-01-15.md"]);
    const { changed, seed } = index.update(note("2024-01-15.md", { size: 0 }), "create");

    expect(changed).toBe(false);
    expect(seed?.filePath).toBe("2024-01-15.md");
  });

  it("never asks to seed on rename or metadata, or a non-empty or loose file", () => {
    const seedOf = (path: string, size: number, reason: "create" | "rename" | "metadata") =>
      indexOf([]).update(note(path, { size }), reason).seed;

    expect(seedOf("2024-01-15.md", 0, "rename")).toBeNull();
    expect(seedOf("2024-01-15.md", 0, "metadata")).toBeNull();
    expect(seedOf("2024-01-15.md", 5, "create")).toBeNull();
    expect(seedOf("2024-01-15 Meeting.md", 0, "create")).toBeNull();
  });
});

describe("removal", () => {
  it("forgets a removed note everywhere", () => {
    const index = indexOf(["2024-01-15.md"]);

    expect(index.remove("2024-01-15.md")).toBe(true);
    expect(index.remove("2024-01-15.md")).toBe(false);
    expect(index.pathForPeriod("day", moment("2024-01-15"))).toBeNull();
    expect(index.find("2024-01-15.md")).toBeNull();
    expect(index.size()).toBe(0);
  });

  it("removes every note under a deleted folder, and only those", () => {
    const index = indexOf(["daily/2024-01-15.md", "daily/2024-01-16.md", "daily-old/2024-01-17.md"]);

    expect(index.removeUnder("daily").sort()).toEqual(["daily/2024-01-15.md", "daily/2024-01-16.md"]);
    expect(index.size()).toBe(1);
    expect(index.find("daily-old/2024-01-17.md")).not.toBeNull();
  });
});

describe("neighbours", () => {
  it("findNearestBefore skips removed notes and gaps", () => {
    const index = indexOf(["2024-01-10.md", "2024-01-12.md", "2024-01-20.md"]);
    index.remove("2024-01-12.md");

    expect(index.findNearestBefore("day", moment("2024-01-15"))?.filePath).toBe("2024-01-10.md");
    expect(index.findNearestBefore("day", moment("2024-01-10"))).toBeNull();
  });

  it("findAdjacent walks notes of one granularity in date order", () => {
    const index = indexOf(
      ["2024-01-20.md", "2024-01-10.md", "2024-01-12.md", "2024-W03.md"],
      settingsWith({ week: on() })
    );

    expect(index.findAdjacent(found(index, "2024-01-12.md"), "forwards")?.filePath).toBe("2024-01-20.md");
    expect(index.findAdjacent(found(index, "2024-01-12.md"), "backwards")?.filePath).toBe("2024-01-10.md");
    expect(index.findAdjacent(found(index, "2024-01-10.md"), "backwards")).toBeNull();
  });

  it("findAdjacent steps between periods, from a duplicate and never to one", () => {
    const index = indexOf(["2024-01-10.md", "a/2024-01-10.md", "a/2024-01-12.md", "2024-01-12.md"]);

    expect(index.findAdjacent(found(index, "a/2024-01-10.md"), "forwards")?.filePath).toBe("2024-01-12.md");
    expect(index.findAdjacent(found(index, "a/2024-01-12.md"), "backwards")?.filePath).toBe("2024-01-10.md");
    expect(index.findAdjacent(found(index, "2024-01-12.md"), "forwards")).toBeNull();
  });

  it("rolls over from the same duplicate the calendar opens", () => {
    const index = indexOf(["a/2024-01-10.md", "2024-01-10.md", "b/2024-01-10.md"]);

    const opened = index.pathForPeriod("day", moment("2024-01-10"));
    expect(opened).toBe("2024-01-10.md");
    expect(index.findNearestBefore("day", moment("2024-01-11"))?.filePath).toBe(opened);
  });

  it("never steps to, or rolls over from, a loose guess", () => {
    const loose = "2024-01-12 Meeting.md";
    const index = indexOf(["2024-01-10.md", loose, "2024-01-20.md"]);

    expect(index.findNearestBefore("day", moment("2024-01-15"))?.filePath).toBe("2024-01-10.md");
    expect(index.findAdjacent(found(index, "2024-01-10.md"), "forwards")?.filePath).toBe("2024-01-20.md");
  });

  it("steps from a loose guess as from its period, skipping that period's own note", () => {
    const loose = "2024-01-12 Meeting.md";
    const index = indexOf(["2024-01-10.md", loose, "2024-01-12.md", "2024-01-20.md"]);

    expect(index.findAdjacent(found(index, loose), "forwards")?.filePath).toBe("2024-01-20.md");
    expect(index.findAdjacent(found(index, loose), "backwards")?.filePath).toBe("2024-01-10.md");
  });
});

describe("related notes", () => {
  const settings = settingsWith({ week: on(), month: on() });
  const paths = (index: PeriodicNoteIndex, granularity: "day" | "week" | "month", finer?: boolean) =>
    index.relatedNotes(granularity, moment("2024-01-15"), { finer }).map((m) => m.filePath);

  it("are the loose guesses and duplicates, not the period's note", () => {
    const index = indexOf(["2024-01-15.md", "b/2024-01-15.md", "2024-01-15 Meeting.md", "2024-01-16.md"]);

    expect(paths(index, "day")).toEqual(["2024-01-15 Meeting.md", "b/2024-01-15.md"]);
  });

  it("add the notes of shorter periods inside it only when asked", () => {
    const index = indexOf(
      ["2024-01-15.md", "2024-01-16 Meeting.md", "2024-01-23.md", "2024-W03.md", "b/2024-W03.md", "2024-01.md"],
      settings
    );

    expect(paths(index, "week")).toEqual(["b/2024-W03.md"]);
    expect(paths(index, "week", true)).toEqual(["2024-01-15.md", "2024-01-16 Meeting.md", "b/2024-W03.md"]);
  });
});
