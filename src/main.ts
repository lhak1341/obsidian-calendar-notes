import type { Moment } from "moment";
import { addIcon, debounce, Notice, Plugin, type TFile } from "obsidian";
import { get, writable } from "svelte/store";

import { createApi, type CalendarNotesApi } from "./api";
import { PeriodicNotesCache } from "./cache";
import { HOVER_SOURCE_CALENDAR, VIEW_TYPE_CALENDAR } from "./calendar/constants";
import { CalendarView } from "./calendar/view";
import { commandIds, getCommands } from "./commands";
import { activeGranularities, displayConfigs, iconId } from "./granularity";
import {
  calendarDayIcon,
  calendarMonthIcon,
  calendarWeekIcon,
  calendarQuarterIcon,
  calendarYearIcon,
} from "./icons";
import { addLegacySettingsCompat, type SettingsStore } from "./legacySettingsCompat";
import { showFileMenu } from "./modal";
import { createNoteCreation, type NoteCreation } from "./noteCreation";
import { obsidianNoteCreationPorts } from "./obsidianNoteCreationPorts";
import { type ISettings, PeriodicNotesSettingsTab } from "./settings";
import { initializeLocaleConfigOnce } from "./settings/localization";
import {
  migrateLegacySettings,
  type LegacyPluginData,
} from "./settings/migrateLegacySettings";
import {
  findStartupNoteConfig,
  hasLegacyDailyNoteSettings,
} from "./settings/utils";
import { createSettingsEffectsTracker } from "./settingsEffects";
import { NLDNavigator } from "./switcher/navigator";
import TimelineManager from "./timeline/manager";
import {
  granularities,
  type Granularity,
  type IOpenOpts,
  type IPeriodicNoteController,
} from "./types";
import { isMetaPressed } from "./utils";

export default class PeriodicNotesPlugin extends Plugin implements IPeriodicNoteController {
  public settings!: SettingsStore;
  private ribbonEl: HTMLElement | null = null;

  // For other plugins. Null until everything it uses is up, and again after unload.
  public api: CalendarNotesApi | null = null;

  public cache!: PeriodicNotesCache;
  private noteCreation!: NoteCreation;
  private settingsTab!: PeriodicNotesSettingsTab;
  private settingsEffects = createSettingsEffectsTracker();
  // Called after any change to the settings, locale or week start; the index
  // knows whether it matters. A keystroke in a format or folder field changes the
  // stored value each time, so a rebuild waits until typing pauses.
  public readonly refreshIndexSoon = debounce(() => this.cache?.refresh(), 300, true);

  unload(): void {
    this.refreshIndexSoon.cancel();
    this.settingsTab?.hide();
    super.unload();
    this.api = null;
    this.app.workspace.trigger("calendar-notes:changed");
  }

  async onload(): Promise<void> {
    addIcon(iconId("day"), calendarDayIcon);
    addIcon(iconId("week"), calendarWeekIcon);
    addIcon(iconId("month"), calendarMonthIcon);
    addIcon(iconId("quarter"), calendarQuarterIcon);
    addIcon(iconId("year"), calendarYearIcon);

    this.settings = addLegacySettingsCompat(writable<ISettings>());
    await this.loadSettings();
    this.register(this.settings.subscribe(this.onUpdateSettings.bind(this)));

    this.registerEvent(
      this.app.workspace.on("periodic-notes:empty-note-created", (file, match) => {
        void this.noteCreation.seed(file, match);
      })
    );

    initializeLocaleConfigOnce(this.app);

    this.ribbonEl = null;
    this.cache = new PeriodicNotesCache(this.app, this.settings);
    this.noteCreation = createNoteCreation(obsidianNoteCreationPorts(this.app, this.cache), () =>
      get(this.settings)
    );
    // Without this the cache's registered events outlive a plugin disable.
    this.addChild(this.cache);
    this.addChild(new TimelineManager(this.app, this));

    this.openPeriodicNote = this.openPeriodicNote.bind(this);

    // Registered only now: when the plugin loads while a calendar tab is open
    // (an update, a reload), Obsidian builds the view right away, and the view
    // reads the settings store and the cache.
    this.registerView(VIEW_TYPE_CALENDAR, (leaf) => new CalendarView(leaf, this));
    this.registerHoverLinkSource(HOVER_SOURCE_CALENDAR, {
      display: "Calendar Notes",
      defaultMod: true,
    });
    this.settingsTab = new PeriodicNotesSettingsTab(this.app, this);
    this.addSettingTab(this.settingsTab);

    this.configureRibbonIcons();
    this.configureCommands();

    this.addCommand({
      id: "show-date-switcher",
      name: "Show date switcher...",
      checkCallback: (checking: boolean) => {
        if (!this.app.plugins.getPlugin("nldates-obsidian")) {
          return false;
        }
        if (checking) {
          // Any open leaf is enough — NLDNavigator opens the target note itself and
          // treats the active file as optional, so it needs no editor or markdown view.
          return !!this.app.workspace.getMostRecentLeaf();
        }
        new NLDNavigator(this.app, this).open();
      },
    });

    this.addCommand({
      id: "open-calendar",
      name: "Open calendar",
      callback: () => this.activateCalendarView(),
    });

    this.publishApi();

    this.app.workspace.onLayoutReady(() => {
      const startupNoteConfig = findStartupNoteConfig(this.settings);
      if (startupNoteConfig) {
        this.openPeriodicNote(startupNoteConfig.granularity, window.moment());
      }
    });
  }

