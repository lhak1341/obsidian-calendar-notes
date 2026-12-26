# Calendar Notes

A calendar and periodic notes in one Obsidian plugin: daily, weekly, monthly, quarterly and yearly notes, each with its own folder, name format and template.

Needs Obsidian 1.13 or later.

## What it does

- **Calendar pane.** Click a day or a week number to open its note, or create it. Dots show how long each note is. Hover for a page preview, right-click for the note's menu. Open the pane with the command "Open calendar".
- **Timeline.** A label in the corner of a periodic note says which period it is ("Yesterday", "Last week"). Click it to unfold that week.
- **Task rollover.** When today's note is created, unfinished tasks move over from the most recent daily note before it. See [Rollover](#rollover).
- **Templates**, filled in both when the plugin creates a note and when you create an empty one yourself with a matching name.

## Commands

Each kind of note you turn on adds five commands. For daily notes:

- Open today's daily note
- Open next daily note, Open previous daily note: creates the note if there is none
- Jump forwards to closest daily note, Jump backwards to closest daily note: skips days without a note

All but the first need a daily note to be the active file.

## Settings

Each kind of note has its own page:

| Setting | What it does |
| --- | --- |
| Format | The note's name, in [Moment.js format](https://momentjs.com/docs/#/displaying/format/). It can contain folders: `YYYY/MM/YYYY-MM-DD`. The page warns about a format whose names don't lead back to one date. |
| Folder | Where new notes go. Only notes in this folder count as this kind of note. |
| Template | The note a new one starts from. |
| Open on startup | Opens this note when the vault opens. Only one kind can. |

"Start week on" and "Locale" apply to the whole vault, so other plugins see them too.

### Week numbers

Use matching year and week tokens: `gggg-[W]ww` for your locale's weeks, or `GGGG-[W]WW` for ISO weeks. Mixing in the calendar year (`YYYY-[W]ww`) gives wrong names around New Year.

A weekly note always covers one row of the calendar. If your weeks start on Sunday and the format uses ISO weeks, the row is named after the ISO week of its Monday.

### Dates in frontmatter

A note can also say which period it is for in its frontmatter, whatever it is called. This wins over its name:

```yaml
day: 2026-03-04
```

The other keys are `week` (`2026-W10`), `month` (`2026-03`), `quarter` (`2026-Q1`) and `year` (`2026`). The note still has to be in that kind's folder.

## Rollover

Off by default. Turn it on under Daily notes, and set the heading it works on (`# Plan` by default).

- To do `[ ]`, in progress `[/]` and delegated `[>]` tasks move, with everything indented under them. Any other mark stays behind, such as done `[x]` or cancelled `[-]`.
- A task in a callout arrives as a plain one. The callout stays.
- Only today's note receives tasks. If something goes wrong partway, a task ends up in both notes, never in neither.

## Template variables

| In | Variables |
| --- | --- |
| Every note | `{{title}}`, `{{date}}`, `{{time}}` |
| Daily | `{{yesterday}}`, `{{tomorrow}}`, `{{date:FORMAT}}`, `{{time:FORMAT}}`, and offsets such as `{{date+1d:FORMAT}}` |
| Weekly | `{{monday:FORMAT}}` to `{{sunday:FORMAT}}` |
| Monthly, quarterly, yearly | `{{month}}`, `{{quarter}}` or `{{year}}` for the note's own kind, with an optional offset and format: `{{month+1M:MMMM}}` |

In an offset, `M` is months and `m` is minutes.

## For other plugins

```js
const api = app.plugins.plugins["obsidian-calendar-notes"]?.api;
api?.getDailyNote("2026-03-04");               // TFile or null
await api?.getOrCreateDailyNote("2026-03-04"); // null: it failed, and the user has been told
app.workspace.on("calendar-notes:changed", () => {}); // look again
```

Look `api` up each time instead of keeping it: it goes away when this plugin is turned off or reloaded, and the event fires then too. The contract is in [`src/api.ts`](src/api.ts).

## Install from source

```
bun install
bun run build
```

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/obsidian-calendar-notes/`, then turn the plugin on in Obsidian's settings.

## Credits

Built on [Periodic Notes](https://github.com/liamcain/obsidian-periodic-notes) and [Calendar](https://github.com/liamcain/obsidian-calendar-plugin) by Liam Cain. MIT licensed.
