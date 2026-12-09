import { describe, expect, it } from "vitest";

import { reportPeriod } from "./developmentReports";

describe("progress report periods", () => {
  it.each([2, 4])("accepts Term %s", (term) => {
    expect(reportPeriod.parse({ year: 2027, term })).toEqual({ year: 2027, term });
  });

  it.each([1, 3])("rejects Term %s", (term) => {
    expect(() => reportPeriod.parse({ year: 2027, term })).toThrow(
      "Progress reports are only available for Term 2 and Term 4.",
    );
  });
});
