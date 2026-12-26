import type { Moment } from "moment";
import type { TFile } from "obsidian";
import { describe, expect, it, vi } from "vitest";

import { createApi, type ApiPorts } from "./api";

const note: TFile = { path: "2026-03-05.md" } as never;
const iso = (date: Moment) => date.format("YYYY-MM-DD");

function setup(overrides: Partial<ApiPorts> = {}) {
  const ports = {
    dailyNotesEnabled: vi.fn(() => true),
    findDailyNote: vi.fn((date: Moment) => (iso(date) === "2026-03-05" ? note : null)),
    getOrCreateDailyNote: vi.fn(async (_date: Moment): Promise<TFile | null> => note),
    notify: vi.fn(),
    ...overrides,
  };
  return { api: createApi(ports), ports };
}

const off = { dailyNotesEnabled: vi.fn(() => false) };
const notDays = ["", "2026-02-30", "2026-3-5", "260305", "2026-03-05T10:00"];

describe("getDailyNote", () => {
  it("finds the note of the day it is given", () => {
    const { api } = setup();

    expect(api.getDailyNote("2026-03-05")).toBe(note);
    expect(api.getDailyNote("2026-03-06")).toBeNull();
  });

  it("finds nothing while daily notes are off", () => {
    expect(setup(off).api.getDailyNote("2026-03-05")).toBeNull();
  });

  it.each(notDays)("throws on %j", (day) => {
    expect(() => setup().api.getDailyNote(day)).toThrow(TypeError);
  });
});

describe("getOrCreateDailyNote", () => {
  it("asks for the day it is given and passes the note on", async () => {
    const { api, ports } = setup();

    expect(await api.getOrCreateDailyNote("2026-03-06")).toBe(note);
    expect(iso(vi.mocked(ports.getOrCreateDailyNote).mock.calls[0][0])).toBe("2026-03-06");
    expect(ports.notify).not.toHaveBeenCalled();
  });

  it("passes a failure on without a second notice", async () => {
    const { api, ports } = setup({ getOrCreateDailyNote: vi.fn(async () => null) });

    expect(await api.getOrCreateDailyNote("2026-03-05")).toBeNull();
    expect(ports.notify).not.toHaveBeenCalled();
  });

  it("creates nothing while daily notes are off, and tells the user", async () => {
    const { api, ports } = setup(off);

    expect(await api.getOrCreateDailyNote("2026-03-05")).toBeNull();
    expect(ports.getOrCreateDailyNote).not.toHaveBeenCalled();
    expect(ports.notify).toHaveBeenCalledTimes(1);
  });

  it.each(notDays)("rejects %j", async (day) => {
    const { api, ports } = setup();

    await expect(api.getOrCreateDailyNote(day)).rejects.toThrow(TypeError);
    expect(ports.getOrCreateDailyNote).not.toHaveBeenCalled();
  });
});
