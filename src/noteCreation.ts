import type { Moment } from "moment";
import type { TFile } from "obsidian";

import { configFor } from "./calendarSet";
import { periodDate } from "./period";
import { extractUnfinishedBlocks, insertRolledOverItems, removeBlocks } from "./rollover";
import { renderTemplate } from "./templateEngine";
import type { Granularity, ISettings } from "./types";

// Vault/cache I/O the orchestration needs, narrowed to exactly these
// operations so tests can stub plain functions instead of faking Obsidian's
// App/Vault. Notes other than the created one are addressed by path: resolving
// a path to a real TFile stays in the port implementation, closer to app.vault.
export interface NoteCreationPorts {
  // The already-indexed note for this period, or null.
  findExisting(granularity: Granularity, date: Moment): TFile | null;
  // The vault path of a note called `filename` (which may hold folders) in `folder`.
  resolvePath(folder: string, filename: string): string;
  // The file on disk at this path, indexed or not, or null.
  findFile(path: string): TFile | null;
  // null if there is no such template; rejects if it can't be read.
  readTemplate(path: string): Promise<string | null>;
  // Creates the missing parent folders too.
  createNote(path: string, contents: string): Promise<TFile>;
  // Writes contents only if the file is still empty when the write happens.
  // Returns whether it wrote.
  seedIfEmpty(path: string, contents: string): Promise<boolean>;
  // Nearest earlier day note's path, or null if there isn't one.
  findNearestBeforePath(date: Moment): string | null;
  // null if the path doesn't resolve to a readable file.
  readSource(path: string): Promise<string | null>;
  // Rewrites the file from its text at the moment of writing, in one step.
  updateSource(path: string, update: (current: string) => string): Promise<void>;
  notify(message: string): void;
}

export interface NoteCreation {
  // The note for this period, created from its template if there is none.
  // Null if it could not be created; the user has already been told.
  getOrCreate(granularity: Granularity, date: Moment): Promise<TFile | null>;
  // Fills a note the user just created by hand (an empty file whose name
  // matches a periodic format) with what a created note gets. Returns whether
  // it wrote anything. Never rejects; the user is told about a failure.
  seed(
    file: { path: string; basename: string },
    match: { granularity: Granularity; date: Moment }
  ): Promise<boolean>;
}

interface RolloverSource {
  path: string;
  heading: string;
  blocks: string[];
}

interface RenderedNote {
  contents: string;
  rolloverSource: RolloverSource | null;
}

function basenameOf(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.md$/, "");
}

// How notices name a note: with its folders, since a nested format can leave
// only a day number as the file's own name.
function displayName(path: string): string {
  return path.replace(/\.md$/, "");
}

export function createNoteCreation(
  ports: NoteCreationPorts,
  getSettings: () => ISettings
): NoteCreation {
  // Creations under way, by path. A second request joins the first, and the
  // plugin's own new file is not mistaken for one made by hand.
  const creating = new Map<string, Promise<TFile | null>>();

  // A template that is missing or unreadable costs the note its template, not
  // its existence.
  async function templateContents(templatePath: string | undefined): Promise<string> {
    if (!templatePath || templatePath === "/") return "";
    try {
      const contents = await ports.readTemplate(templatePath);
      if (contents !== null) return contents;
    } catch (error) {
      console.error("[Calendar Notes] could not read the template", templatePath, error);
    }
    ports.notify(`could not read the template "${templatePath}", so the note starts without it`);
    return "";
  }

  // Renders the template and, for today's note with rollover enabled, copies in
  // unfinished tasks from the nearest earlier day note.
  async function render(
    title: string,
    granularity: Granularity,
    date: Moment
  ): Promise<RenderedNote> {
    const settings = getSettings();
    const cfg = configFor(settings, granularity);
    const now = window.moment();
    const contents = renderTemplate(await templateContents(cfg.templatePath), {
      filename: title,
      granularity,
      date,
      format: cfg.format,
      now,
    });

    const { rolloverUnfinishedTasks, rolloverHeading: heading } = settings;
    const rollsOver =
      granularity === "day" && rolloverUnfinishedTasks && heading && date.isSame(now, "day");
    const path = rollsOver ? ports.findNearestBeforePath(date) : null;
    const source = path ? await ports.readSource(path) : null;
    if (!path || source === null) return { contents, rolloverSource: null };

    const blocks = extractUnfinishedBlocks(source, heading);
    if (!blocks.length) return { contents, rolloverSource: null };
    return {
      contents: insertRolledOverItems(contents, heading, blocks.join("\n")),
      rolloverSource: { path, heading, blocks },
    };
  }

  // Runs only once the new note holds the tasks, so a failure duplicates a task
  // instead of losing it.
  async function stripSource(source: RolloverSource | null): Promise<void> {
    if (!source) return;
    try {
      await ports.updateSource(source.path, (current) =>
        removeBlocks(current, source.heading, source.blocks)
      );
    } catch (error) {
      console.error("[Calendar Notes] could not remove moved tasks from", source.path, error);
      ports.notify(
        `could not remove the unfinished tasks from ${displayName(source.path)}, so they are now in both notes`
      );
    }
  }

  async function create(
    path: string,
    granularity: Granularity,
    date: Moment
  ): Promise<TFile | null> {
    try {
      const { contents, rolloverSource } = await render(basenameOf(path), granularity, date);
      const file = await ports.createNote(path, contents);
      await stripSource(rolloverSource);
      return file;
    } catch (error) {
      console.error("[Calendar Notes] could not create", path, error);
      ports.notify(`could not create ${displayName(path)}`);
      return null;
    }
  }

  return {
    async getOrCreate(granularity, date) {
      const { folder, format } = configFor(getSettings(), granularity);
      const namingDate = periodDate(granularity, date, format);
      const path = ports.resolvePath(folder ?? "", namingDate.format(format));

      const underWay = creating.get(path);
      if (underWay) return underWay;

      const existing = ports.findExisting(granularity, date) ?? ports.findFile(path);
      if (existing) return existing;

      const creation = create(path, granularity, namingDate).finally(() => creating.delete(path));
      creating.set(path, creation);
      return creation;
    },

    async seed(file, { granularity, date }) {
      if (creating.has(file.path)) return false;
      try {
        const { contents, rolloverSource } = await render(file.basename, granularity, date);
        const seeded = await ports.seedIfEmpty(file.path, contents);
        if (seeded) await stripSource(rolloverSource);
        return seeded;
      } catch (error) {
        console.error("[Calendar Notes] could not apply the template to", file.path, error);
        ports.notify(`could not apply the template to ${displayName(file.path)}`);
        return false;
      }
    },
  };
}
