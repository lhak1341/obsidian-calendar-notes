<script lang="ts">
  import type { Moment } from "moment";
  import { Menu, type HoverParent, type TFile } from "obsidian";
  import { onDestroy, onMount, untrack } from "svelte";

  import { displayConfigs } from "src/granularity";
  import { DEFAULT_SETTINGS } from "src/settings/defaults";
  import type { Granularity, IPeriodicNoteController, ISettings } from "src/types";
  import { HOVER_SOURCE_CALENDAR, VIEW_TYPE_CALENDAR } from "../constants";
  import { createWordCountSource } from "../sources/wordCount";
  import Calendar from "./Calendar.svelte";
  import { askInModal } from "./confirmModal";
  import { createOpenWithConfirm } from "./openWithConfirm";
  import { dayUID, weekUID } from "./types";

  // ── Props ──────────────────────────────────────────────────────────────────
  let { plugin, hoverParent }: { plugin: IPeriodicNoteController; hoverParent: HoverParent } =
    $props();

  // untrack: plugin and hoverParent are stable references that never change —
  // these top-level reads are intentionally non-reactive.
  const p = untrack(() => plugin);
  const hover = untrack(() => hoverParent);
  const openWithConfirm = createOpenWithConfirm(askInModal(p.app));

  // ── Settings ───────────────────────────────────────────────────────────────
  let showWeekNums = $state(DEFAULT_SETTINGS.showWeekNums);
  let useJapaneseWeekdays = $state(DEFAULT_SETTINGS.useJapaneseWeekdays);
  let wordsPerDot = $state(DEFAULT_SETTINGS.wordsPerDot);
  let shouldConfirmBeforeCreate = $state(DEFAULT_SETTINGS.shouldConfirmBeforeCreate);

  const unsubSettings = p.settings.subscribe((s: ISettings) => {
    showWeekNums = s.showWeekNums;
    useJapaneseWeekdays = s.useJapaneseWeekdays;
    wordsPerDot = s.wordsPerDot;
    shouldConfirmBeforeCreate = s.shouldConfirmBeforeCreate;
  });

  // ── Dot source ─────────────────────────────────────────────────────────────
  const getDots = $derived(createWordCountSource(p.app.vault, () => wordsPerDot));

  // ── Selected day tracking ──────────────────────────────────────────────────
  let selectedId = $state("");
  let calendarRef: Calendar | null = null;

  function syncSelectedId() {
    const file = p.app.workspace.getActiveFile();
    if (!file) { selectedId = ""; return; }
    const meta = p.cache.find(file.path);
    if (!meta) { selectedId = ""; return; }
    if (meta.granularity === "day") selectedId = dayUID(meta.date);
    else if (meta.granularity === "week") selectedId = weekUID(meta.date);
    else selectedId = "";
  }

  // ── Event subscriptions ────────────────────────────────────────────────────
  // Which notes exist comes from the index, after it has changed, so a cell
  // never reads a stale index. An edit only changes the word count of that
  // one note; the calendar rereads it only if it is on screen.
  const leafRef = p.app.workspace.on("active-leaf-change", syncSelectedId);
  const indexRef = p.app.workspace.on("periodic-notes:index-changed", (paths) => {
    calendarRef?.refresh(paths);
    syncSelectedId();
  });
  const modifyRef = p.app.vault.on("modify", (file) => calendarRef?.refresh([file.path]));

  onDestroy(() => {
    unsubSettings();
    p.app.workspace.offref(leafRef);
    p.app.workspace.offref(indexRef);
    p.app.vault.offref(modifyRef);
  });

  onMount(syncSelectedId);

  // ── Calendar cells: day and week ───────────────────────────────────────────
  type CellGranularity = Extract<Granularity, "day" | "week">;
  const uidFor: Record<CellGranularity, (date: Moment) => string> = {
    day: dayUID,
    week: weekUID,
  };

  function getNote(granularity: CellGranularity, date: Moment): TFile | null {
    return plugin.cache.getPeriodicNote(granularity, date);
  }

  async function handleClick(granularity: CellGranularity, date: Moment, inNewSplit: boolean) {
    if (await openWithConfirm(granularity, date, plugin, shouldConfirmBeforeCreate, { inNewSplit }))
      selectedId = uidFor[granularity](date);
  }

  // Our Open/Create item, then, for an existing note, the items Obsidian and
  // other plugins add to a file's menu (rename, delete, reveal, ...).
  function handleContextMenu(granularity: CellGranularity, date: Moment, event: MouseEvent) {
    const { periodicity } = displayConfigs[granularity];
    const note = getNote(granularity, date);
    const menu = new Menu();
    menu.addItem((item) =>
      item
        .setTitle(`${note ? "Open" : "Create"} ${periodicity} note`)
        .setIcon(note ? "file" : "file-plus")
        .onClick(() => {
          plugin.openPeriodicNote(granularity, date);
        })
    );
    if (note) p.app.workspace.trigger("file-menu", menu, note, VIEW_TYPE_CALENDAR);
    menu.showAtMouseEvent(event);
  }

  // Page preview of an existing note, under the user's Page preview settings.
  function handleHover(granularity: CellGranularity, date: Moment, event: PointerEvent) {
    const note = getNote(granularity, date);
    if (!note || !(event.currentTarget instanceof HTMLElement)) return;
    p.app.workspace.trigger("hover-link", {
      event,
      source: HOVER_SOURCE_CALENDAR,
      hoverParent: hover,
      targetEl: event.currentTarget,
      linktext: note.path,
      sourcePath: "",
    });
  }
</script>

<Calendar
  bind:this={calendarRef}
  {selectedId}
  {showWeekNums}
  {useJapaneseWeekdays}
  {getDots}
  getNoteForDate={(date) => getNote("day", date)}
  getNoteForWeek={(date) => getNote("week", date)}
  onClickDay={(date, inNewSplit) => handleClick("day", date, inNewSplit)}
  onClickWeek={(date, inNewSplit) => handleClick("week", date, inNewSplit)}
  onContextMenuDay={(date, event) => handleContextMenu("day", date, event)}
  onContextMenuWeek={(date, event) => handleContextMenu("week", date, event)}
  onHoverDay={(date, event) => handleHover("day", date, event)}
  onHoverWeek={(date, event) => handleHover("week", date, event)}
/>
