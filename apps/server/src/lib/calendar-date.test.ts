import { describe, expect, it } from "vite-plus/test";
import {
  inclusiveCalendarDays,
  previousCalendarRange,
  shiftCalendarDate,
} from "@/lib/calendar-date";

describe("calendar-date range helpers", () => {
  it("finds the immediately preceding equal-length range", () => {
    expect(previousCalendarRange("2026-12-01", "2026-12-17")).toEqual({
      from: "2026-11-14",
      to: "2026-11-30",
    });
  });

  it("steps across a year boundary", () => {
    expect(previousCalendarRange("2027-01-01", "2027-01-07")).toEqual({
      from: "2026-12-25",
      to: "2026-12-31",
    });
    expect(shiftCalendarDate("2026-12-01", -1)).toBe("2026-11-30");
  });

  it("counts inclusive calendar days", () => {
    expect(inclusiveCalendarDays("2026-12-01", "2026-12-17")).toBe(17);
    expect(inclusiveCalendarDays("2026-12-01", "2026-12-01")).toBe(1);
  });
});
