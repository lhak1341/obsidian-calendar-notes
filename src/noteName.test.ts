import moment from "moment";
import { afterEach, describe, expect, it, vi } from "vitest";

import { judgeFormat, readNoteName } from "./noteName";
import type { Granularity } from "./types";

afterEach(() => {
  vi.useRealTimers();
  moment.updateLocale("en", { week: { dow: 0, doy: 6 } }); // moment's own "en"
});

function read(path: string, format: string, granularity: Granularity): string | null {
  const basename = (path.split("/").pop() ?? "").replace(/\.md$/, "");
  const date = readNoteName({ path, basename, extension: "md" }, format, granularity);
  return date && date.format("YYYY-MM-DD");
}

describe("judgeFormat", () => {
  it.each([
    ["day", "YYYY-MM-DD"],
    ["day", "YYYY/YYYY-MM-DD"],
    ["day", "YYYY/YYYY-DDDD"],
    ["week", "gggg-[W]ww"],
    ["week", "GGGG-[W]WW"],
    ["month", "YYYY-MM"],
    ["quarter", "YYYY-[Q]Q"],
    ["year", "[y]/YYYY"],
  ] as const)("accepts a %s format whose file names are enough: %s", (granularity, format) => {
    expect(judgeFormat(format, granularity)).toBe("ok");
  });

  it.each([
    ["day", "YYYY/MM/DD"],
    ["week", "gggg/[W]ww"],
    ["week", "GGGG/[W]WW"],
    ["month", "YYYY/MM"],
    ["quarter", "YYYY/[Q]Q"],
  ] as const)("says when a %s format needs its folders: %s", (granularity, format) => {
    expect(judgeFormat(format, granularity)).toBe("needs-folders");
  });

  it.each([
    ["day", "[abc]", "no date"],
    ["day", "MM-DD", "no year"],
    ["day", "YYYY-MM", "no day"],
    ["day", "YYYYMD", "1/11 and 11/1 look the same"],
    ["week", "YYYY-[W]ww", "the calendar year is not the week's"],
    ["week", "YYYY-[W]WW", "only a few days around New Year go wrong"],
    ["month", "MMMM", "no year"],
    ["day", "YYYY[/]MM-DD", "a folder the format does not count"],
  ] as const)("rejects the %s format %s: %s", (granularity, format, _why) => {
    expect(judgeFormat(format, granularity)).toBe("unreadable");
  });

  it.each([
    ["LT", "a colon that only shows in the name"],
    ["YYYY-MM-DD[?]", "a literal"],
    ["[con]/YYYY-MM-DD", "a reserved folder name"],
  ])("calls %s illegal: %s", (format, _why) => {
    expect(judgeFormat(format, "day")).toBe("illegal");
  });

  it("checks the names, not the format: an escaping backslash never reaches them", () => {
    expect(judgeFormat("YYYY\\-MM\\-DD", "day")).toBe("ok");
  });

  it("follows a change of week rules", () => {
    expect(judgeFormat("YYYY-[W]ww", "week")).toBe("unreadable");
    // Week 1 is now the first whole week, so no week starts in the year before its own.
    moment.updateLocale("en", { week: { dow: 0, doy: 0 } });
    expect(judgeFormat("YYYY-[W]ww", "week")).toBe("ok");
  });

  // An unusual format per date, so neither answer is remembered from the other.
  it("does not depend on today", () => {
    vi.useFakeTimers({ now: new Date("2026-05-25T12:00:00") });
    expect(judgeFormat("[a]YYYYMD", "day")).toBe("unreadable");
    vi.setSystemTime(new Date("2026-01-11T12:00:00"));
    expect(judgeFormat("[b]YYYYMD", "day")).toBe("unreadable");
  });
});

describe("readNoteName", () => {
  it.each([
    ["day", "YYYY/MM/DD", "2023/01/15.md", "2023-01-15"],
    ["month", "YYYY/MM", "2023/01.md", "2023-01-01"],
    ["quarter", "YYYY/[Q]Q", "2023/Q2.md", "2023-04-01"],
    ["week", "GGGG/[W]WW", "2023/W10.md", "2023-03-06"],
  ] as const)("reads the folders of a %s named %s", (granularity, format, path, date) => {
    expect(read(path, format, granularity)).toBe(date);
    expect(read("journal/" + path, format, granularity)).toBe(date);
  });

  it("does not make up the part of the date a moved note has lost", () => {
    expect(read("15.md", "YYYY/MM/DD", "day")).toBeNull();
    expect(read("inbox/01.md", "YYYY/MM", "month")).toBeNull();
  });

  it("recognizes a moved note whose own name is enough", () => {
    expect(read("inbox/2023-01-15.md", "YYYY/YYYY-MM-DD", "day")).toBe("2023-01-15");
  });

  it("ignores folders that make no more names readable", () => {
    expect(read("inbox/2023-W10.md", "YYYY/YYYY-[W]ww", "week")).toBe("2023-03-05");
  });

  it("still reads names in an unreadable format", () => {
    expect(read("2023-W10.md", "YYYY-[W]ww", "week")).toBe("2023-03-05");
  });

  it("is null for a name that does not follow the format", () => {
    expect(read("2023-01-15 standup.md", "YYYY-MM-DD", "day")).toBeNull();
  });

  it("follows a change of week start", () => {
    expect(read("2023/W10.md", "gggg/[W]ww", "week")).toBe("2023-03-05");
    moment.updateLocale("en", { week: { dow: 1, doy: 4 } });
    expect(read("2023/W10.md", "gggg/[W]ww", "week")).toBe("2023-03-06");
  });
});
