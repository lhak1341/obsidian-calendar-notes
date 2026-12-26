import moment from "moment";
import type { TFile } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNoteCreation, type NoteCreationPorts } from "./noteCreation";
import { PeriodicNoteIndex } from "./periodicNoteIndex";
import { DEFAULT_PERIODIC_CONFIG, DEFAULT_SETTINGS } from "./settings/defaults";
import type { Granularity, ISettings, PeriodicConfig } from "./types";

const TODAY = "2026-07-05";
const YESTERDAY = "2026-07-04.md";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 6, 5, 13, 45));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

const fakeFile = (path: string): TFile => ({ path }) as never;

function makePorts(overrides: Partial<NoteCreationPorts> = {}) {
  return {
    findExisting: vi.fn().mockReturnValue(null),
    resolvePath: vi.fn((folder: string, filename: string) =>
      folder ? `${folder}/${filename}.md` : `${filename}.md`
    ),
    findFile: vi.fn().mockReturnValue(null),
    readTemplate: vi.fn().mockResolvedValue(""),
    createNote: vi.fn(async (path: string, _contents: string) => fakeFile(path)),
    seedIfEmpty: vi.fn().mockResolvedValue(true),
    findNearestBeforePath: vi.fn().mockReturnValue(null),
    readSource: vi.fn().mockResolvedValue(null),
    updateSource: vi.fn().mockResolvedValue(undefined),
    notify: vi.fn(),
    ...overrides,
  } satisfies NoteCreationPorts;
}

interface SetupOpts {
  granularity?: Granularity;
  config?: Partial<PeriodicConfig>;
  settings?: Partial<ISettings>;
}

function setup(ports: NoteCreationPorts, opts: SetupOpts = {}) {
  const { granularity = "day", config, settings } = opts;
  return createNoteCreation(ports, () => ({
    ...DEFAULT_SETTINGS,
    [granularity]: { ...DEFAULT_PERIODIC_CONFIG, enabled: true, templatePath: "T.md", ...config },
    ...settings,
  }));
}

const ROLLOVER = { settings: { rolloverUnfinishedTasks: true, rolloverHeading: "# Plan" } };

// Ports over a source note that can change under the module's feet.
function portsWithSource(initial: string, overrides: Partial<NoteCreationPorts> = {}) {
  const source = { text: initial };
  const ports = makePorts({
    findNearestBeforePath: vi.fn().mockReturnValue(YESTERDAY),
    readSource: vi.fn(async () => source.text),
    updateSource: vi.fn(async (_path: string, update: (current: string) => string) => {
      source.text = update(source.text);
    }),
    readTemplate: vi.fn().mockResolvedValue("# Plan\n"),
    ...overrides,
  });
  return { ports, source };
}

const createdContents = (ports: NoteCreationPorts) => vi.mocked(ports.createNote).mock.calls[0][1];
const seededContents = (ports: NoteCreationPorts) => vi.mocked(ports.seedIfEmpty).mock.calls[0][1];

