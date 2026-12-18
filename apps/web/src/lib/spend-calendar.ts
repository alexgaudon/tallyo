import {
  addMonths,
  format,
  getDate,
  getDay,
  getDaysInMonth,
  isAfter,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
} from "date-fns";

/** One day of expense activity, as returned by getSpendCalendar. */
export interface DaySpend {
  date: string;
  amount: number;
  count: number;
}

/** A single heatmap cell; `date` is null for padding outside the month. */
export interface SpendCalendarCell {
  date: string | null;
  day: number | null;
  amount: number;
  count: number;
  /** 0 (no spend) through 4 (the month's heaviest day). */
  intensity: number;
  /** Days after today render dimmed and inactive. */
  isFuture: boolean;
  isToday: boolean;
}

/** Weekday header labels, Sunday-first to match the grid. */
export const SPEND_CALENDAR_WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * Buckets a day's spend into a GitHub-style intensity level 0–4. The square
 * root of the ratio keeps small days visible next to a single dominant day
 * (rent, paycheck-adjacent splurges) instead of flattening the whole month
 * into level 1.
 */
export function spendIntensity(amount: number, maxAmount: number): number {
  if (amount <= 0 || maxAmount <= 0) return 0;
  const ratio = Math.sqrt(amount / maxAmount);
  return Math.max(1, Math.min(4, Math.ceil(ratio * 4)));
}

const EMPTY_CELL: SpendCalendarCell = {
  date: null,
  day: null,
  amount: 0,
  count: 0,
  intensity: 0,
  isFuture: false,
  isToday: false,
};

/**
 * Lays a month out as Sunday-first calendar weeks. Leading and trailing cells
 * pad to full weeks; days after `today` are flagged future; the heaviest day
 * defines the intensity scale.
 */
export function buildSpendCalendarCells(
  month: string,
  days: DaySpend[],
  today = new Date(),
): SpendCalendarCell[][] {
  const monthStart = parseISO(`${month}-01`);
  const daysInMonth = getDaysInMonth(monthStart);
  const byDate = new Map(days.map((day) => [day.date, day]));
  const maxAmount = days.reduce(
    (max, day) => Math.max(max, Number(day.amount) || 0),
    0,
  );

  const cells: SpendCalendarCell[] = [];
  for (let pad = 0; pad < getDay(monthStart); pad++) {
    cells.push(EMPTY_CELL);
  }

  for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber++) {
    const date = new Date(
      monthStart.getFullYear(),
      monthStart.getMonth(),
      dayNumber,
    );
    const iso = format(date, "yyyy-MM-dd");
    const spend = byDate.get(iso);
    cells.push({
      date: iso,
      day: dayNumber,
      amount: Number(spend?.amount ?? 0),
      count: Number(spend?.count ?? 0),
      intensity: spendIntensity(Number(spend?.amount ?? 0), maxAmount),
      // Both flags honor the injected `today` so tests (and any caller) get
      // deterministic output; the default parameter keeps the real clock.
      isToday: isSameDay(date, today),
      isFuture: isAfter(date, today),
    });
  }

  while (cells.length % 7 !== 0) {
    cells.push(EMPTY_CELL);
  }

  const weeks: SpendCalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

/**
 * Counts no-spend days among the month's elapsed days: up to today for the
 * current month, the full month for a past one, and zero for a future one.
 * Days absent from the spend data count as no-spend.
 */
export function countNoSpendDays(
  month: string,
  days: DaySpend[],
  today = new Date(),
): number {
  const monthStart = startOfMonth(parseISO(`${month}-01`));
  const daysInMonth = getDaysInMonth(monthStart);

  let elapsed: number;
  if (isSameMonth(today, monthStart)) {
    elapsed = Math.min(getDate(today), daysInMonth);
  } else if (isAfter(monthStart, today)) {
    return 0;
  } else {
    elapsed = daysInMonth;
  }

  const spendDates = new Set(
    days.filter((day) => Number(day.amount) > 0).map((day) => day.date),
  );

  let noSpend = 0;
  for (let dayNumber = 1; dayNumber <= elapsed; dayNumber++) {
    const iso = format(
      new Date(monthStart.getFullYear(), monthStart.getMonth(), dayNumber),
      "yyyy-MM-dd",
    );
    if (!spendDates.has(iso)) noSpend++;
  }
  return noSpend;
}

/** Steps a `YYYY-MM` month key by a signed number of months. */
export function shiftMonth(month: string, delta: number): string {
  return format(addMonths(parseISO(`${month}-01`), delta), "yyyy-MM");
}
