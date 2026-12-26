# Domain glossary

**Period** — the day, week, month, quarter or year a periodic note stands for. Every date in
it means the same period, so a period has one name and one note, whichever of its days was
opened. A week is always the locale's week, one row of the calendar; the note's format only
decides how that week is numbered. A period is named from its first day, except that a format
with ISO week numbers names a week from the Monday inside it.

**The period's note** — the one note that stands for a period when several match it: the note
at the path the plugin itself would create, otherwise the first by path. The calendar, the
commands and rollover all use this one. The others are related notes: you can step from one to
the next or previous period, but nothing steps to them or takes tasks from them.

**Related notes** — every note for a period except the period's note: loose guesses, and
duplicates that match as well as it does. The date switcher counts and lists them; its
expanded list adds the notes of shorter periods inside this one.

**Belonging** — a note counts as a kind of periodic note only while that kind is enabled and
the note is inside that kind's folder. The same rule holds for a frontmatter match, a strict
filename match and a loose guess, so the same vault and settings always give the same answers.

**Readable format** — a note format whose names each lead back to one period. Some need the
folders in the format for that (`YYYY/MM`), and a note moved out of those folders is no longer
recognized by its name. In a format that is not readable (`MMMM`, `YYYY-[W]ww`), some notes are
taken for another period; a date in their frontmatter settles it.

**Loose guess** — a note whose filename only starts with a date (`2026-03-04 standup`). It is
related to that period but is never the period's note. Stepping to the next or previous period
works from it as from any note of that period, and never lands on it.
_Avoid_: loose match, date-prefixed note

**Seeding** — filling a note the user just created by hand (an empty file whose name
strictly matches a periodic format) with the same template, and for day notes the same
rollover, that a command-created note gets. Writes only if the file is still empty.
Contrast with creating, where the plugin makes the file itself.

**Dots** — the marks under a day or week in the calendar, showing how long the period's note
is: one per "words per dot" words, at least one if the note exists, at most five. A Chinese
or Japanese character counts as a word.

**Timeline** — the label in the corner of a pane showing a periodic note, or a loose guess,
that says which period it is, relative to today where that reads naturally ("Yesterday",
"Last week"). Clicking it unfolds the week around the note's date.
_Avoid_: complication

**Rollover** — moving unfinished tasks out of the nearest earlier day note and into today's,
when today's note is created or seeded. Unfinished means to do `[ ]`, in progress `[/]`
or delegated `[>]`; any other mark stays behind, such as cancelled `[-]` or `[<]`, which marks a
timeline note. A task in a callout arrives as a plain one, and the callout stays. Only today's
note receives them: a note made for a past or future day never takes tasks from another note.
Exactly the tasks that were copied are removed from the earlier note, and only once the new note holds them; whatever was
written there in the meantime stays. If something fails, a task ends up in both notes, never
in neither.

**Frontmatter match** — a note whose frontmatter has a granularity key (`day: 2024-01-15`)
with a valid ISO-style date. Always outranks a filename match, whatever the filename
format is. An unparseable value is skipped, not fatal. Which file is which period is
decided statelessly (`decide` in `src/cacheDecision.ts`): the same inputs always give the
same answer, whatever events led there.

**Template variable** — a `{{...}}` placeholder in a periodic note's template, filled by
`renderTemplate` (`src/templateEngine.ts`) when a note is created or seeded. Which
variables exist depends on the note's granularity:
- all: `{{title}}` (the file's own name: `04` for `2026/03/04.md`), `{{date}}` (the note's
  date in its full filename format: `2026/03/04`), `{{time}}` (current time, `HH:mm`)
- day only: `{{yesterday}}`, `{{tomorrow}}`, `{{date:fmt}}`, `{{time:fmt}}` and offsets such as
  `{{date+1d:fmt}}`
- week only: `{{monday:fmt}}` … `{{sunday:fmt}}`, relative to the locale's week
- month, quarter, year: the note's own `{{month}}`, `{{quarter}}`, `{{year}}`, resolved to
  the start of the period, with optional offset and `:fmt`

A variable outside its granularity is left as written. Offset units are moment's: `m` is
minutes, `M` is months.
