import moment from "moment";
import { describe, expect, it, vi } from "vitest";

import { createOpenWithConfirm } from "./openWithConfirm";

const makePlugin = (noteExists: boolean) => ({
  cache: { getPeriodicNote: vi.fn().mockReturnValue(noteExists ? {} : null) },
  openPeriodicNote: vi.fn().mockResolvedValue(true),
});

const answering = (answer: boolean) => vi.fn().mockResolvedValue(answer);

const localeWeeks = () => "gggg-[W]ww";

describe("openWithConfirm", () => {
  it("opens immediately without asking when the note already exists", async () => {
    const ask = answering(true);
    const plugin = makePlugin(true);
    const result = await createOpenWithConfirm(ask, localeWeeks)("day", moment(), plugin, true);
    expect(ask).not.toHaveBeenCalled();
    expect(plugin.openPeriodicNote).toHaveBeenCalledOnce();
    expect(result).toBe(true);
  });

  it("opens when the note is absent and the user confirms", async () => {
    const ask = answering(true);
    const plugin = makePlugin(false);
    const result = await createOpenWithConfirm(ask, localeWeeks)("day", moment(), plugin, true);
    expect(ask).toHaveBeenCalledOnce();
    expect(plugin.openPeriodicNote).toHaveBeenCalledOnce();
    expect(result).toBe(true);
  });

  it("reports that it did not open when the note could not be created", async () => {
    const plugin = makePlugin(false);
    plugin.openPeriodicNote.mockResolvedValue(false);
    expect(await createOpenWithConfirm(answering(true), localeWeeks)("day", moment(), plugin, true)).toBe(false);
  });

  it("does not open when the note is absent and the user cancels", async () => {
    const ask = answering(false);
    const plugin = makePlugin(false);
    const result = await createOpenWithConfirm(ask, localeWeeks)("day", moment(), plugin, true);
    expect(ask).toHaveBeenCalledOnce();
    expect(plugin.openPeriodicNote).not.toHaveBeenCalled();
    expect(result).toBe(false);
  });

  it("skips the question when shouldConfirm is false, even for a new note", async () => {
    const ask = answering(true);
    const plugin = makePlugin(false);
    const result = await createOpenWithConfirm(ask, localeWeeks)("day", moment(), plugin, false);
    expect(ask).not.toHaveBeenCalled();
    expect(plugin.openPeriodicNote).toHaveBeenCalledOnce();
    expect(result).toBe(true);
  });

  it("uses the correct format label per granularity in the question", async () => {
    const ask = answering(false);
    const open = createOpenWithConfirm(ask, localeWeeks);
    const date = moment("2026-07-05");

    await open("day", date, makePlugin(false), true);
    expect(ask).toHaveBeenCalledWith("Create day note for 2026-07-05?");

    await open("month", date, makePlugin(false), true);
    expect(ask).toHaveBeenCalledWith("Create month note for July 2026?");
  });

  // Sunday 3 January 2027: locale week 2, and in ISO weeks the last day of 2026-W53.
  it.each([
    ["gggg-[W]ww", "Create week note for W02 2027?"],
    ["GGGG-[W]WW", "Create week note for W01 2027?"],
  ])("numbers a week as %s will name the note", async (format, question) => {
    const ask = answering(false);
    await createOpenWithConfirm(ask, () => format)("week", moment("2027-01-03"), makePlugin(false), true);
    expect(ask).toHaveBeenCalledWith(question);
  });

  it("asks once when the same period is clicked again while the question is open", async () => {
    const answers: ((ok: boolean) => void)[] = [];
    const ask = vi.fn(() => new Promise<boolean>((resolve) => answers.push(resolve)));
    const open = createOpenWithConfirm(ask, localeWeeks);
    const plugin = makePlugin(false);

    // The question is asked synchronously, so both calls have asked (or not) here.
    const first = open("day", moment("2026-07-05"), plugin, true);
    const second = open("day", moment("2026-07-05 18:00"), plugin, true);
    const askedWhileOpen = ask.mock.calls.length;
    for (const answer of answers) answer(true);

    expect(askedWhileOpen).toBe(1);
    expect(await second).toBe(false);
    expect(await first).toBe(true);
    expect(plugin.openPeriodicNote).toHaveBeenCalledOnce();

    // Once answered, the period can be asked about again.
    void open("day", moment("2026-07-05"), plugin, true);
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