describe("getOrCreate", () => {
  it("returns the indexed note without creating one", async () => {
    const existing = fakeFile("elsewhere.md");
    const ports = makePorts({ findExisting: vi.fn().mockReturnValue(existing) });

    expect(await setup(ports).getOrCreate("day", moment(TODAY))).toBe(existing);
    expect(ports.createNote).not.toHaveBeenCalled();
  });

  it("returns a file that is on disk but not indexed, untouched", async () => {
    const onDisk = fakeFile("2026-07-05.md");
    const { ports } = portsWithSource("# Plan\n- [ ] Carry me", {
      findFile: vi.fn((path: string) => (path === onDisk.path ? onDisk : null)),
    });

    expect(await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY))).toBe(onDisk);
    expect(ports.createNote).not.toHaveBeenCalled();
    expect(ports.seedIfEmpty).not.toHaveBeenCalled();
    expect(ports.updateSource).not.toHaveBeenCalled();
  });

  it("creates the note from its template, at the path its settings give", async () => {
    const ports = makePorts({ readTemplate: vi.fn().mockResolvedValue("hello {{title}}") });
    const creation = setup(ports, { config: { folder: "Daily", templatePath: "Tpl/Day.md" } });

    const file = await creation.getOrCreate("day", moment(TODAY));

    expect(ports.readTemplate).toHaveBeenCalledWith("Tpl/Day.md");
    expect(ports.createNote).toHaveBeenCalledWith("Daily/2026-07-05.md", "hello 2026-07-05");
    expect(file).toEqual({ path: "Daily/2026-07-05.md" });
    expect(ports.notify).not.toHaveBeenCalled();
  });

  it("reads the settings at the time of the request", async () => {
    const ports = makePorts();
    let folder = "Old";
    const creation = createNoteCreation(ports, () => ({
      ...DEFAULT_SETTINGS,
      day: { ...DEFAULT_PERIODIC_CONFIG, folder },
    }));
    folder = "New";

    await creation.getOrCreate("day", moment(TODAY));

    expect(ports.createNote).toHaveBeenCalledWith("New/2026-07-05.md", "");
  });

  // Sunday 5 July 2026 is the last day of ISO week 27, and opens a locale week.
  it("gives a week one name and date, whichever of its days was asked for", async () => {
    const ports = makePorts({ readTemplate: vi.fn().mockResolvedValue("{{date}}") });
    const creation = setup(ports, { granularity: "week", config: { format: "GGGG-[W]WW" } });

    await creation.getOrCreate("week", moment("2026-07-05"));
    await creation.getOrCreate("week", moment("2026-07-08"));

    expect(vi.mocked(ports.createNote).mock.calls).toEqual([
      ["2026-W28.md", "2026-W28"],
      ["2026-W28.md", "2026-W28"],
    ]);
  });

  it("does not mutate the caller's date", async () => {
    const ports = makePorts({ readTemplate: vi.fn().mockResolvedValue("{{monday:YYYY-MM-DD}}") });
    const date = moment(TODAY); // a Sunday

    await setup(ports, { granularity: "week" }).getOrCreate("week", date);

    expect(date.format("YYYY-MM-DD")).toBe(TODAY);
  });

  it("joins a creation of the same note that is under way, then forgets it", async () => {
    let finish!: (file: TFile) => void;
    const created = fakeFile("2026-07-05.md");
    const ports = makePorts({
      createNote: vi.fn(() => new Promise<TFile>((resolve) => (finish = resolve))),
    });
    const creation = setup(ports, { config: { templatePath: "" } });

    const first = creation.getOrCreate("day", moment(TODAY));
    const second = creation.getOrCreate("day", moment(`${TODAY} 18:00`));
    await vi.waitFor(() => expect(ports.createNote).toHaveBeenCalled());
    await Promise.resolve();
    const calls = vi.mocked(ports.createNote).mock.calls.length;
    finish(created);

    expect(calls).toBe(1);
    expect(await first).toBe(created);
    expect(await second).toBe(created);

    void creation.getOrCreate("day", moment(TODAY));
    await vi.waitFor(() => expect(ports.createNote).toHaveBeenCalledTimes(2));
  });

  it("tells the user once and returns null when the note can't be created", async () => {
    const ports = makePorts({ createNote: vi.fn().mockRejectedValue(new Error("disk")) });

    const creation = setup(ports, { config: { format: "YYYY/MM/DD" } });

    expect(await creation.getOrCreate("day", moment(TODAY))).toBeNull();
    expect(vi.mocked(ports.notify).mock.calls).toEqual([["could not create 2026/07/05"]]);
  });
});

