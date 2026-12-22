import type { Moment } from "moment";
import type { TFile } from "obsidian";

export interface CalendarDot {
  isFilled: boolean;
}

export type GetDots = (date: Moment, note: TFile | null) => Promise<CalendarDot[]>;
