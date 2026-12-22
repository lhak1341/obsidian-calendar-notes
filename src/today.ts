import type { Moment } from "moment";
import { readable, type Readable } from "svelte/store";

const CHECK_EVERY_MS = 60_000;

// The current time as of the last day change, for whatever marks or names "today".
// It announces a new value only when the day has changed, so don't read the hour
// from it. The timer runs only while something is subscribed.
export const today: Readable<Moment> = readable(window.moment(), (set) => {
  let current = window.moment();
  set(current);
  const timer = window.setInterval(() => {
    const now = window.moment();
    if (now.isSame(current, "day")) return;
    current = now;
    set(now);
  }, CHECK_EVERY_MS);
  return () => window.clearInterval(timer);
});