describe("seed", () => {
  const file = { path: "07-05.md", basename: "07-05" };
  const match = () => ({ granularity: "day" as const, date: moment(TODAY) });

  it("writes the rendered template into the existing file", async () => {
    const ports = makePorts({ readTemplate: vi.fn().mockResolvedValue("hello {{title}}") });

    expect(await setup(ports).seed(file, match())).toBe(true);
    expect(ports.seedIfEmpty).toHaveBeenCalledWith("07-05.md", "hello 07-05");
    expect(ports.createNote).not.toHaveBeenCalled();
  });

  it("rolls unfinished tasks in, then strips the source", async () => {
    const { ports, source } = portsWithSource("# Plan\n- [ ] Carry me\n- [x] Done");

    await setup(ports, ROLLOVER).seed(file, match());

    expect(seededContents(ports)).toContain("- [ ] Carry me");
    expect(source.text).toBe("# Plan\n- [x] Done");
  });

  it("leaves the source untouched when the file was no longer empty", async () => {
    const { ports } = portsWithSource("# Plan\n- [ ] Carry me", {
      seedIfEmpty: vi.fn().mockResolvedValue(false),
    });

    expect(await setup(ports, ROLLOVER).seed(file, match())).toBe(false);
    expect(ports.updateSource).not.toHaveBeenCalled();
  });

  it("does not mutate the match's date", async () => {
    const ports = makePorts({ readTemplate: vi.fn().mockResolvedValue("{{monday:YYYY-MM-DD}}") });
    const date = moment(TODAY);

    await setup(ports, { granularity: "week" }).seed(file, { granularity: "week", date });

    expect(date.format("YYYY-MM-DD")).toBe(TODAY);
  });

  it("ignores the plugin's own file while it is being created", async () => {
    const seeded: Promise<boolean>[] = [];
    const ports: NoteCreationPorts = makePorts({
      createNote: vi.fn(async (path: string) => {
        // Obsidian announces the new, empty file before create() resolves.
        seeded.push(creation.seed({ path, basename: "2026-07-05" }, match()));
        return fakeFile(path);
      }),
    });
    const creation = setup(ports);

    await creation.getOrCreate("day", moment(TODAY));

    expect(await Promise.all(seeded)).toEqual([false]);
    expect(ports.seedIfEmpty).not.toHaveBeenCalled();
  });

  it("tells the user once, and does not reject, when the write fails", async () => {
    const ports = makePorts({ seedIfEmpty: vi.fn().mockRejectedValue(new Error("disk")) });

    expect(await setup(ports).seed(file, match())).toBe(false);
    expect(vi.mocked(ports.notify).mock.calls).toEqual([["could not apply the template to 07-05"]]);
  });
});

describe("title and date", () => {
  it("render the same whether a nested note is created or seeded", async () => {
    const ports = makePorts({ readTemplate: vi.fn().mockResolvedValue("{{title}} {{date}}") });
    const creation = setup(ports, { config: { format: "YYYY/MM/DD" } });

    await creation.getOrCreate("day", moment(TODAY));
    await creation.seed(
      { path: "2026/07/05.md", basename: "05" },
      { granularity: "day", date: moment(TODAY) }
    );

    expect(createdContents(ports)).toBe("05 2026/07/05");
    expect(seededContents(ports)).toBe("05 2026/07/05");
  });
});

describe("templates", () => {
  const missing = 'could not read the template "T.md", so the note starts without it';

  it.each([
    ["missing", () => vi.fn().mockResolvedValue(null)],
    ["unreadable", () => vi.fn().mockRejectedValue(new Error("io"))],
  ])("creates the note when its template is %s, tasks included, with one notice", async (_, read) => {
    const { ports } = portsWithSource("# Plan\n- [ ] Carry me", { readTemplate: read() });

    const file = await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY));

    expect(file).not.toBeNull();
    expect(createdContents(ports)).toContain("- [ ] Carry me");
    expect(vi.mocked(ports.notify).mock.calls).toEqual([[missing]]);
  });

  it.each(["", "/", undefined])("stays silent when no template is set (%j)", async (templatePath) => {
    const ports = makePorts({ readTemplate: vi.fn().mockResolvedValue(null) });

    await setup(ports, { config: { templatePath } }).getOrCreate("day", moment(TODAY));

    expect(ports.createNote).toHaveBeenCalledWith("2026-07-05.md", "");
    expect(ports.notify).not.toHaveBeenCalled();
  });
});