  private publishApi(): void {
    const { workspace } = this.app;
    this.api = createApi({
      dailyNotesEnabled: () => get(this.settings).day?.enabled ?? false,
      findDailyNote: (date) => this.cache.getPeriodicNote("day", date),
      getOrCreateDailyNote: (date) => this.getOrCreatePeriodicNote("day", date),
      notify: (message) => {
        new Notice(`Calendar Notes: ${message}`);
      },
    });
    this.registerEvent(
      workspace.on("periodic-notes:index-changed", () => workspace.trigger("calendar-notes:changed"))
    );
    // On a reload the index was already built above, before anyone could ask.
    workspace.trigger("calendar-notes:changed");
  }

  private configureRibbonIcons() {
    this.ribbonEl?.detach();

    const enabled = activeGranularities(get(this.settings));
    if (enabled.length) {
      const granularity = enabled[0];
      const config = displayConfigs[granularity];
      this.ribbonEl = this.addRibbonIcon(
        iconId(granularity),
        config.labelOpenPresent,
        (e: MouseEvent) => {
          if (e.type !== "auxclick") {
            this.openPeriodicNote(granularity, window.moment(), {
              inNewSplit: isMetaPressed(e),
            });
          }
        }
      );
      this.registerDomEvent(this.ribbonEl, "contextmenu", (e: MouseEvent) => {
        e.preventDefault();
        showFileMenu(this, {
          x: e.pageX,
          y: e.pageY,
        });
      });
    }
  }

  private configureCommands() {
    const s = get(this.settings);

    // Remove disabled commands
    granularities
      .filter((granularity) => !s[granularity]?.enabled)
      .forEach((granularity: Granularity) => {
        commandIds(granularity).forEach((id) =>
          this.app.commands.removeCommand(`${this.manifest.id}:${id}`)
        );
      });

    // Register enabled commands
    activeGranularities(s).forEach((granularity: Granularity) => {
      getCommands(this.app, this, granularity).forEach(this.addCommand.bind(this));
    });
  }

  async loadSettings(): Promise<void> {
    const savedData = (await this.loadData()) as (LegacyPluginData & Partial<ISettings>) | null;
    this.settings.set(migrateLegacySettings(savedData, hasLegacyDailyNoteSettings(this.app)));
  }

  private async onUpdateSettings(newSettings: ISettings): Promise<void> {
    const effects = this.settingsEffects.next(newSettings);

    await this.saveData(newSettings);
    if (effects.reconfigure) {
      this.configureCommands();
      this.configureRibbonIcons();
    }
    this.refreshIndexSoon();

    this.app.workspace.trigger("periodic-notes:settings-updated");
  }

  public async activateCalendarView(): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_CALENDAR);
    if (existing.length > 0) {
      workspace.revealLeaf(existing[0]);
      return;
    }
    const leaf = workspace.getRightLeaf(false);
    if (leaf) {
      await leaf.setViewState({ type: VIEW_TYPE_CALENDAR, active: true });
      workspace.revealLeaf(leaf);
    }
  }

  public getOrCreatePeriodicNote(granularity: Granularity, date: Moment): Promise<TFile | null> {
    return this.noteCreation.getOrCreate(granularity, date);
  }

  public async openPeriodicNote(
    granularity: Granularity,
    date: Moment,
    opts?: IOpenOpts
  ): Promise<boolean> {
    const { inNewSplit = false } = opts ?? {};
    const { workspace } = this.app;
    const file = await this.getOrCreatePeriodicNote(granularity, date);
    if (!file) return false;

    const leaf = inNewSplit ? workspace.getLeaf("split") : workspace.getLeaf(false);
    await leaf.openFile(file, { active: true });
    return true;
  }
}
