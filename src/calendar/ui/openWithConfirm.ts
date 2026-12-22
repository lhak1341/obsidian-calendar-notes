import type { Moment } from "moment";

import { HUMANIZE_FORMAT } from "../../constants";
import { weekTokens } from "../../formatRules";
import { periodDate, periodKey } from "../../period";
import type { Granularity, INoteIndex, INoteOps, IOpenOpts } from "../../types";

type ConfirmOps = Pick<INoteOps, "openPeriodicNote"> & {
  cache: Pick<INoteIndex, "getPeriodicNote">;
};

// Asks the user a yes/no question; resolves false when dismissed.
export type AskToCreate = (message: string) => Promise<boolean>;

export type OpenWithConfirm = (
  granularity: Granularity,
  date: Moment,
  plugin: ConfirmOps,
  shouldConfirm: boolean,
  opts?: IOpenOpts
) => Promise<boolean>;

function labelFor(granularity: Granularity, date: Moment, weekFormat: string): string {
  if (granularity !== "week") return date.format(HUMANIZE_FORMAT[granularity]);
  const { week, year } = weekTokens(weekFormat);
  return periodDate("week", date, weekFormat).format(`[W]${week} ${year}`);
}

// Opens the note for a period, asking first when it does not exist yet.
// Resolves whether it opened: false when declined or not created. While
// the question for a period is on screen, another click on it does nothing.
// getWeekFormat: the week note's format, so the question numbers a week as the
// note's name will.
export function createOpenWithConfirm(
  ask: AskToCreate,
  getWeekFormat: () => string
): OpenWithConfirm {
  const asking = new Set<string>();

  return async function openWithConfirm(granularity, date, plugin, shouldConfirm, opts) {
    const exists = !!plugin.cache.getPeriodicNote(granularity, date);
    if (!exists && shouldConfirm) {
      const key = periodKey(granularity, date);
      if (asking.has(key)) return false;
      const label = labelFor(granularity, date, getWeekFormat());
      asking.add(key);
      let ok: boolean;
      try {
        ok = await ask(`Create ${granularity} note for ${label}?`);
      } finally {
        asking.delete(key);
      }
      if (!ok) return false;
    }
    return plugin.openPeriodicNote(granularity, date, opts);
  };
}
