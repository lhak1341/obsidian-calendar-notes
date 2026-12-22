import moment from "moment";
import { describe, expect, it } from "vitest";

import { followToday } from "./followToday";

const beforeMidnight = moment("2026-12-31T23:59:30");
const afterMidnight = moment("2027-01-01T00:00:30");

describe("followToday", () => {
  it("moves to the new month when the month on screen ends", () => {
    const shown = moment("2026-12-05");
    expect(followToday(shown, beforeMidnight, afterMidnight).format("YYYY-MM")).toBe("2027-01");
  });

  it("stays on a month the user browsed to", () => {
    const shown = moment("2026-08-05");
    expect(followToday(shown, beforeMidnight, afterMidnight)).toBe(shown);
  });

  // The same object, so the calendar has nothing to redraw.
  it("returns the shown month itself while the month lasts", () => {
    const shown = moment("2026-12-05");
    expect(followToday(shown, moment("2026-12-30T23:59:30"), beforeMidnight)).toBe(shown);
  });
});
