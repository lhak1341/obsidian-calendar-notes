import { type Command, App, TFile, Notice } from "obsidian";

import { displayConfigs } from "./granularity";
import type { Granularity, IHasNoteIndex, INoteOps, PeriodicNoteCachedMetadata } from "./types";

type CommandPlugin = INoteOps & IHasNoteIndex;

function commandIdsFor(granularity: Granularity) {
  const { periodicity } = displayConfigs[granularity];
  return {
    open: `open-${periodicity}-note`,
    next: `next-${periodicity}-note`,
    prev: `prev-${periodicity}-note`,
    openNext: `open-next-${periodicity}-note`,
    openPrev: `open-prev-${periodicity}-note`,
  };
}

// Ids of every command getCommands registers for a granularity, without
// building the commands.
export function commandIds(granularity: Granularity): string[] {
  return Object.values(commandIdsFor(granularity));
}

async function jumpToAdjacentNote(
  app: App,
  plugin: CommandPlugin,
  note: PeriodicNoteCachedMetadata,
  direction: "forwards" | "backwards"
): Promise<void> {
  const adjacentNoteMeta = plugin.cache.findAdjacent(note, direction);

  if (adjacentNoteMeta) {
    const file = app.vault.getAbstractFileByPath(adjacentNoteMeta.filePath);
    if (file && file instanceof TFile) {
      const leaf = app.workspace.getLeaf(false);
      await leaf.openFile(file, { active: true });
    }
  } else {
    const qualifier = direction === "forwards" ? "after" : "before";
    new Notice(
      `There's no ${
        displayConfigs[note.granularity].periodicity
      } note ${qualifier} this`
    );
  }
}

function openAdjacentNote(
  plugin: CommandPlugin,
  note: PeriodicNoteCachedMetadata,
  direction: "forwards" | "backwards"
): void {
  const offset = direction === "forwards" ? 1 : -1;
  void plugin.openPeriodicNote(note.granularity, note.date.clone().add(offset, note.granularity));
}

// A command that is available only while the active file is a note of this
// granularity, a loose guess included, and runs on that note.
function onActiveNote(
  app: App,
  plugin: CommandPlugin,
  granularity: Granularity,
  run: (note: PeriodicNoteCachedMetadata) => void
) {
  return (checking: boolean) => {
    const note = plugin.cache.find(app.workspace.getActiveFile()?.path);
    if (note?.granularity !== granularity) return false;
    if (!checking) run(note);
    return true;
  };
}

export function getCommands(
  app: App,
  plugin: CommandPlugin,
  granularity: Granularity
): Command[] {
  const config = displayConfigs[granularity];
  const ids = commandIdsFor(granularity);

  return [
    {
      id: ids.open,
      name: config.labelOpenPresent,
      callback: () => plugin.openPeriodicNote(granularity, window.moment()),
    },
    {
      id: ids.next,
      name: `Jump forwards to closest ${config.periodicity} note`,
      checkCallback: onActiveNote(app, plugin, granularity, (note) =>
        jumpToAdjacentNote(app, plugin, note, "forwards")
      ),
    },
    {
      id: ids.prev,
      name: `Jump backwards to closest ${config.periodicity} note`,
      checkCallback: onActiveNote(app, plugin, granularity, (note) =>
        jumpToAdjacentNote(app, plugin, note, "backwards")
      ),
    },
    {
      id: ids.openNext,
      name: `Open next ${config.periodicity} note`,
      checkCallback: onActiveNote(app, plugin, granularity, (note) =>
        openAdjacentNote(plugin, note, "forwards")
      ),
    },
    {
      id: ids.openPrev,
      name: `Open previous ${config.periodicity} note`,
      checkCallback: onActiveNote(app, plugin, granularity, (note) =>
        openAdjacentNote(plugin, note, "backwards")
      ),
    },
  ];
}
