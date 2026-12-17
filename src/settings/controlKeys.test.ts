import { describe, expect, it, vi } from "vitest";

import { readControl, writeControl, type SettingsPorts } from "./controlKeys";
import { DEFAULT_SETTINGS } from "./defaults";
import type { ISettings } from "../types";

function makePorts(settings: ISettings = structuredClone(DEFAULT_SETTINGS)) {
  const vault: Record<string, string> = { weekStart: "monday", localeOverride: "system-default" };
  const ports: SettingsPorts = {
    getSettings: () => settings,
    updateSettings: vi.fn((fn: (s: ISettings) => ISettings) => {
      settings = fn(settings);
    }),
    getVaultConfig: (key) => vault[key],
    setVaultConfig: vi.fn((key, value) => {
      vault[key] = value;
    }),
  };
  return { ports, current: () => settings, vault };
}

describe("readControl", () => {
  it("reads a periodic note field, a top-level field and a vault key", () => {
    const { ports } = makePorts();
    expect(readControl("day.enabled", ports)).toBe(true);
    expect(readControl("showWeekNums", ports)).toBe(false);
    expect(readControl("vault:weekStart", ports)).toBe("monday");
  });

  it("reads defaults for a granularity that has no config yet", () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    delete settings.quarter;
    expect(readControl("quarter.enabled", makePorts(settings).ports)).toBe(false);
  });

  it("reads words per dot as text", () => {
    expect(readControl("wordsPerDot", makePorts().ports)).toBe("250");
  });

  it("rejects an unknown key instead of reading undefined", () => {
    const { ports } = makePorts();
    expect(() => readControl("day.colour", ports)).toThrow("Unknown settings key");
    expect(() => readControl("decade.format", ports)).toThrow("Unknown settings key");
    expect(() => readControl("vault:theme", ports)).toThrow("Unknown settings key");
    expect(() => readControl("installedVersion", ports)).toThrow("Unknown settings key");
  });
});

describe("writeControl", () => {
  it("writes a periodic note field through updateSettings", () => {
    const { ports, current } = makePorts();
    writeControl("week.format", "gggg-[W]ww", ports);
    expect(current().week?.format).toBe("gggg-[W]ww");
    expect(ports.updateSettings).toHaveBeenCalledOnce();
  });

  it("creates the config of a granularity that has none, from the defaults", () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    delete settings.year;
    const { ports, current } = makePorts(settings);
    writeControl("year.enabled", true, ports);
    expect(current().year).toEqual({ enabled: true, openAtStartup: false, format: "", templatePath: "", folder: "" });
  });

  it("turns open-at-startup off for every other granularity when one turns on", () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.day!.openAtStartup = true;
    const { ports, current } = makePorts(settings);
    writeControl("week.openAtStartup", true, ports);
    expect(current().week?.openAtStartup).toBe(true);
    expect(current().day?.openAtStartup).toBe(false);
  });

  it("turning open-at-startup off leaves the others alone", () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.day!.openAtStartup = true;
    const { ports, current } = makePorts(settings);
    writeControl("week.openAtStartup", false, ports);
    expect(current().day?.openAtStartup).toBe(true);
  });

  it("parses words per dot to a number", () => {
    const { ports, current } = makePorts();
    writeControl("wordsPerDot", "100", ports);
    expect(current().wordsPerDot).toBe(100);
  });

  it("writes a vault key to vault config, not to the plugin settings", () => {
    const { ports, vault } = makePorts();
    writeControl("vault:localeOverride", "en-gb", ports);
    expect(vault.localeOverride).toBe("en-gb");
    expect(ports.updateSettings).not.toHaveBeenCalled();
  });

  it("rejects an unknown key without writing", () => {
    const { ports } = makePorts();
    expect(() => writeControl("day.colour", "red", ports)).toThrow("Unknown settings key");
    expect(ports.updateSettings).not.toHaveBeenCalled();
  });
});
