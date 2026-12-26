import type { Moment } from "moment";
import type { TFile } from "obsidian";

// What other plugins may call, as `app.plugins.plugins["obsidian-calendar-notes"].api`.
// Look it up for each call and never keep it: it is missing while this plugin is
// not loaded. `calendar-notes:changed` on the workspace says when to look again.
//
// A day is written `YYYY-MM-DD`. Anything else is a mistake in the caller and throws.
export interface CalendarNotesApi {
  // The day's note, or null if there is none or daily notes are turned off.
  getDailyNote(day: string): TFile | null;
  // The day's note, created with its template and rollover if there is none.
  // Null: it could not be created, and the user has already been told why.
  getOrCreateDailyNote(day: string): Promise<TFile | null>;
}

export interface ApiPorts {
  dailyNotesEnabled(): boolean;
  findDailyNote(date: Moment): TFile | null;
  // Tells the user itself when it resolves null.
  getOrCreateDailyNote(date: Moment): Promise<TFile | null>;
  notify(message: string): void;
}

function parseDay(day: string): Moment {
  const date = window.moment(day, "YYYY-MM-DD", true);
  if (!date.isValid()) throw new TypeError(`Calendar Notes: not a YYYY-MM-DD day: ${day}`);
  return date;
}

export function createApi(ports: ApiPorts): CalendarNotesApi {
  return {
    getDailyNote(day) {
      const date = parseDay(day);
      // Asked here too: the index drops the notes only a moment after the switch.
      return ports.dailyNotesEnabled() ? ports.findDailyNote(date) : null;
    },
    async getOrCreateDailyNote(day) {
      const date = parseDay(day);
      if (!ports.dailyNotesEnabled()) {
        ports.notify("daily notes are turned off in the settings, so no note was created");
        return null;
      }
      return ports.getOrCreateDailyNote(date);
    },
  };
}
