import {
  addMonths,
  addWeeks,
  format,
  getDate,
  getDaysInMonth,
  setDate,
  startOfMonth,
  subDays,
} from "date-fns";

/**
 * Pure recurrence engine for recurring-transaction rules.
 *
 * Rules never write transactions; this module only derives occurrence dates so
 * the dashboard and forecasts can show what is coming up. Everything here is
 * synchronous and side-effect free, mirroring `computeMonthProjection`'s
 * testable-by-construction style.
 */

export type RecurringUnit = "weekly" | "monthly" | "yearly";

/** The cadence part of a rule row (or anything shaped like one). */
export interface RecurrenceSpec {
  unit: RecurringUnit;
  /** Step size in `unit`s; 2 with `weekly` means every other week. */
  interval: number;
  /** `yyyy-MM-dd` of any known occurrence; future dates derive from it. */
  anchorDate: string;
  /** Monthly override for the day-of-month; `null` uses the anchor's day. */
  dayOfMonth?: number | null;
  /** Inclusive `yyyy-MM-dd` last occurrence; `null` runs forever. */
  endDate?: string | null;
}

export interface Occurrence {
  /** `yyyy-MM-dd` occurrence date, after month-end clamping. */
  date: string;
  /** Step number of this occurrence since the anchor (0 = the anchor). */
  index: number;
}

export interface MonthlyEquivalentSummary {
  /**
   * Active rules with at least one occurrence today or later. Paused rules and
   * rules whose end date has passed are excluded.
   */
  activeRuleCount: number;
  /**
   * Signed-cent monthly equivalents. Each rule's contribution is rounded to
   * whole cents before summing so totals are additive and `net` is exactly
   * `income - outgoing`. `estimated` is true when any contributing rule has a
   * variable amount (`isAmountEstimated`).
   */
  monthlyEquivalent: {
    income: number;
    outgoing: number;
    net: number;
    estimated: boolean;
  };
  /** Averaging window used for future-start and bounded rules, in months. */
  windowMonths: number;
}

/** Cash still expected inside the selected horizon, before the display cap. */
export function summarizeProjectedRecurring(
  items: ReadonlyArray<{
    amount: number;
    status: string;
    isAmountEstimated: boolean;
  }>,
) {
  let income = 0;
  let outgoing = 0;
  let estimated = false;
  for (const item of items) {
    if (item.status !== "projected") continue;
    if (item.amount > 0) income += item.amount;
    else outgoing -= item.amount;
    estimated ||= item.isAmountEstimated;
  }
  return { income, outgoing, net: income - outgoing, estimated };
}

/** Hard caps so a pathological rule can never loop the request. */
const MAX_OCCURRENCES = 200;
const MAX_ITERATIONS = 5_000;

/**
 * Future-start and bounded rules are averaged over the next 12 calendar
 * months: occurrences in `[today, today + 12 months)` divided by 12. Open-ended
 * rules that already started use their exact cadence instead.
 */
export const MONTHLY_EQUIVALENT_WINDOW_MONTHS = 12;

