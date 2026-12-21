import {
  addDays,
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

export interface UpcomingRule extends RecurrenceSpec {
  id: string;
  name: string;
  amount: number;
  isAmountEstimated: boolean;
  isActive: boolean;
  merchantId: string | null;
  categoryId: string | null;
}

export interface UpcomingTransactionMatch {
  id: string;
  merchantId: string | null;
  categoryId?: string | null;
  amount: number;
  date: string;
}

export type UpcomingStatus = "projected" | "recorded" | "overdue";

export interface UpcomingForecastItem {
  key: string;
  ruleId: string;
  name: string;
  amount: number;
  isAmountEstimated: boolean;
  date: string;
  status: UpcomingStatus;
  matchedTransactionId: string | null;
  merchantId: string | null;
  categoryId: string | null;
  unit: RecurringUnit;
  interval: number;
}

export interface UpcomingForecast {
  range: { from: string; to: string };
  /** Capped for rendering; `summary` and `totalItems` cover the full window. */
  items: UpcomingForecastItem[];
  summary: ReturnType<typeof summarizeProjectedRecurring>;
  totalItems: number;
  displayLimit: number;
  statusCounts: Record<UpcomingStatus, number>;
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

/** How many days back an unmet occurrence stays visible as "expected". */
export const OVERDUE_GRACE_DAYS = 5;
/** Tolerance around an occurrence date for finding its real transaction. */
export const RECORDED_MATCH_DAYS = 5;
/** Default and bounds for the upcoming horizon, in days. */
export const DEFAULT_HORIZON_DAYS = 14;
export const MAX_HORIZON_DAYS = 90;
/** Response cap so a huge horizon stays a list, not a firehose. */
export const MAX_UPCOMING_ITEMS = 100;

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
 *
 * When `transactions` is supplied, a future occurrence covered by an already
 * recorded merchant transaction dated on/before today is skipped so the same
 * bill is not counted in both month-to-date actuals and committed remaining.
 */
export function computeCommittedRecurring(
  rules: Array<
    RecurrenceSpec & {
      amount: number;
      isActive: boolean;
      isAmountEstimated?: boolean | null;
      merchantId: string | null;
      categoryId?: string | null;
    }
  >,
  today: Date = new Date(),
  transactions: ReadonlyArray<UpcomingTransactionMatch> = [],
): { committedRemaining: number; occurrenceCount: number } {
  const from = toDay(today);
  const end = format(
    new Date(today.getFullYear(), today.getMonth() + 1, 0),
    "yyyy-MM-dd",
  );
  const usedTransactionIds = new Set<string>();

  let committedRemaining = 0;
  let occurrenceCount = 0;

  for (const rule of rules) {
    if (!rule.isActive || rule.amount >= 0) continue;
    const occurrences = nextOccurrences(rule, from, end);
    for (const occurrence of occurrences) {
      // Occurrences today are already in month-to-date actuals; only future
      // ones are still "committed" spend.
      if (occurrence.date <= from) continue;

      if (rule.merchantId || rule.categoryId) {
        const alreadyRecorded = transactions.find(
          (row) =>
            !usedTransactionIds.has(row.id) &&
            row.date <= from &&
            transactionMatchesOccurrence(rule, row, occurrence.date),
        );
        if (alreadyRecorded) {
          usedTransactionIds.add(alreadyRecorded.id);
          continue;
        }
      }

      committedRemaining += Math.abs(rule.amount);
      occurrenceCount += 1;
    }
  }

  return { committedRemaining, occurrenceCount };
}

/** Transaction dates that could match a future committed occurrence near `today`. */
export function committedMatchRange(today: Date = new Date()): {
  from: string;
  to: string;
} {
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return {
    from: toDay(addDays(start, -RECORDED_MATCH_DAYS)),
    to: toDay(addDays(end, RECORDED_MATCH_DAYS)),
  };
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

/** Whole-day difference between two `yyyy-MM-dd` strings. */
function dayDiff(a: string, b: string): number {
  return Math.round(
    (parseDay(a).getTime() - parseDay(b).getTime()) / (24 * 60 * 60 * 1000),
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Estimated rules ("Amount varies") cannot require the exact nominal amount.
 * Actual transactions count when they keep the rule's sign and land within
 * ±50% of the nominal amount.
 */
export const ESTIMATED_MATCH_TOLERANCE_RATIO = 0.5;

export interface RuleMatchCriteria extends RecurrenceSpec {
  amount: number;
  isAmountEstimated?: boolean | null;
  merchantId: string | null;
  categoryId?: string | null;
}

export interface RuleMatchTransaction {
  merchantId: string | null;
  categoryId?: string | null;
  amount: number;
  date: string;
}

export function ruleAmountBounds(rule: {
  amount: number;
  isAmountEstimated?: boolean | null;
}): { min: number; max: number } {
  if (!rule.isAmountEstimated) {
    return { min: rule.amount, max: rule.amount };
  }
  const tolerance = Math.floor(
    Math.abs(rule.amount) * ESTIMATED_MATCH_TOLERANCE_RATIO,
  );
  return { min: rule.amount - tolerance, max: rule.amount + tolerance };
}

export function ruleHasMatchIdentity(rule: {
  merchantId: string | null;
  categoryId?: string | null;
}): boolean {
  return Boolean(rule.merchantId || rule.categoryId);
}

export function ruleMatchesTransactionIdentity(
  rule: Pick<RuleMatchCriteria, "merchantId" | "categoryId">,
  transaction: Pick<RuleMatchTransaction, "merchantId" | "categoryId">,
): boolean {
  if (!ruleHasMatchIdentity(rule)) return false;
  if (rule.merchantId && transaction.merchantId !== rule.merchantId) {
    return false;
  }
  if (rule.categoryId && transaction.categoryId !== rule.categoryId) {
    return false;
  }
  return true;
}

export function ruleMatchesTransactionAmount(
  rule: { amount: number; isAmountEstimated?: boolean | null },
  amount: number,
): boolean {
  if (!rule.isAmountEstimated) return amount === rule.amount;
  if (Math.sign(amount) !== Math.sign(rule.amount) || amount === 0) {
    return false;
  }
  const bounds = ruleAmountBounds(rule);
  return amount >= bounds.min && amount <= bounds.max;
}

/**
 * Occurrences in `[from, until]`, including dates before the anchor because
 * historical matches need the same schedule as future forecasts.
 */
function allOccurrencesInRange(
  spec: RecurrenceSpec,
  from: string,
  until: string,
): Occurrence[] {
  const fromDate = parseDay(from);
  const untilDate = parseDay(until);
  if (fromDate > untilDate) return [];

  const anchor = parseDay(spec.anchorDate);
  let k: number;
  if (spec.unit === "weekly") {
    const days = Math.floor((fromDate.getTime() - anchor.getTime()) / DAY_MS);
    k = Math.floor(days / (7 * spec.interval)) - 1;
  } else if (spec.unit === "monthly") {
    const months =
      (fromDate.getFullYear() - anchor.getFullYear()) * 12 +
      (fromDate.getMonth() - anchor.getMonth());
    k = Math.floor(months / spec.interval) - 1;
  } else {
    const years = fromDate.getFullYear() - anchor.getFullYear();
    k = Math.floor(years / spec.interval) - 1;
  }

  const endIndex = spec.endDate ? parseDay(spec.endDate) : null;
  const results: Occurrence[] = [];
  for (let iterations = 0; iterations < MAX_ITERATIONS; k++, iterations++) {
    const date = occurrenceAt(spec, k);
    if (date > untilDate) break;
    if (endIndex && date > endIndex) break;
    if (date >= fromDate) {
      results.push({ date: toDay(date), index: k });
      if (results.length >= MAX_OCCURRENCES) break;
    }
  }
  return results;
}

/** True when a transaction covers a specific rule occurrence. */
export function transactionMatchesOccurrence(
  rule: RuleMatchCriteria,
  transaction: RuleMatchTransaction,
  occurrenceDate: string,
): boolean {
  return (
    ruleMatchesTransactionIdentity(rule, transaction) &&
    ruleMatchesTransactionAmount(rule, transaction.amount) &&
    Math.abs(dayDiff(transaction.date, occurrenceDate)) <= RECORDED_MATCH_DAYS
  );
}

/**
 * True when a transaction fits the rule's schedule, identity links and amount:
 * it must land within the recorded-match tolerance of one occurrence.
 */
export function transactionMatchesRule(
  rule: RuleMatchCriteria,
  transaction: RuleMatchTransaction,
): boolean {
  if (
    !ruleMatchesTransactionIdentity(rule, transaction) ||
    !ruleMatchesTransactionAmount(rule, transaction.amount)
  ) {
    return false;
  }
  const txDate = parseDay(transaction.date);
  const occurrences = allOccurrencesInRange(
    rule,
    toDay(subDays(txDate, RECORDED_MATCH_DAYS)),
    toDay(addDays(txDate, RECORDED_MATCH_DAYS)),
  );
  return occurrences.some(
    (occurrence) =>
      Math.abs(dayDiff(transaction.date, occurrence.date)) <=
      RECORDED_MATCH_DAYS,
  );
}

export function findRuleMatchingTransactions<T extends RuleMatchTransaction>(
  rule: RuleMatchCriteria,
  transactions: ReadonlyArray<T>,
): T[] {
  return transactions.filter((transaction) =>
    transactionMatchesRule(rule, transaction),
  );
}

/** Inclusive occurrence window shown by the forecast for `today` + `days`. */
export function upcomingRange(
  today: string,
  days: number,
): { from: string; to: string } {
  const todayDate = parseDay(today);
  return {
    from: toDay(subDays(todayDate, OVERDUE_GRACE_DAYS)),
    to: toDay(addDays(todayDate, days)),
  };
}

/**
 * Transaction dates that could match an occurrence in the forecast window:
 * widened by the recorded-match tolerance on both sides. Callers still scope
 * the query to the user and merchant ids.
 */
export function upcomingMatchRange(
  today: string,
  days: number,
): { from: string; to: string } {
  const todayDate = parseDay(today);
  return {
    from: toDay(subDays(todayDate, OVERDUE_GRACE_DAYS + RECORDED_MATCH_DAYS)),
    to: toDay(addDays(todayDate, days + RECORDED_MATCH_DAYS)),
  };
}

/**
 * Builds the upcoming forecast from active rules and already user-scoped
 * candidate transactions. A transaction covers an occurrence only when it
 * matches the rule's configured identity links, amount rule, and date within
 * ±5 days; a matched transaction id is exposed only when exactly one candidate
 * matches that occurrence, so the UI never guesses.
 *
 * Period totals and status counts are computed over the full requested window
 * before `displayLimit` trims the returned list.
 */
export function buildUpcomingForecast({
  rules,
  transactions,
  today,
  days = DEFAULT_HORIZON_DAYS,
  displayLimit = MAX_UPCOMING_ITEMS,
}: {
  rules: ReadonlyArray<UpcomingRule>;
  transactions: ReadonlyArray<UpcomingTransactionMatch>;
  today: string;
  days?: number;
  displayLimit?: number;
}): UpcomingForecast {
  const range = upcomingRange(today, days);
  const items: UpcomingForecastItem[] = [];

  for (const rule of rules) {
    if (!rule.isActive) continue;
    const spec: RecurrenceSpec = {
      unit: rule.unit,
      interval: rule.interval,
      anchorDate: rule.anchorDate,
      dayOfMonth: rule.dayOfMonth,
      endDate: rule.endDate,
    };
    const canVerifyOccurrence = ruleHasMatchIdentity(rule);

    for (const occurrence of nextOccurrences(spec, range.from, range.to)) {
      const matches = canVerifyOccurrence
        ? transactions.filter((row) =>
            transactionMatchesOccurrence(rule, row, occurrence.date),
          )
        : [];

      let status: UpcomingStatus | "dropped";
      if (matches.length > 0) {
        status = "recorded";
      } else if (occurrence.date < today) {
        // Without a merchant/category link there is no honest way to verify
        // the bill, so past occurrences are dropped instead of nagging forever.
        status = canVerifyOccurrence ? "overdue" : "dropped";
      } else {
        status = "projected";
      }
      if (status === "dropped") continue;

      items.push({
        key: `${rule.id}:${occurrence.date}`,
        ruleId: rule.id,
        name: rule.name,
        amount: rule.amount,
        isAmountEstimated: rule.isAmountEstimated,
        date: occurrence.date,
        status,
        matchedTransactionId:
          status === "recorded" && matches.length === 1 ? matches[0].id : null,
        merchantId: rule.merchantId,
        categoryId: rule.categoryId,
        unit: rule.unit,
        interval: rule.interval,
      });
    }
  }

  items.sort((a, b) =>
    a.date === b.date ? a.key.localeCompare(b.key) : a.date < b.date ? -1 : 1,
  );

  const statusCounts: Record<UpcomingStatus, number> = {
    projected: 0,
    recorded: 0,
    overdue: 0,
  };
  for (const item of items) statusCounts[item.status] += 1;

  return {
    range,
    items: items.slice(0, Math.max(0, displayLimit)),
    summary: summarizeProjectedRecurring(items),
    totalItems: items.length,
    displayLimit,
    statusCounts,
  };
}
