import { describe, expect, it } from "vite-plus/test";
import {
  formatCalendarDate,
  parseCalendarDate,
  relativeCalendarLabel,
} from "@/lib/calendar-date";

describe("calendar-date helpers", () => {
  it("parses date-only strings as the same local calendar day", () => {
    const date = parseCalendarDate("2026-12-01");
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11);
    expect(date.getDate()).toBe(1);
  });

  it("formats a transaction date without shifting the day", () => {
    expect(formatCalendarDate("2026-12-01", "MMM d, yyyy")).toBe("Dec 1, 2026");
  });

  it("computes relative labels by calendar day", () => {
    const today = new Date(2026, 11, 17, 23, 30);
    expect(relativeCalendarLabel("2026-12-17", today)).toBe("Today");
    expect(relativeCalendarLabel("2026-12-16", today)).toBe("Yesterday");
    expect(relativeCalendarLabel("2026-12-18", today)).toBe("Tomorrow");
    expect(relativeCalendarLabel("2026-12-01", today)).toBe("16 days ago");
  });
});