describe("rollover", () => {
  it("copies unfinished tasks into today's note, then strips them from the source", async () => {
    const calls: string[] = [];
    const { ports, source } = portsWithSource("# Plan\n- [ ] Carry me\n- [x] Done");
    vi.mocked(ports.createNote).mockImplementation(async (path) => {
      calls.push(`create, source still has it: ${source.text.includes("Carry me")}`);
      return fakeFile(path);
    });

    await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY));

    expect(calls).toEqual(["create, source still has it: true"]);
    expect(createdContents(ports)).toContain("- [ ] Carry me");
    expect(ports.updateSource).toHaveBeenCalledWith(YESTERDAY, expect.any(Function));
    expect(source.text).toBe("# Plan\n- [x] Done");
  });

  it.each(["2026-07-04", "2026-07-06"])("leaves other notes alone for a day that is not today (%s)", async (day) => {
    const { ports, source } = portsWithSource("# Plan\n- [ ] Carry me");

    await setup(ports, ROLLOVER).getOrCreate("day", moment(day));

    expect(createdContents(ports)).not.toContain("Carry me");
    expect(source.text).toContain("Carry me");
  });

  it("moves a callout's task out as a plain one, and leaves cancelled tasks behind", async () => {
    const { ports, source } = portsWithSource("# Plan\n> [!todo] Errands\n> - [ ] Carry me\n- [-] Dropped");

    await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY));

    expect(createdContents(ports)).toContain("\n- [ ] Carry me");
    expect(createdContents(ports)).not.toContain("Dropped");
    expect(source.text).toBe("# Plan\n> [!todo] Errands\n- [-] Dropped");
  });

  it("keeps what was written to the source while the note was being created", async () => {
    const { ports, source } = portsWithSource("# Plan\n- [ ] Carry me\n- [ ] Edited");
    vi.mocked(ports.createNote).mockImplementation(async (path) => {
      source.text = "# Plan\n- [ ] Carry me\n- [ ] Edited since\n- [ ] New\n\nTyped";
      return fakeFile(path);
    });

    await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY));

    expect(source.text).toBe("# Plan\n- [ ] Edited since\n- [ ] New\n\nTyped");
  });

  it("does not strip the source when the note can't be created", async () => {
    const { ports } = portsWithSource("# Plan\n- [ ] Carry me", {
      createNote: vi.fn().mockRejectedValue(new Error("disk")),
    });

    await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY));

    expect(ports.updateSource).not.toHaveBeenCalled();
  });

  it("still returns the note when the source can't be stripped, and says the tasks are in both", async () => {
    const { ports } = portsWithSource("# Plan\n- [ ] Carry me", {
      updateSource: vi.fn().mockRejectedValue(new Error("locked")),
    });

    const file = await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY));

    expect(file).toEqual({ path: "2026-07-05.md" });
    expect(vi.mocked(ports.notify).mock.calls).toEqual([
      ["could not remove the unfinished tasks from 2026-07-04, so they are now in both notes"],
    ]);
  });

  it("does not touch the source when nothing is unfinished, or it can't be found", async () => {
    const done = portsWithSource("# Plan\n- [x] Done").ports;
    const unreadable = portsWithSource("", { readSource: vi.fn().mockResolvedValue(null) }).ports;
    const none = portsWithSource("", { findNearestBeforePath: vi.fn().mockReturnValue(null) }).ports;

    for (const ports of [done, unreadable, none]) {
      await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY));
      expect(ports.createNote).toHaveBeenCalledOnce();
      expect(ports.updateSource).not.toHaveBeenCalled();
    }
    expect(none.readSource).not.toHaveBeenCalled();
  });

  it.each<[string, Granularity, Partial<ISettings>]>([
    ["it is off", "day", { rolloverUnfinishedTasks: false, rolloverHeading: "# Plan" }],
    ["the heading is empty", "day", { rolloverUnfinishedTasks: true, rolloverHeading: "" }],
    ["the note is not a day note", "week", ROLLOVER.settings],
  ])("does not look for a source when %s", async (_, granularity, settings) => {
    const { ports } = portsWithSource("# Plan\n- [ ] Carry me");

    await setup(ports, { granularity, settings }).getOrCreate(granularity, moment(TODAY));

    expect(ports.createNote).toHaveBeenCalledOnce();
    expect(ports.findNearestBeforePath).not.toHaveBeenCalled();
  });

  it("never rolls over from, or rewrites, a loose filename match", async () => {
    const index = new PeriodicNoteIndex(() => DEFAULT_SETTINGS);
    index.rebuild(
      ["2026-07-01", "2026-07-04 Meeting"].map((basename) => ({
        path: `${basename}.md`,
        basename,
        extension: "md",
        size: 10,
        frontmatter: {},
      }))
    );
    expect(index.find("2026-07-04 Meeting.md")?.match).toBe("loose guess");

    const sources: Record<string, string> = {
      "2026-07-01.md": "# Plan\n- [ ] Real task",
      "2026-07-04 Meeting.md": "# Plan\n- [ ] Not a daily task",
    };
    const ports = makePorts({
      findNearestBeforePath: (date) => index.findNearestBefore("day", date)?.filePath ?? null,
      readSource: vi.fn(async (path: string) => sources[path] ?? null),
      updateSource: vi.fn(async (path: string, update: (current: string) => string) => {
        sources[path] = update(sources[path]);
      }),
    });

    await setup(ports, ROLLOVER).getOrCreate("day", moment(TODAY));

    expect(sources["2026-07-01.md"]).toBe("# Plan");
    expect(sources["2026-07-04 Meeting.md"]).toContain("Not a daily task");
    expect(createdContents(ports)).toContain("Real task");
  });
});
