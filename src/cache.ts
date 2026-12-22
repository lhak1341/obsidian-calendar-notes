import type { Moment } from "moment";
import {
  App,
  Component,
  parseFrontMatterEntry,
  TAbstractFile,
  TFile,
  type CachedMetadata,
} from "obsidian";
import { get, type Readable } from "svelte/store";

import { isNoteCandidate, type MatchInput, type ResolveReason } from "./cacheDecision";
import { PeriodicNoteIndex } from "./periodicNoteIndex";
import {
  granularities,
  type Granularity,
  type INoteIndex,
  type ISettings,
  type PeriodicNoteCachedMetadata,
} from "./types";

// Feeds the PeriodicNoteIndex from vault and metadata events. What belongs in the
// index, when it is stale, and the queries all live in the index.
// Every change to the index is announced once as `periodic-notes:index-changed`
// with the affected paths, or with null after a full (re)build.
export class PeriodicNotesCache extends Component implements INoteIndex {
  private index: PeriodicNoteIndex;

  constructor(readonly app: App, readonly settingsStore: Readable<ISettings>) {
    super();
    this.index = new PeriodicNoteIndex(() => get(this.settingsStore));

    this.app.workspace.onLayoutReady(() => {
      console.info("[Periodic Notes] initializing cache");
      this.rebuild();
      this.registerEvent(this.app.vault.on("create", this.resolveCreate, this));
      this.registerEvent(this.app.vault.on("rename", this.resolveRename, this));
      this.registerEvent(this.app.vault.on("delete", this.resolveDelete, this));
      this.registerEvent(
        this.app.metadataCache.on("changed", this.resolveChangedMetadata, this)
      );
    });
  }

  // Rebuilds the index if the settings, locale or week start it was built from
  // have changed. Before the first build there is nothing to refresh.
  public refresh(): void {
    if (!this.index.isStale()) return;
    console.info("[Periodic Notes] rebuilding index");
    this.rebuild();
  }

  private rebuild(): void {
    this.index.rebuild(this.app.vault.getMarkdownFiles().map((file) => this.matchInput(file)));
    this.announce(null);
  }

  private announce(paths: string[] | null): void {
    this.app.workspace.trigger("periodic-notes:index-changed", paths);
  }

  private frontmatterOf(file: TFile, cache?: CachedMetadata | null): MatchInput["frontmatter"] {
    const frontmatter = (cache ?? this.app.metadataCache.getFileCache(file))?.frontmatter;
    const out: MatchInput["frontmatter"] = {};
    for (const granularity of granularities) {
      const value: unknown = parseFrontMatterEntry(frontmatter, granularity);
      if (typeof value === "string" || typeof value === "number") out[granularity] = value;
    }
    return out;
  }

  // Every metadata change in the vault lands here; only files that are already
  // indexed or carry a periodic frontmatter key can change the answer, so skip
  // the rest instead of loosely filename-matching every edited note.
  private resolveChangedMetadata(file: TFile, _data: string, cache: CachedMetadata): void {
    const frontmatter = this.frontmatterOf(file, cache);
    if (!this.index.find(file.path) && Object.keys(frontmatter).length === 0) return;
    if (this.update(file, "metadata", frontmatter)) this.announce([file.path]);
  }

  private resolveCreate(file: TAbstractFile): void {
    if (file instanceof TFile && this.update(file, "create")) this.announce([file.path]);
  }

  private resolveRename(file: TAbstractFile, oldPath: string): void {
    if (file instanceof TFile) {
      const removed = this.index.remove(oldPath);
      const added = this.update(file, "rename");
      if (removed || added) this.announce([oldPath, file.path]);
    }
  }

  private resolveDelete(file: TAbstractFile): void {
    const removed =
      file instanceof TFile
        ? this.index.remove(file.path)
          ? [file.path]
          : []
        : this.index.removeUnder(file.path);
    if (removed.length) this.announce(removed);
  }

  private matchInput(file: TFile, frontmatter = this.frontmatterOf(file)): MatchInput {
    return {
      path: file.path,
      basename: file.basename,
      extension: file.extension,
      size: file.stat.size,
      frontmatter,
    };
  }

  // Returns whether the index changed; the caller announces it.
  private update(
    file: TFile,
    reason: ResolveReason,
    frontmatter?: MatchInput["frontmatter"]
  ): boolean {
    // Checked before the frontmatter lookup: attachments are never notes.
    if (!isNoteCandidate(file.extension)) return false;
    const { changed, seed } = this.index.update(this.matchInput(file, frontmatter), reason);
    if (seed) this.app.workspace.trigger("periodic-notes:empty-note-created", file, seed);
    return changed;
  }

  public getPeriodicNote(granularity: Granularity, targetDate: Moment): TFile | null {
    const path = this.index.pathForPeriod(granularity, targetDate);
    if (!path) return null;
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  }

  public getPeriodicNotes(
    granularity: Granularity,
    targetDate: Moment,
    includeFinerGranularities = false
  ): PeriodicNoteCachedMetadata[] {
    return this.index.getPeriodicNotes(granularity, targetDate, includeFinerGranularities);
  }

  public isPeriodic(targetPath: string, granularity?: Granularity): boolean {
    return this.index.isPeriodic(targetPath, granularity);
  }

  public find(filePath: string | undefined): PeriodicNoteCachedMetadata | null {
    return this.index.find(filePath);
  }

  public findAdjacent(
    filePath: string,
    direction: "forwards" | "backwards"
  ): PeriodicNoteCachedMetadata | null {
    return this.index.findAdjacent(filePath, direction);
  }

  public findNearestBefore(
    granularity: Granularity,
    targetDate: Moment
  ): PeriodicNoteCachedMetadata | null {
    return this.index.findNearestBefore(granularity, targetDate);
  }
}
