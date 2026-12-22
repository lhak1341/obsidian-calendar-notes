<script lang="ts">
  import type { Moment } from "moment";
  import { Menu, type HoverParent, type TFile } from "obsidian";
  import { onDestroy, onMount, untrack } from "svelte";

  import { configFor } from "src/calendarSet";
  import { displayConfigs } from "src/granularity";
  import { periodKey, weekRules } from "src/period";
  import { DEFAULT_SETTINGS } from "src/settings/defaults";
  import type { Granularity, IPeriodicNoteController, ISettings } from "src/types";
  import { createCalendarDots } from "../calendarDots";
  import { HOVER_SOURCE_CALENDAR, VIEW_TYPE_CALENDAR } from "../constants";
  import Calendar from "./Calendar.svelte";
  import { askInModal } from "./confirmModal";
  import { createOpenWithConfirm } from "./openWithConfirm";

  // ── Props ──────────────────────────────────────────────────────────────────
  let { plugin, hoverParent }: { plugin: IPeriodicNoteController; hoverParent: HoverParent } =
    $props();

  // untrack: plugin and hoverParent are stable references that never change —
  // these top-level reads are intentionally non-reactive.
  const p = untrack(() => plugin);
  const hover = untrack(() => hoverParent);
  const openWithConfirm = createOpenWithConfirm(askInModal(p.app), () => weekFormat);

  const dots = createCalendarDots<TFile>({
    noteFor: (granularity, date) => p.cache.getPeriodicNote(granularity, date),
    readText: (note) => p.app.vault.cachedRead(note),
  });

  // ── Settings ───────────────────────────────────────────────────────────────
  let showWeekNums = $state(DEFAULT_SETTINGS.showWeekNums);
  let useJapaneseWeekdays = $state(DEFAULT_SETTINGS.useJapaneseWeekdays);
  let shouldConfirmBeforeCreate = $state(DEFAULT_SETTINGS.shouldConfirmBeforeCreate);
  let weekFormat = $state(configFor(DEFAULT_SETTINGS, "week").format);

  const unsubSettings = p.settings.subscribe((s: ISettings) => {
    showWeekNums = s.showWeekNums;
    useJapaneseWeekdays = s.useJapaneseWeekdays;
    dots.setWordsPerDot(s.wordsPerDot);
    shouldConfirmBeforeCreate = s.shouldConfirmBeforeCreate;
    weekFormat = configFor(s, "week").format;
  });

  // Moment's locale and week start are not reactive. A change to either rebuilds
  // the index, so reading them again after a rebuild is enough.
  let rules = $state(weekRules());

  // ── Selected day tracking ──────────────────────────────────────────────────
  let selectedId = $state("");

  function syncSelectedId() {
    const file = p.app.workspace.getActiveFile();
    const meta = p.cache.find(file?.path);
    selectedId = meta ? periodKey(meta.granularity, meta.date) : "";
  }

  // ── Event subscriptions ────────────────────────────────────────────────────
  // Which notes exist comes from the index, after it has changed, so a cell
  // never reads a stale index. An edit only changes the word count of that
  // one note; the dots reread it only if it is on screen.
  const leafRef = p.app.workspace.on("active-leaf-change", syncSelectedId);
  const indexRef = p.app.workspace.on("periodic-notes:index-changed", (paths) => {
    if (paths === null) rules = weekRules();
    dots.notesChanged(paths);
    syncSelectedId();
  });
  const modifyRef = p.app.vault.on("modify", (file) => dots.notesChanged([file.path]));

  onDestroy(() => {
    unsubSettings();
    p.app.workspace.offref(leafRef);
    p.app.workspace.offref(indexRef);
    p.app.vault.offref(modifyRef);
  });

  onMount(syncSelectedId);

  // ── Calendar cells: day and week ───────────────────────────────────────────
  type CellGranularity = Extract<Granularity, "day" | "week">;

  function getNote(granularity: CellGranularity, date: Moment): TFile | null {
    return plugin.cache.getPeriodicNote(granularity, date);
  }

  async function handleClick(granularity: CellGranularity, date: Moment, inNewSplit: boolean) {
    if (await openWithConfirm(granularity, date, plugin, shouldConfirmBeforeCreate, { inNewSplit }))
      selectedId = periodKey(granularity, date);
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
  {selectedId}
  {showWeekNums}
  {useJapaneseWeekdays}
  {weekFormat}
  weekRules={rules}
  {dots}
  onClickDay={(date, inNewSplit) => handleClick("day", date, inNewSplit)}
  onClickWeek={(date, inNewSplit) => handleClick("week", date, inNewSplit)}
  onContextMenuDay={(date, event) => handleContextMenu("day", date, event)}
  onContextMenuWeek={(date, event) => handleContextMenu("week", date, event)}
  onHoverDay={(date, event) => handleHover("day", date, event)}
  onHoverWeek={(date, event) => handleHover("week", date, event)}
/>
