import moment from "moment";
import { afterEach, describe, expect, it } from "vitest";

import { decide } from "./cacheDecision";
import { periodDate, periodKey } from "./period";
import { DEFAULT_PERIODIC_CONFIG, DEFAULT_SETTINGS } from "./settings/defaults";
import { frontmatterDateLine, renderTemplate } from "./templateEngine";
import { granularities } from "./types";

afterEach(() => {
  moment.updateLocale("en", { week: { dow: 0, doy: 6 } }); // moment's own "en"
});

// Settings tells people to paste this line into their template, so it has to
// survive the whole trip: rendered into a note, then read back by the index.
describe("frontmatterDateLine", () => {
  it.each(granularities)("gives a %s note frontmatter that leads back to its period", (granularity) => {
    const format = "[note]"; // a name that says nothing about the date
    const settings = {
      ...DEFAULT_SETTINGS,
      [granularity]: { ...DEFAULT_PERIODIC_CONFIG, enabled: true, format },
    };
    for (let dow = 0; dow < 7; dow++) {
      moment.updateLocale("en", { week: { dow, doy: 6 } });
      for (const day of ["2023-05-10", "2024-12-31", "2027-01-03"]) {
        const line = renderTemplate(frontmatterDateLine(granularity), {
          filename: "note",
          granularity,
          date: periodDate(granularity, moment(day), format),
          format,
          now: moment("2026-08-20"),
        });
        const [key, value] = line.split(": ");
        const match = decide(
          { path: "note.md", basename: "note", extension: "md", size: 1, frontmatter: { [key]: value } },
          settings,
          [granularity]
        );

        expect(match?.match, line).toBe("frontmatter");
        expect(match && periodKey(granularity, match.date), line).toBe(periodKey(granularity, moment(day)));
      }
    }
  });
});
