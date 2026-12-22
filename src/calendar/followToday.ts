import type { Moment } from "moment";

// The month to show once the clock reads `now`. A calendar showing the current
// month moves on when that month ends; one browsed to another month stays there.
// `previous` is the last known time.
export function followToday(shown: Moment, previous: Moment, now: Moment): Moment {
  const wasCurrent = shown.isSame(previous, "month");
  return wasCurrent && !now.isSame(previous, "month") ? now.clone() : shown;
}
