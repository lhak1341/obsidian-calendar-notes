import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { today } from "./today";

const MINUTE = 60_000;

describe("today", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 23, 57, 30));
  });
  afterEach(() => vi.useRealTimers());

  function record() {
    const seen: string[] = [];
    const stop = today.subscribe((now) => seen.push(now.format("YYYY-MM-DD")));
    return { seen, stop };
  }

  it("announces the new day within a minute of midnight, and nothing before", () => {
    const { seen, stop } = record();
    vi.advanceTimersByTime(2 * MINUTE);
    expect(seen).toEqual(["2026-12-31"]);
    vi.advanceTimersByTime(MINUTE);
    expect(seen).toEqual(["2026-12-31", "2027-01-01"]);
    vi.advanceTimersByTime(5 * MINUTE);
    expect(seen).toHaveLength(2);
    stop();
  });

  it("shares one timer, and stops it with the last subscriber", () => {
    const first = record();
    const second = record();
    expect(vi.getTimerCount()).toBe(1);
    first.stop();
    expect(vi.getTimerCount()).toBe(1);
    second.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts from the current day after a time with no subscribers", () => {
    record().stop();
    vi.setSystemTime(new Date(2027, 0, 5, 9, 0, 0));
    expect(get(today).format("YYYY-MM-DD")).toBe("2027-01-05");
  });
});
