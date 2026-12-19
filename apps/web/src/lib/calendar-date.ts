import { differenceInCalendarDays, format, parseISO } from "date-fns";

/**
 * Parse a date-only value as local midnight instead of UTC midnight.
 * `new Date("2026-12-01")` is UTC, which renders as Nov 30 in negative-offset
 * timezones and breaks month/date filters in the UI.
 */
export function parseCalendarDate(value: string | Date): Date {
  if (typeof value === "string") {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return new Date(
        Number.parseInt(match[1]!, 10),
        Number.parseInt(match[2]!, 10) - 1,
        Number.parseInt(match[3]!, 10),
      );
    }
    const parsed = parseISO(value);
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

export function formatCalendarDate(
  value: string | Date,
  pattern: string,
): string {
  return format(parseCalendarDate(value), pattern);
}

export function relativeCalendarLabel(
  value: string | Date,
  today = new Date(),
): string {
  const day = parseCalendarDate(value);
  const todayDay = parseCalendarDate(today);
  const daysDifference = differenceInCalendarDays(todayDay, day);

  if (daysDifference === 0) return "Today";
  if (daysDifference === 1) return "Yesterday";
  if (daysDifference > 1 && daysDifference < 30) {
    return `${daysDifference} days ago`;
  }
  if (daysDifference >= 30 && daysDifference < 365) {
    const months = Math.floor(daysDifference / 30);
    return `${months} ${months === 1 ? "month" : "months"} ago`;
  }
  if (daysDifference >= 365) {
    const years = Math.floor(daysDifference / 365);
    return `${years} ${years === 1 ? "year" : "years"} ago`;
  }
  if (daysDifference === -1) return "Tomorrow";
  if (daysDifference < -1 && daysDifference > -30) {
    return `In ${Math.abs(daysDifference)} days`;
  }
  if (daysDifference <= -30 && daysDifference > -365) {
    const months = Math.floor(Math.abs(daysDifference) / 30);
    return `In ${months} ${months === 1 ? "month" : "months"}`;
  }
  const years = Math.floor(Math.abs(daysDifference) / 365);
  return `In ${years} ${years === 1 ? "year" : "years"}`;
}
