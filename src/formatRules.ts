// Facts about moment format strings. Pure: no Obsidian imports, so note
// naming, periods, suggestions and the calendar all share it.

export function removeEscapedCharacters(format: string): string {
  const withoutBrackets = format.replace(/\[[^\]]*\]/g, ""); // remove everything within brackets

  return withoutBrackets.replace(/\\./g, "");
}

// Splits a moment format string on "/", ignoring slashes escaped inside
// bracket literals (e.g. "YYYY[/]MM" is one segment, not two) — this is the
// single source of truth for how many folder levels a nested format has.
export function splitFormatSegments(format: string): string[] {
  const segments: string[] = [];
  let current = "";
  let bracketDepth = 0;
  for (const char of format) {
    if (char === "[") bracketDepth++;
    if (char === "]") bracketDepth = Math.max(0, bracketDepth - 1);

    if (char === "/" && bracketDepth === 0) {
      segments.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  segments.push(current);
  return segments;
}

// Whether the format uses ISO week tokens (GGGG, WW, E).
export function isIsoFormat(format: string): boolean {
  return /[GWE]/.test(removeEscapedCharacters(format));
}

// The tokens that show a week's number and year the way the note's name does.
// A format without a week number gets the locale's.
export function weekTokens(format: string): { week: "WW" | "ww"; year: "GGGG" | "gggg" } {
  return removeEscapedCharacters(format).includes("W")
    ? { week: "WW", year: "GGGG" }
    : { week: "ww", year: "gggg" };
}
