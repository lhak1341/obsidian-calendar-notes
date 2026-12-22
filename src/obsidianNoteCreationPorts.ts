import { normalizePath, Notice, TFile, type App } from "obsidian";

import type { PeriodicNotesCache } from "./cache";
import type { NoteCreationPorts } from "./noteCreation";
import { noteFilePath, parentFolders } from "./notePath";

async function ensureFolderExists(app: App, path: string): Promise<void> {
  for (const dir of parentFolders(path)) {
    if (!app.vault.getAbstractFileByPath(dir)) {
      await app.vault.createFolder(dir);
    }
  }
}

// Obsidian-backed adapter for the note creation seam. Forwards only: the
// rollover/seeding policy lives in noteCreation.ts.
export function obsidianNoteCreationPorts(
  app: App,
  cache: Pick<PeriodicNotesCache, "getPeriodicNote" | "findNearestBefore">
): NoteCreationPorts {
  const { metadataCache, vault } = app;
  const findFile = (path: string): TFile | null => {
    const file = vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  };
  return {
    findExisting: (granularity, date) => cache.getPeriodicNote(granularity, date),
    resolvePath: (folder, filename) => normalizePath(noteFilePath(folder, filename)),
    findFile,
    readTemplate: async (path) => {
      const file = metadataCache.getFirstLinkpathDest(normalizePath(path), "");
      return file ? vault.cachedRead(file) : null;
    },
    createNote: async (path, contents) => {
      await ensureFolderExists(app, path);
      return vault.create(path, contents);
    },
    seedIfEmpty: async (path, contents) => {
      const file = findFile(path);
      if (!file) return false;
      let seeded = false;
      await vault.process(file, (data) => {
        if (data !== "") return data;
        seeded = true;
        return contents;
      });
      return seeded;
    },
    findNearestBeforePath: (date) => cache.findNearestBefore("day", date)?.filePath ?? null,
    readSource: async (path) => {
      const file = findFile(path);
      return file ? vault.cachedRead(file) : null;
    },
    updateSource: async (path, update) => {
      const file = findFile(path);
      if (file) await vault.process(file, update);
    },
    notify: (message) => {
      new Notice(`Calendar Notes: ${message}`);
    },
  };
}
