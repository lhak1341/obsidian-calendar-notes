import type { Moment } from "moment";

import { splitFormatSegments } from "./formatRules";
import { noteFilePath } from "./notePath";
import { periodDate, periodKey, weekRules } from "./period";
import type { Granularity } from "./types";

// Which period a note's name stands for, and whether a format's names can be
// trusted to say so. Both answers come from the same reader, so the settings tab
// can't disagree with the index.

// - ok: every name leads back to its period.
// - needs-folders: it does, but only together with the folders in the format.
// - unreadable: some names lead to another period, or to none.
// - illegal: some names can't be file or folder names.
export type FormatVerdict = "ok" | "needs-folders" | "unreadable" | "illegal";

interface NamedFile {
  path: string;
  basename: string;
  extension: string;
}

interface Judgement {
  verdict: FormatVerdict;
  usesFolders: boolean;
}

// Dates that trip up formats: several years, so a name without its year fails;
// the days around New Year, where week years differ from calendar years; and
// 1/11 against 11/1, which run together in formats like YYYYMD. Fixed, so the
// verdict does not depend on today.
function sampleDates(): Moment[] {
  const dates: Moment[] = [];
  for (let year = 2022; year <= 2027; year++) {
    for (let day = 0; day < 14; day++) dates.push(window.moment([year, 11, 25]).add(day, "days"));
  }
  for (const year of [2023, 2024]) {
    for (let month = 0; month < 12; month++) {
      for (const day of [1, 11, 22]) dates.push(window.moment([year, month, day]));
    }
  }
  return dates;
}

function isLegalName(name: string): boolean {
  return (
    !/[?<>\\:*|"]/.test(name) &&
    !/[\x00-\x1f\x80-\x9f]/.test(name) &&
    !/^\.+$/.test(name) &&
    !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(name)
  );
}

function readBasename(file: NamedFile, format: string): Moment {
  const segments = splitFormatSegments(format);
  return window.moment(file.basename, segments[segments.length - 1], true);
}

// Reads as many trailing folders as the format has. A note with fewer above it
// has lost part of its date, which must not be filled in from today's.
function readWithFolders(file: NamedFile, format: string): Moment {
  const depth = splitFormatSegments(format).length;
  const parts = file.path.slice(0, -(file.extension.length + 1)).split("/");
  if (parts.length < depth) return window.moment.invalid();
  return window.moment(parts.slice(-depth).join("/"), format, true);
}

function judge(format: string, granularity: Granularity): Judgement {
  const samples = sampleDates().map((date) => {
    const name = periodDate(granularity, date, format).format(format);
    const path = noteFilePath("", name).replace(/^\//, "");
    const basename = (path.split("/").pop() ?? "").replace(/\.md$/, "");
    return { key: periodKey(granularity, date), name, file: { path, basename, extension: "md" } };
  });
  const countReadable = (read: (file: NamedFile, format: string) => Moment) =>
    samples.filter(({ file, key }) => {
      const date = read(file, format);
      return date.isValid() && periodKey(granularity, date) === key;
    }).length;

  // The folders count only when they make more names readable: otherwise a note
  // can be moved out of them and still be recognized.
  const byBasename = countReadable(readBasename);
  const withFolders = splitFormatSegments(format).length > 1 ? countReadable(readWithFolders) : 0;
  const usesFolders = withFolders > byBasename;

  let verdict: FormatVerdict = usesFolders ? "needs-folders" : "ok";
  if (Math.max(byBasename, withFolders) < samples.length) verdict = "unreadable";
  if (!samples.every(({ name }) => name.split("/").every(isLegalName))) verdict = "illegal";
  return { verdict, usesFolders };
}

// Judging a format takes hundreds of parses, and the index asks for every file.
// Week rules and locale change what a name means, so they are part of the key.
const MAX_REMEMBERED = 50; // typing in the settings judges every keystroke
const judgements = new Map<string, Judgement>();

function judgementOf(format: string, granularity: Granularity): Judgement {
  const key = JSON.stringify([granularity, format, weekRules()]);
  let judgement = judgements.get(key);
  if (!judgement) {
    if (judgements.size >= MAX_REMEMBERED) judgements.clear();
    judgement = judge(format, granularity);
    judgements.set(key, judgement);
  }
  return judgement;
}

export function judgeFormat(format: string, granularity: Granularity): FormatVerdict {
  return judgementOf(format, granularity).verdict;
}

// A date in the period this file is named after, or null if the name does not
// follow the format. Names in an unreadable format are still read as well as
// they can be.
export function readNoteName(
  file: NamedFile,
  format: string,
  granularity: Granularity
): Moment | null {
  const read = judgementOf(format, granularity).usesFolders ? readWithFolders : readBasename;
  const date = read(file, format);
  return date.isValid() ? date : null;
}
