import { describe, expect, it } from "vitest";

import { isIsoFormat, removeEscapedCharacters, splitFormatSegments, weekTokens } from "./formatRules";

describe("splitFormatSegments", () => {
  it("returns a single segment for a non-nested format", () => {
    expect(splitFormatSegments("YYYY-MM-DD")).toEqual(["YYYY-MM-DD"]);
  });

  it("splits on real folder separators", () => {
    expect(splitFormatSegments("YYYY/YYYY-MM-DD")).toEqual(["YYYY", "YYYY-MM-DD"]);
  });

  it("splits on every real folder separator, not just the first", () => {
    expect(splitFormatSegments("YYYY/MM/DD")).toEqual(["YYYY", "MM", "DD"]);
  });

  it("does not treat a bracket-escaped slash as a folder separator", () => {
    expect(splitFormatSegments("YYYY[/]MM-DD")).toEqual(["YYYY[/]MM-DD"]);
  });

  it("does not split on a trailing bracket-escaped slash", () => {
    expect(splitFormatSegments("YYYY/MM-DD[/]")).toEqual(["YYYY", "MM-DD[/]"]);
  });
});

describe("removeEscapedCharacters", () => {
  it("drops bracket literals and backslash escapes", () => {
    expect(removeEscapedCharacters("gggg-[W]ww")).toBe("gggg-ww");
    expect(removeEscapedCharacters("YYYY\\-MM")).toBe("YYYYMM");
  });
});

describe("isIsoFormat", () => {
  it("is true only for an ISO week token outside literals", () => {
    expect(isIsoFormat("GGGG-[W]WW")).toBe(true);
    expect(isIsoFormat("YYYY-MM-DD E")).toBe(true);
    expect(isIsoFormat("gggg-[W]ww")).toBe(false);
    expect(isIsoFormat("YYYY-[Week]MM")).toBe(false);
  });
});

describe("weekTokens", () => {
  it("numbers weeks as the format does, and the locale's way when it has no number", () => {
    expect(weekTokens("GGGG-[W]WW")).toEqual({ week: "WW", year: "GGGG" });
    expect(weekTokens("gggg-[W]ww")).toEqual({ week: "ww", year: "gggg" });
    expect(weekTokens("YYYY-MM-DD [W]")).toEqual({ week: "ww", year: "gggg" });
  });
});