/** Parses `yyyy-MM-dd` into a local-midnight date, the app's day convention. */
function parseDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function toDay(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

/** Clamps a day-of-month to the target month's length (31 → Feb 28/29). */
function clampDayOfMonth(day: number, month: Date): number {
  return Math.min(Math.max(1, day), getDaysInMonth(month));
}

/**
 * The k-th occurrence date of a rule. Monotonic in `k` for every valid spec:
 * weekly steps are exact, and monthly/yearly steps clamp within their month so
 * ordering can never invert.
 */
export function occurrenceAt(spec: RecurrenceSpec, k: number): Date {
  const anchor = parseDay(spec.anchorDate);

  if (spec.unit === "weekly") {
    return addWeeks(anchor, k * spec.interval);
  }

  if (spec.unit === "monthly") {
    // Step from the anchor's month start, not the anchor date itself, so
    // date-fns never overflows (Jan 31 + 1 month would roll to Mar 3).
    const targetMonth = addMonths(startOfMonth(anchor), k * spec.interval);
    const day = clampDayOfMonth(
      spec.dayOfMonth ?? getDate(anchor),
      targetMonth,
    );
    return setDate(targetMonth, day);
  }

  // Yearly: same calendar month, clamped day (Feb 29 anchor → Feb 28/29).
  const year = anchor.getFullYear() + k * spec.interval;
  const monthStart = new Date(year, anchor.getMonth(), 1);
  return setDate(monthStart, clampDayOfMonth(getDate(anchor), monthStart));
}

/**
 * Index of the last occurrence at or before `from` — the iteration start
 * estimate. May undershoot by one when clamping shifted a date, so callers
 * look back a step before trusting it.
 */
function estimateStartIndex(spec: RecurrenceSpec, from: Date): number {
  const anchor = parseDay(spec.anchorDate);
  if (from <= anchor) return 0;

  const dayDiff = Math.floor(
    (from.getTime() - anchor.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (spec.unit === "weekly") {
    return Math.max(0, Math.floor(dayDiff / 7 / spec.interval));
  }
  if (spec.unit === "monthly") {
    const monthDiff =
      (from.getFullYear() - anchor.getFullYear()) * 12 +
      (from.getMonth() - anchor.getMonth());
    return Math.max(0, Math.floor(monthDiff / spec.interval));
  }
  return Math.max(0, Math.floor(from.getFullYear() - anchor.getFullYear()));
}

/**
 * All occurrences with a date in `[from, until]`, ascending. Inclusive on both
 * ends: a bill due today still counts as "upcoming". Honors `endDate` and the
 * iteration caps.
 */
export function nextOccurrences(
  spec: RecurrenceSpec,
  from: string,
  until: string,
): Occurrence[] {
  const fromDate = parseDay(from);
  const untilDate = parseDay(until);
  if (fromDate > untilDate) return [];

  const endIndex = spec.endDate ? parseDay(spec.endDate) : null;
  const results: Occurrence[] = [];

  let k = Math.max(0, estimateStartIndex(spec, fromDate) - 1);
  let iterations = 0;
  for (; iterations < MAX_ITERATIONS; k++, iterations++) {
    const date = occurrenceAt(spec, k);
    if (date > untilDate) break;
    if (endIndex && date > endIndex) break;
    if (date >= fromDate && results.length < MAX_OCCURRENCES) {
      results.push({ date: toDay(date), index: k });
    }
    if (results.length >= MAX_OCCURRENCES) break;
  }

  return results;
}

/**
 * The next occurrence at or after `from` (inclusive), or `null` when the rule
 * has ended. Used by the recurring management list.
 */
export function nextOccurrence(
  spec: RecurrenceSpec,
  from: string,
): Occurrence | null {
  const fromDate = parseDay(from);
  const endIndex = spec.endDate ? parseDay(spec.endDate) : null;

  let k = Math.max(0, estimateStartIndex(spec, fromDate) - 1);
  for (let iterations = 0; iterations < MAX_ITERATIONS; k++, iterations++) {
    const date = occurrenceAt(spec, k);
    if (endIndex && date > endIndex) return null;
    if (date >= fromDate) return { date: toDay(date), index: k };
  }
  return null;
}

/**
 * Committed recurring money for a month-end expense forecast: the absolute sum
 * of expense-rule amounts with an occurrence in `(today, end of month]`, plus
 * the occurrence count. Income rules are ignored (the projection is about
 * spend). Rules without any occurrence left this month contribute nothing.
 */
export function computeCommittedRecurring(
  rules: Array<
    RecurrenceSpec & {
      amount: number;
      isActive: boolean;
      merchantId: string | null;
    }
  >,
  today: Date = new Date(),
): { committedRemaining: number; occurrenceCount: number } {
  const from = toDay(today);
  const end = format(
    new Date(today.getFullYear(), today.getMonth() + 1, 0),
    "yyyy-MM-dd",
  );

  let committedRemaining = 0;
  let occurrenceCount = 0;

  for (const rule of rules) {
    if (!rule.isActive || rule.amount >= 0) continue;
    const occurrences = nextOccurrences(rule, from, end);
    for (const occurrence of occurrences) {
      // Occurrences today are already in month-to-date actuals; only future
      // ones are still "committed" spend.
      if (occurrence.date > from) {
        committedRemaining += Math.abs(rule.amount);
        occurrenceCount += 1;
      }
    }
  }

  return { committedRemaining, occurrenceCount };
}

/**
 * Rounds a raw cent amount symmetrically (half away from zero) so positive
 * income and negative outgoing magnitudes never round in opposite directions.
 */
function roundCents(value: number): number {
  const rounded = Math.sign(value) * Math.round(Math.abs(value));
  return rounded === 0 ? 0 : rounded;
}

/**
 * Estimated monthly-equivalent cash flow from active rules, kept separate from
 * any selected-date unpaid forecast.
 *
 * Open-ended rules that already started use their cadence directly:
 * weekly × 52/12 (÷ interval, so biweekly is 26/12), monthly × 12/12 (so
 * quarterly monthly/3 is 4/12 and monthly/6 is 2/12), yearly × 1/12.
 *
 * A genuine semimonthly cadence has no schema unit; two monthly rules
 * contribute separately. A biweekly rule stays 26/12 rather than being
 * treated as twice monthly.
 *
 * Future-start rules, rules with an end date inside the window, and other
 * bounded schedules are derived with `nextOccurrences` over the documented
 * 12-month window `[today, today + 12 months)` and divided by 12. Each rule's
 * contribution is rounded to whole cents before summing.
 *
 * Paused rules and rules whose end date has passed are excluded from both the
 * active count and the amounts.
 */
export function summarizeMonthlyEquivalent(
  rules: ReadonlyArray<
    RecurrenceSpec & {
      amount: number;
      isActive: boolean;
      isAmountEstimated: boolean;
    }
  >,
  today: string = format(new Date(), "yyyy-MM-dd"),
): MonthlyEquivalentSummary {
  const todayDate = parseDay(today);
  const windowEnd = toDay(
    subDays(addMonths(todayDate, MONTHLY_EQUIVALENT_WINDOW_MONTHS), 1),
  );

  let activeRuleCount = 0;
  let income = 0;
  let outgoing = 0;
  let estimated = false;

  for (const rule of rules) {
    if (!rule.isActive) continue;
    const spec: RecurrenceSpec = {
      unit: rule.unit,
      interval: rule.interval,
      anchorDate: rule.anchorDate,
      dayOfMonth: rule.dayOfMonth,
      endDate: rule.endDate,
    };

    // Ended rules have no next occurrence; what remains is active.
    if (!nextOccurrence(spec, today)) continue;
    activeRuleCount += 1;

    const coversWholeWindow =
      rule.anchorDate <= today && (!rule.endDate || rule.endDate >= windowEnd);

    let rawCents: number;
    if (coversWholeWindow) {
      const perYear =
        rule.unit === "weekly" ? 52 : rule.unit === "monthly" ? 12 : 1;
      rawCents = (rule.amount * perYear) / (12 * rule.interval);
    } else {
      const occurrences = nextOccurrences(spec, today, windowEnd);
      if (occurrences.length === 0) continue;
      rawCents =
        (rule.amount * occurrences.length) / MONTHLY_EQUIVALENT_WINDOW_MONTHS;
    }

    const cents = roundCents(rawCents);
    if (rule.amount > 0) income += cents;
    else outgoing -= cents;
    estimated ||= rule.isAmountEstimated;
  }

  return {
    activeRuleCount,
    monthlyEquivalent: {
      income,
      outgoing,
      net: income - outgoing,
      estimated,
    },
    windowMonths: MONTHLY_EQUIVALENT_WINDOW_MONTHS,
  };
}
