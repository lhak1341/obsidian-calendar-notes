import { App, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import { get } from "svelte/store";

import { DEFAULT_FORMAT } from "src/constants";
import { displayConfigs } from "src/granularity";
import { judgeFormat, type FormatVerdict } from "src/noteName";
import { frontmatterDateLine } from "src/templateEngine";
import { granularities, type Granularity } from "src/types";

import type WeeklyNotesPlugin from "../main";
import { readControl, writeControl, type SettingsPorts } from "./controlKeys";
import {
  configureGlobalMomentLocale,
  getLocalizationSettings,
  type IWeekStartOption,
} from "./localization";
import { getLocaleOptions, getWeekStartOptions } from "./utils";
import { validateFolder, validateTemplate } from "./validation";

export type { ISettings } from "src/types";

// What the format row says under the preview, above the frontmatter advice.
function formatWarning(verdict: FormatVerdict, granularity: Granularity): string | null {
  if (verdict === "needs-folders") {
    return "The folders are part of the date, so a note moved out of them is no longer recognized. To move notes freely, include this in the frontmatter of your template:";
  }
  if (verdict === "unreadable") {
    return `Some names in this format don't lead back to one ${granularity}. To use it anyway, include this in the frontmatter of your template:`;
  }
  return null;
}

const VAULT_WIDE = "Applies to the whole vault, so other plugins see it too.";

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Declarative tab (Obsidian 1.13+): Obsidian renders the rows and indexes
// every one of them, sub-pages included, in the settings search. Values are
// read and written by key through controlKeys.ts.
export class PeriodicNotesSettingsTab extends PluginSettingTab {
  private readonly ports: SettingsPorts;

  constructor(readonly app: App, readonly plugin: WeeklyNotesPlugin) {
    super(app, plugin);
    this.ports = {
      getSettings: () => get(plugin.settings),
      updateSettings: (fn) => plugin.settings.update(fn),
      getVaultConfig: (key) => getLocalizationSettings(app)[key],
      setVaultConfig: (key, value) => {
        app.vault.setConfig(key, value);
        const { localeOverride, weekStart } = getLocalizationSettings(app);
        configureGlobalMomentLocale(localeOverride, weekStart as IWeekStartOption);
        plugin.refreshIndexSoon();
      },
    };
  }

  getControlValue(key: string): unknown {
    return readControl(key, this.ports);
  }

  setControlValue(key: string, value: unknown): void {
    writeControl(key, value, this.ports);
    // The heading row is shown only while rollover is on.
    if (key === "rolloverUnfinishedTasks") this.refreshDomState();
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      ...granularities.map((granularity) => this.periodicPage(granularity)),
      {
        type: "group",
        heading: "Calendar",
        items: [
          {
            name: "Show timeline on periodic notes",
            desc: "Adds a collapsible timeline to the top-right of all periodic notes",
            control: { type: "toggle", key: "enableTimelineComplication" },
          },
          {
            name: "Show week numbers",
            desc: "Show week numbers in the left column of the calendar",
            control: { type: "toggle", key: "showWeekNums" },
          },
          {
            name: "Japanese weekday labels",
            desc: "Show weekdays as single kanji characters (日/月/火/水/木/金/土)",
            control: { type: "toggle", key: "useJapaneseWeekdays" },
          },
          {
            name: "Confirm before creating note",
            desc: "Ask before a click in the calendar creates a periodic note that does not exist yet",
            control: { type: "toggle", key: "shouldConfirmBeforeCreate" },
          },
          {
            name: "Words per dot",
            desc: "Number of words in a note for each dot under its day (0 hides the dots)",
            control: {
              type: "text",
              key: "wordsPerDot",
              placeholder: "250",
              validate: (value) =>
                /^\d+$/.test(value.trim()) ? undefined : "Enter a whole number, 0 to hide the dots",
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Localization",
        items: [
          {
            name: "Start week on",
            desc: `The first day of the week in the calendar and in week numbers. ${VAULT_WIDE}`,
            control: {
              type: "dropdown",
              key: "vault:weekStart",
              options: Object.fromEntries(getWeekStartOptions().map((o) => [o.value, o.label])),
            },
          },
          {
            name: "Locale",
            desc: `The language of dates in the calendar and in note names. ${VAULT_WIDE}`,
            control: {
              type: "dropdown",
              key: "vault:localeOverride",
              options: Object.fromEntries(getLocaleOptions().map((o) => [o.value, o.label])),
            },
          },
        ],
      },
    ];
  }

  private periodicPage(granularity: Granularity): SettingDefinitionItem {
    const { periodicity } = displayConfigs[granularity];
    const config = () => get(this.plugin.settings)[granularity];
    const items: SettingDefinitionItem[] = [
      {
        name: "Enabled",
        desc: `Create and open ${periodicity} notes`,
        control: { type: "toggle", key: `${granularity}.enabled` },
      },
      {
        name: "Format",
        desc: "Date format of the note name",
        aliases: ["date format", "file name"],
        render: (setting) => this.renderFormat(setting, granularity),
      },
      {
        name: "Folder",
        desc: `New ${periodicity} notes will be placed here`,
        control: {
          type: "folder",
          key: `${granularity}.folder`,
          includeRoot: true,
          placeholder: "Vault root",
          validate: (value) => validateFolder(this.app, value) || undefined,
        },
      },
      {
        name: "Template",
        desc: `The note a new ${periodicity} note starts from`,
        control: {
          type: "file",
          key: `${granularity}.templatePath`,
          placeholder: "No template",
          filter: (file) => file.extension === "md",
          validate: (value) => validateTemplate(this.app, value) || undefined,
        },
      },
      {
        name: "Open on startup",
        desc: `Opens your ${periodicity} note whenever you open this vault. Only one kind of note can.`,
        control: { type: "toggle", key: `${granularity}.openAtStartup` },
      },
    ];
    if (granularity === "day") {
      items.push(
        {
          name: "Roll over unfinished tasks",
          aliases: ["rollover"],
          desc: "When today's daily note is created, move unfinished checkboxes out of the section below from the nearest previous daily note",
          control: { type: "toggle", key: "rolloverUnfinishedTasks" },
        },
        {
          name: "Rollover section heading",
          desc: 'The exact heading line to move unfinished tasks from and into, e.g. "# Plan"',
          visible: () => get(this.plugin.settings).rolloverUnfinishedTasks,
          control: { type: "text", key: "rolloverHeading", placeholder: "# Plan" },
        }
      );
    }

    return {
      type: "page",
      name: `${capitalize(periodicity)} notes`,
      desc: `Format, folder and template of ${periodicity} notes`,
      displayValue: () => {
        const c = config();
        return c?.enabled ? c.format || DEFAULT_FORMAT[granularity] : "Off";
      },
      status: () => {
        const c = config();
        if (!c?.enabled || !c.format) return null;
        const verdict = judgeFormat(c.format, granularity);
        return verdict === "unreadable" || verdict === "illegal" ? "warning" : null;
      },
      items,
    };
  }

  // A render row, not a text control: a control's validate can only reject a
  // value, while this shows a live preview and keeps the parse warnings soft.
  // The preview is updated in place: calling update() from a keystroke would
  // rebuild the row and throw away the input being typed in.
  private renderFormat(setting: Setting, granularity: Granularity): void {
    const key = `${granularity}.format`;
    const fallback = DEFAULT_FORMAT[granularity];
    const desc = setting.descEl;
    desc.empty();
    desc.createEl("a", {
      text: "Syntax reference",
      href: "https://momentjs.com/docs/#/displaying/format/",
    });
    const previewLine = desc.createDiv({ text: "Your current syntax looks like this: " });
    const preview = previewLine.createEl("b", { cls: "u-pop" });
    const error = desc.createDiv({ cls: "has-error" });
    const warning = desc.createDiv({ cls: "periodic-notes-format-warning" });

    const show = (format: string, input: HTMLInputElement) => {
      preview.setText(window.moment().format(format || fallback));
      const verdict = judgeFormat(format || fallback, granularity);
      const illegal = verdict === "illegal";
      error.setText(illegal ? "Format gives names with illegal characters or reserved words" : "");
      input.toggleClass("has-error", illegal);
      warning.empty();
      const text = formatWarning(verdict, granularity);
      if (!text) return;
      warning.createDiv({ text });
      warning.createEl("pre").createEl("code", { text: frontmatterDateLine(granularity) });
    };

    setting.addText((text) => {
      const initial = String(readControl(key, this.ports) ?? "");
      text.inputEl.spellcheck = false;
      text
        .setPlaceholder(fallback)
        .setValue(initial)
        .onChange((value) => {
          writeControl(key, value, this.ports);
          show(value, text.inputEl);
        });
      show(initial, text.inputEl);
    });
  }
}
