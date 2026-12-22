import type { Moment } from "moment";
import { derived, readable, type Readable } from "svelte/store";

import type { ISettings, PeriodicNoteCachedMetadata } from "src/types";
import { getRelativeDate } from "src/utils";

export interface TimelinePorts {
  // The periodic note the pane shows, looked up now.
  note(): PeriodicNoteCachedMetadata | null;
  // Calls `refresh` whenever `note` may answer differently, until the returned
  // function is called.
  onChange(refresh: () => void): () => void;
  settings: Readable<ISettings>;
  today: Readable<Moment>;
}

export interface TimelineDay {
  date: Moment;
  // The day the note is for. A week, month, quarter or year note has none.
  selected: boolean;
  today: boolean;
}

export interface TimelineContent {
  label: string;
  looseGuess: boolean;
  // The locale's week around the note's date.
  week: TimelineDay[];
}

function contentFor(note: PeriodicNoteCachedMetadata, today: Moment): TimelineContent {
  const { granularity, date, match } = note;
  const firstDay = date.clone().startOf("week");
  return {
    label: getRelativeDate(granularity, date),
    looseGuess: match === "loose guess",
    week: Array.from({ length: 7 }, (_, i) => {
      const day = firstDay.clone().add(i, "days");
      return {
        date: day,
        selected: granularity === "day" && day.isSame(date, "day"),
        today: day.isSame(today, "day"),
      };
    }),
  };
}

// What one pane's timeline shows; null means nothing. It listens for changes only
// while something is subscribed, so a closed pane leaves no handlers behind.
export function createTimeline(ports: TimelinePorts): Readable<TimelineContent | null> {
  // A new object each time: that is what makes the store announce it.
  const changes = readable({}, (set) => ports.onChange(() => set({})));
  return derived([ports.settings, ports.today, changes], ([settings, today]) => {
    const note = settings.enableTimelineComplication ? ports.note() : null;
    return note && contentFor(note, today);
  });
}
