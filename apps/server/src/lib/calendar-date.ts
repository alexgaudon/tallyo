import {
  addDays,
  differenceInCalendarDays,
  format,
  parseISO,
  startOfMonth,
} from "date-fns";

/**
 * Calendar-day helpers for `yyyy-MM-dd` strings. `new Date(iso)` parses as UTC
 * midnight, which shifts a day in negative-offset timezones once read with
 * local getters (`getDate`, `format`). `parseISO` keeps the same calendar day
 * in local time, matching the app's date-only convention.
 */
export function parseCalendarDate(iso: string): Date {
  return parseISO(iso);
}

export function formatCalendarDate(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function shiftCalendarDate(iso: string, days: number): string {
  return formatCalendarDate(addDays(parseCalendarDate(iso), days));
}

export function inclusiveCalendarDays(from: string, to: string): number {
  return (
    Math.abs(
      differenceInCalendarDays(parseCalendarDate(to), parseCalendarDate(from)),
    ) + 1
  );
}

/** The immediately preceding equal-length range for an inclusive range. */
export function previousCalendarRange(
  from: string,
  to: string,
): { from: string; to: string } {
  const length = inclusiveCalendarDays(from, to);
  const previousTo = shiftCalendarDate(from, -1);
  const previousFrom = shiftCalendarDate(from, -length);
  return { from: previousFrom, to: previousTo };
}

export function monthKeyOf(date: Date): string {
  return format(startOfMonth(date), "yyyy-MM");
}
