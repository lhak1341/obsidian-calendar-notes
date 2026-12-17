import type { Moment } from "moment";
import type { TFile } from "obsidian";

import type { CalendarDot, GetDots } from "./types";

export interface DotCell {
  uid: string;
  date: Moment;
  note: TFile | null;
}

// getDots is async and I/O-bound, so a newer computation for a cell can
// resolve before an older one. Each cell keeps the token of its latest
// computation; a result whose token is stale is left out, so an older read
// never overwrites a newer one. Tokens are per cell, so recomputing one cell
// (a note was edited) does not cancel the others.
export function createDotScheduler() {
  const latest = new Map<string, number>();
  let nextToken = 0;

  return async function computeDots(
    cells: DotCell[],
    getDots: GetDots
  ): Promise<Record<string, CalendarDot[]>> {
    const runs = cells.map((cell) => {
      const token = ++nextToken;
      latest.set(cell.uid, token);
      return { cell, token };
    });
    const fresh: Record<string, CalendarDot[]> = {};

    await Promise.all(
      runs.map(async ({ cell, token }) => {
        const dots = await getDots(cell.date, cell.note);
        if (latest.get(cell.uid) === token) fresh[cell.uid] = dots;
      })
    );

    return fresh;
  };
}
