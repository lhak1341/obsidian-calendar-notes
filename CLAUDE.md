# obsidian-calendar-notes

House conventions for Obsidian plugin repos live in the `obsidian-plugin-dev` skill.
The domain glossary is `CONTEXT.md`: where a skill says `GLOSSARY.md`, use that file and
don't create a second one.
Repo-specific gotchas below.

- `bun run build` runs esbuild **and** eslint; errors surface as `ERROR` lines and an
  `X ERRORS` count in the COMPLETED summary — a clean esbuild pass doesn't mean lint passed.
- `bun run dev` silently writes build output to `undefined.obsidian/` in the repo root if
  `TEST_VAULT` isn't set. Set it to a trailing-slash vault path.
- Live checks go to the git-ignored test vault `calendar-notes-test-vault/` in the repo
  root (vault name `calendar-notes-test-vault`; open it in Obsidian once per machine).
  `bun run deploy` targets the real vault, so deploy with
  `bun run build && OBSIDIAN_VAULT_DIR="$PWD/calendar-notes-test-vault/.obsidian/plugins" bun run scripts/deploy.mjs`,
  then `obsidian vault=calendar-notes-test-vault plugin:reload id=obsidian-calendar-notes`.
  Rollover fills only today's note, so a scratch note with an old date never triggers it:
  point `day.folder` at a scratch folder instead (this also keeps the nearest-earlier lookup
  off other notes), and wait out the 300 ms reindex debounce before checking.
- The real vault's daily and weekly templates are Templater scripts: they prompt for a date,
  rename and move the note, and name weeks `GGGG-[w]WW`, so `week.format` must stay ISO there.
  The test vault has no Templater, so a passing check there says nothing about them. Leave
  creating today's note in the real vault to the user: it blocks on the prompt and rollover
  moves real tasks. Reloading the plugin creates it too if a kind has `openAtStartup` on, so
  read the vault's `data.json` before a reload.
- In a live check, change week start and locale through
  `p.settingsTab.setControlValue("vault:weekStart", "monday")`, the path the UI takes; to undo,
  set `"locale"` / `"system-default"`, then `app.vault.setConfig(key, undefined)` if the key
  was unset, which leaves `app.json` as it was.
- Moment never announces a locale or week-start change, and a moment keeps the rules it was
  made with. `weekRules()` (`src/period.ts`) is the one list of those inputs: the index is
  stale when it changes, and the calendar redraws from it after the rebuild. Add a new moment
  input there. Code that changes one must call `plugin.refreshIndexSoon()`, and code that
  keeps a date must re-localize it before formatting (`inCurrentLocale` in `Calendar.svelte`).
- The settings tab (`src/settings/index.ts`) is declarative `getSettingDefinitions()`, no
  Svelte; every control key routes through `src/settings/controlKeys.ts`. Never call
  `update()` from a keystroke: it rebuilds the row and drops the input being typed in.
  Every `.svelte` file uses Svelte 5 runes.
- `vitest.config.ts` runs jsdom globally and aliases `obsidian` to an empty
  `src/__mocks__/obsidian.ts`, so code that reaches `instanceof TFile` or `new Notice`
  throws under test — keep those branches out of the unit under test.
  `src/__mocks__/setupMoment.ts` (vitest `setupFiles`) sets `window.moment` for every
  test; other Obsidian-runtime globals are NOT polyfilled. A one-off probe of `src/` under
  plain `bun` needs both stand-ins too: set `window.moment` before a dynamic `import()`, and
  `--preload` a `Bun.plugin` that defines the `obsidian` module.
  ESLint bans value imports of `moment` in `src/**/*.ts` (it ships with Obsidian; an
  import bundles a second copy) — use `window.moment`, `import type` is fine. Svelte
  files aren't covered by that rule.
- No App/Vault fake exists (see above) — pure-logic modules that need vault/plugin I/O
  should take narrow function-shaped ports as params instead (e.g. `noteCreation.ts`'s
  `NoteCreationPorts`, `api.ts`'s `ApiPorts`), so tests stub plain functions
  rather than building an `App`/`Vault` fake.
- Every note-creation trigger funnels through `src/noteCreation.ts`: command, ribbon
  icon, calendar click, next/prev nav and startup auto-open via `getOrCreatePeriodicNote`
  in `src/main.ts` (-> `getOrCreate`), and hand-made empty files via the cache's
  `periodic-notes:empty-note-created` event (-> `seed`). Hook creation-time behavior
  (template, rollover, write order, failure notices) there, not in `main.ts` or callers.
  The Obsidian side of the ports is `src/obsidianNoteCreationPorts.ts` (forwards only).
- `plugin.api` (`src/api.ts`) and the `calendar-notes:changed` workspace event are the only
  things other plugins may use, and a change to either breaks them with no error in this repo:
  `obsidian-linear-calendar` (`src/DailyNotes.ts`, plugin id `lhak-linear-calendar`) and `obsidian-lhak-task`
  (`src/obsidian/calendar-notes.ts`) each keep their own copy of the types. The event is on the
  workspace because a subscription on `api` would die with a reload.
- When a view looks again is decided in one plain module, tested directly, never in a
  `.svelte` file: `src/calendar/calendarDots.ts` for dots (`CalendarPane` only forwards
  events, the grid only says which periods are on screen), `src/timeline/timeline.ts` for a
  pane's timeline. The timeline listens only while its store is subscribed, which is what
  cleans up after a closed pane: add a trigger to `onChange` in `manager.ts`, never through
  the plugin's `registerEvent`.
- A file change in a background pane fires `layout-change` but no `file-open`.
- `src/today.ts` is the one clock for "today". It announces day changes only; subscribe to it
  instead of starting a timer.
- Never format, parse or compare a period's date directly. Name a period with `periodDate` and
  compare with `periodKey` (`src/period.ts`); read a note's name back with `readNoteName` and
  judge a format with `judgeFormat` (`src/noteName.ts`). Moment fills whatever a name leaves
  out from today, so a direct parse of `2023/01.md`'s basename gives this year. A Sunday-start week opens on the last day of the
  previous ISO week, so formatting its first day names the wrong week. Test week code on
  Sunday 2027-01-03 (locale W02, its row's ISO W01, its own ISO week 2026-W53); on most 2026
  dates the two numberings agree and hide the bug.
- Keep Moment in the note index. Storing plain `YYYY-MM-DD` period starts was tried and dropped
  (2026-12): every consumer turned them back into Moments, `isStale` had to stay because week
  starts depend on the locale, and a Sunday week's first day names the wrong ISO week.
- `PeriodicNoteIndex` decides when it is out of date (`isStale`). Any new setting that `decide`
  or `periodKey` depends on must go in its `fingerprintOf`, or changing it leaves the index
  stale. Settings store updates trigger the check themselves.
- The settings UI edits the store's settings object in place (`writeControl` in
  `controlKeys.ts`), so never keep a reference as "previous settings" — compare a
  fingerprint or clone (`createSettingsEffectsTracker`). Live-check settings logic with
  `p.settings.update(s => { s.day.folder = "x"; return s })`; spread-copies hide the bug.
