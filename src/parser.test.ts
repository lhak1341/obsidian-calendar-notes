import { describe, expect, it } from "vitest";

import { getLooselyMatchedDate } from "./parser";

describe("getLooselyMatchedDate", () => {
  it("reads a full date at the start of the name as a day", () => {
    const match = getLooselyMatchedDate("2025-03-14 standup");
    expect(match?.granularity).toBe("day");
    expect(match?.date.format("YYYY-MM-DD")).toBe("2025-03-14");
  });

  it("reads a year and month at the start of the name as a month", () => {
    const match = getLooselyMatchedDate("2025-03 budget");
    expect(match?.granularity).toBe("month");
    expect(match?.date.format("YYYY-MM-DD")).toBe("2025-03-01");
  });

  it("reads a name that is only a year as a year", () => {
    const match = getLooselyMatchedDate("2025");
    expect(match?.granularity).toBe("year");
    expect(match?.date.format("YYYY-MM-DD")).toBe("2025-01-01");
  });

  it("ignores digits that are not at the start of the name", () => {
    expect(getLooselyMatchedDate("IMG_1234")).toBeNull();
    expect(getLooselyMatchedDate("Trip 2025")).toBeNull();
    expect(getLooselyMatchedDate("Meeting 2024-01-15")).toBeNull();
  });

  it("does not read a year followed by other text as a year", () => {
    expect(getLooselyMatchedDate("2025 goals")).toBeNull();
  });
});
