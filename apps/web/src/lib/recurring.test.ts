import { describe, expect, it } from "vite-plus/test";
import {
  FORECAST_HORIZON_OPTIONS,
  groupOccurrencesByDate,
  occurrenceStatusLabel,
  occurrenceTypeLabel,
} from "@/lib/recurring";

describe("forecast horizon options", () => {
  it("offers 7, 14, 30 and 90 days in ascending order", () => {
    expect(FORECAST_HORIZON_OPTIONS).toEqual([7, 14, 30, 90]);
  });
});

describe("groupOccurrencesByDate", () => {
  it("groups items chronologically without mutating the input", () => {
    const items = [
      { id: "b", date: "2026-12-18" },
      { id: "a", date: "2026-12-17" },
      { id: "c", date: "2026-12-18" },
    ];
    const original = [...items];

    const groups = groupOccurrencesByDate(items);

    expect(groups).toEqual([
      { date: "2026-12-17", items: [{ id: "a", date: "2026-12-17" }] },
      {
        date: "2026-12-18",
        items: [
          { id: "b", date: "2026-12-18" },
          { id: "c", date: "2026-12-18" },
        ],
      },
    ]);
    expect(items).toEqual(original);
  });

  it("returns an empty list for no occurrences", () => {
    expect(groupOccurrencesByDate([])).toEqual([]);
  });
});

describe("occurrence labels", () => {
  it("labels income and outgoing from the signed amount", () => {
    expect(occurrenceTypeLabel(1200)).toBe("Income");
    expect(occurrenceTypeLabel(-1200)).toBe("Outgoing");
  });

  it("labels projected, recorded and overdue separately", () => {
    expect(occurrenceStatusLabel("projected")).toBe("Expected");
    expect(occurrenceStatusLabel("recorded")).toBe("Recorded");
    expect(occurrenceStatusLabel("overdue")).toBe("Overdue");
  });
});
