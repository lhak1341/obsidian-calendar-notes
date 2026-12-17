import moment from "moment";
import { describe, expect, it } from "vitest";

import { createDotScheduler, type DotCell } from "./dotScheduler";
import type { CalendarDot, GetDots } from "./types";

function cell(uid: string): DotCell {
  return { uid, date: moment(), note: null };
}

// getDots that resolves only when the test says so.
function deferredGetDots() {
  let release!: (dots: CalendarDot[]) => void;
  const getDots: GetDots = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  return { getDots, release: (dots: CalendarDot[]) => release(dots) };
}

describe("createDotScheduler", () => {
  it("resolves the dots returned by getDots for each cell", async () => {
    const computeDots = createDotScheduler();
    const getDots: GetDots = async () => [{ isFilled: true }];

    const result = await computeDots([cell("a"), cell("b")], getDots);

    expect(result).toEqual({ a: [{ isFilled: true }], b: [{ isFilled: true }] });
  });

  it("leaves out a cell whose newer computation started before the older one resolved", async () => {
    const computeDots = createDotScheduler();
    const slow = deferredGetDots();
    const firstRun = computeDots([cell("a")], slow.getDots);

    const secondResult = await computeDots([cell("a")], async () => [{ isFilled: false }]);
    expect(secondResult).toEqual({ a: [{ isFilled: false }] });

    slow.release([{ isFilled: true }]);
    expect(await firstRun).toEqual({});
  });

  it("recomputing one cell keeps the other cells of an earlier run", async () => {
    const computeDots = createDotScheduler();
    const slow = deferredGetDots();
    let calls = 0;
    // The full run: cell "a" is slow, cell "b" fast.
    const fullRun = computeDots([cell("a"), cell("b")], (date, note) =>
      calls++ === 0 ? slow.getDots(date, note) : Promise.resolve([{ isFilled: true }])
    );

    // Only "a" is recomputed (its note was edited) before the full run resolves.
    const partial = await computeDots([cell("a")], async () => [{ isFilled: false }]);
    expect(partial).toEqual({ a: [{ isFilled: false }] });

    slow.release([{ isFilled: true }]);
    expect(await fullRun).toEqual({ b: [{ isFilled: true }] });
  });
});
