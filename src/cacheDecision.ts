import type { Moment } from "moment";

import { configFor } from "./calendarSet";
import { DEFAULT_FORMAT } from "./constants";
import { isInFolder } from "./folderRule";
import { dateStringFor } from "./formatRules";
import { getLooselyMatchedDate } from "./parser";
import type { Granularity, ISettings, PeriodicNoteCachedMetadata } from "./types";

export interface MatchInput {
  path: string;
  basename: string;
  extension: string;
  size: number;
  // Raw frontmatter values keyed by granularity (`day: 2024-01-15`). YAML reads
  // an unquoted `year: 2026` as a number. Extracting them from Obsidian's
  // metadata cache is the caller's job.
  frontmatter: Partial<Record<Granularity, string | number>>;
}

function getCanonicalDateString(date: Moment): string {
  return date.toISOString();
}

function matchByFilename(
  input: MatchInput,
  settings: ISettings,
  granularity: Granularity
): PeriodicNoteCachedMetadata | null {
  const cfg = configFor(settings, granularity);
  if (!isInFolder(input.path, cfg.folder)) return null;

  const dateInputStr = dateStringFor(input, cfg.possibleFormats[0], granularity);
  const date = window.moment(dateInputStr, cfg.possibleFormats, true);
  if (!date.isValid()) return null;

  return {
    filePath: input.path,
    date,
    granularity,
    canonicalDateStr: getCanonicalDateString(date),
    matchData: { exact: true, matchType: "filename" },
  };
}

// Frontmatter dates are always ISO-style (DEFAULT_FORMAT), whatever the
// filename format is. An unparseable value is skipped, not fatal.
function matchByFrontmatter(
  input: MatchInput,
  settings: ISettings,
  activeGranularities: Granularity[]
): PeriodicNoteCachedMetadata | null {
  for (const granularity of activeGranularities) {
    const value = input.frontmatter[granularity];
    if (value === undefined) continue;
    if (!isInFolder(input.path, configFor(settings, granularity).folder)) continue;

    const date = window.moment(value, DEFAULT_FORMAT[granularity], true);
    if (!date.isValid()) continue;

    return {
      filePath: input.path,
      date,
      granularity,
      canonicalDateStr: getCanonicalDateString(date),
      matchData: { exact: true, matchType: "frontmatter" },
    };
  }
  return null;
}

// The guessed granularity must be enabled and hold the file in its folder, like
// any other match. The pattern lets impossible dates through ("2025-02-31 x").
function matchByLooseGuess(
  input: MatchInput,
  settings: ISettings,
  activeGranularities: Granularity[]
): PeriodicNoteCachedMetadata | null {
  const nonStrictDate = getLooselyMatchedDate(input.basename);
  if (!nonStrictDate?.date.isValid()) return null;
  const { granularity } = nonStrictDate;
  if (!activeGranularities.includes(granularity)) return null;
  if (!isInFolder(input.path, configFor(settings, granularity).folder)) return null;

  return {
    filePath: input.path,
    date: nonStrictDate.date,
    granularity: nonStrictDate.granularity,
    canonicalDateStr: getCanonicalDateString(nonStrictDate.date),
    matchData: { exact: false, matchType: "filename" },
  };
}

// Periodic notes are markdown files. Everything else (images, PDFs, canvases)
// is skipped before any date parsing, which keeps indexing a large vault cheap.
export function isNoteCandidate(extension: string): boolean {
  return extension === "md";
}

/**
 * Given a file and the active granularities, decide which periodic note (if
 * any) it matches. Stateless: the same input always gives the same answer,
 * whatever events led here. Precedence: frontmatter, then strict filename
 * (granularities in order), then a loose guess from the filename. Every kind of
 * match needs its granularity enabled and the file inside that granularity's
 * folder; this is the only place that rule is applied.
 */
export function decide(
  input: MatchInput,
  settings: ISettings,
  activeGranularities: Granularity[]
): PeriodicNoteCachedMetadata | null {
  if (!isNoteCandidate(input.extension)) return null;

  const frontmatterMatch = matchByFrontmatter(input, settings, activeGranularities);
  if (frontmatterMatch) return frontmatterMatch;

  for (const granularity of activeGranularities) {
    const match = matchByFilename(input, settings, granularity);
    if (match) return match;
  }

  return matchByLooseGuess(input, settings, activeGranularities);
}

export type ResolveReason = "create" | "rename" | "metadata";

/**
 * A freshly-created, empty file that strictly matches a periodic format is a
 * blank note the user just made from the calendar/ribbon/command — seed it
 * from its template. Renames and loose/frontmatter matches never
 * qualify, and a rebuild does not ask.
 */
export function shouldSeedEmptyNote(
  reason: ResolveReason,
  file: { stat: { size: number } },
  match: PeriodicNoteCachedMetadata
): boolean {
  const isStrictFilenameMatch =
    match.matchData.matchType === "filename" && match.matchData.exact;
  return reason === "create" && file.stat.size === 0 && isStrictFilenameMatch;
}
