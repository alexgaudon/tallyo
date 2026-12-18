import type { RecurringRules } from "../../../server/src/routers";

/**
 * Client-side recurring-transaction helpers: cadence presets for the rule form
 * and display labels shared by the management table and the dashboard panel.
 */

export type RecurringRule = RecurringRules[number];

export type RecurringUnit = RecurringRule["unit"];

export interface CadencePreset {
  value: string;
  label: string;
  unit: RecurringUnit;
  interval: number;
}

/** The cadences a rule form offers; each maps onto `unit` + `interval`. */
export const CADENCE_PRESETS: CadencePreset[] = [
  { value: "weekly:1", label: "Every week", unit: "weekly", interval: 1 },
  { value: "weekly:2", label: "Every 2 weeks", unit: "weekly", interval: 2 },
  { value: "weekly:4", label: "Every 4 weeks", unit: "weekly", interval: 4 },
  { value: "monthly:1", label: "Every month", unit: "monthly", interval: 1 },
  { value: "monthly:2", label: "Every 2 months", unit: "monthly", interval: 2 },
  { value: "monthly:3", label: "Every 3 months", unit: "monthly", interval: 3 },
  { value: "monthly:6", label: "Every 6 months", unit: "monthly", interval: 6 },
  { value: "yearly:1", label: "Every year", unit: "yearly", interval: 1 },
];

export function cadenceValue(unit: string, interval: number): string {
  const match = CADENCE_PRESETS.find(
    (preset) => preset.unit === unit && preset.interval === interval,
  );
  return match?.value ?? `${unit}:${interval}`;
}

export function cadenceLabel(unit: string, interval: number): string {
  return (
    CADENCE_PRESETS.find(
      (preset) => preset.unit === unit && preset.interval === interval,
    )?.label ?? `Every ${interval} ${unit.replace("ly", "s")}`
  );
}

export interface RecurringRulePrefillValues {
  name?: string;
  /** Dollars, unsigned; the side comes from `isIncome`. */
  amount?: string;
  isIncome?: boolean;
  cadence?: string;
  anchorDate?: string;
  merchantId?: string;
  categoryId?: string;
}

export interface RecurringRulePrefillSearch {
  name?: string;
  amount?: string;
  income?: boolean;
  anchor?: string;
  merchantId?: string;
  categoryId?: string;
  unit?: RecurringRule["unit"];
  interval?: number;
}

/**
 * Maps URL prefill params (seeded from a transaction's "Make recurring" action)
 * onto the RuleForm fields without inventing schedule defaults.
 */
export function recurringRulePrefillFromSearch(
  search: RecurringRulePrefillSearch,
): RecurringRulePrefillValues {
  return {
    name: search.name,
    amount: search.amount,
    isIncome: search.income,
    cadence:
      search.unit && search.interval
        ? cadenceValue(search.unit, search.interval)
        : undefined,
    anchorDate: search.anchor,
    merchantId: search.merchantId,
    categoryId: search.categoryId,
  };
}

/** Short relative label for an occurrence date: "Today", "In 3 days", "4 days ago". */
export function occurrenceCountdown(date: string, today = new Date()): string {
  const day = new Date(`${date}T00:00:00`);
  const todayMidnight = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const diff = Math.round(
    (day.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1) return `In ${diff} days`;
  return `${Math.abs(diff)} days ago`;
}

/** Horizons offered by the upcoming forecast (server accepts 1-90). */
export const FORECAST_HORIZON_OPTIONS = [7, 14, 30, 90] as const;

export type ForecastHorizonDays = (typeof FORECAST_HORIZON_OPTIONS)[number];

export interface OccurrenceDateGroup<T> {
  date: string;
  items: T[];
}

/**
 * Groups forecast occurrences into chronological `yyyy-MM-dd` date groups.
 * Items inside a date keep their input order; the input array is not mutated.
 */
export function groupOccurrencesByDate<T extends { date: string }>(
  items: readonly T[],
): OccurrenceDateGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const existing = groups.get(item.date);
    if (existing) existing.push(item);
    else groups.set(item.date, [item]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, grouped]) => ({ date, items: grouped }));
}

export function occurrenceTypeLabel(amount: number): string {
  return amount > 0 ? "Income" : "Outgoing";
}

export function occurrenceStatusLabel(
  status: "projected" | "recorded" | "overdue",
): string {
  if (status === "overdue") return "Overdue";
  if (status === "recorded") return "Recorded";
  return "Expected";
}

export type RecurringRuleStatus = "active" | "paused" | "ended";

export type RecurringRuleTypeFilter = "all" | "income" | "expense";

export type RecurringRuleStatusFilter = "all" | "active" | "paused";

export type RecurringRuleSortKey =
  | "nextOccurrence"
  | "name"
  | "amount"
  | "frequency";

export type SortDirection = "asc" | "desc";

export interface RecurringRuleFilters {
  type: RecurringRuleTypeFilter;
  status: RecurringRuleStatusFilter;
  sort: RecurringRuleSortKey;
  direction: SortDirection;
}

export const DEFAULT_RECURRING_RULE_FILTERS: RecurringRuleFilters = {
  type: "all",
  status: "all",
  sort: "nextOccurrence",
  direction: "asc",
};

/** Default direction when a sort column is first selected. */
export const DEFAULT_RECURRING_SORT_DIRECTIONS: Record<
  RecurringRuleSortKey,
  SortDirection
> = {
  nextOccurrence: "asc",
  name: "asc",
  amount: "desc",
  frequency: "desc",
};

export function recurringRuleStatus(
  rule: Pick<RecurringRule, "isActive" | "nextOccurrenceDate">,
): RecurringRuleStatus {
  if (!rule.isActive) return "paused";
  if (!rule.nextOccurrenceDate) return "ended";
  return "active";
}

export function recurringRuleStatusLabel(status: RecurringRuleStatus): string {
  if (status === "ended") return "Ended";
  if (status === "paused") return "Paused";
  return "Active";
}

/** Cadence normalized to occurrences per year, including the interval. */
export function cadenceOccurrencesPerYear(
  unit: RecurringRule["unit"],
  interval: number,
): number {
  const perYear = unit === "weekly" ? 52 : unit === "monthly" ? 12 : 1;
  return perYear / Math.max(1, interval);
}

function compareNullableDate(
  a: string | null,
  b: string | null,
  direction: SortDirection,
): number {
  if (a === b) return 0;
  // Ended rules have no next occurrence and always sort after dated rules.
  if (!a) return 1;
  if (!b) return -1;
  const comparison = a < b ? -1 : 1;
  return direction === "asc" ? comparison : -comparison;
}

function compareRuleNames(a: RecurringRule, b: RecurringRule): number {
  return a.name.localeCompare(b.name);
}

/**
 * Filters and sorts recurring rules for the management table.
 *
 * - Type filters by signed amount; status filters follow the Active/Paused
 *   badge (ended rules only appear under "all statuses").
 * - Ended rules always sort after non-ended rules, including when the next
 *   date is sorted descending.
 * - Ties fall back to next occurrence ascending (ended last), name, then id,
 *   so equal values never shuffle between renders.
 */
export function filterAndSortRecurringRules(
  rules: readonly RecurringRule[],
  filters: Partial<RecurringRuleFilters> = {},
): RecurringRule[] {
  const type = filters.type ?? "all";
  const status = filters.status ?? "all";
  const sort = filters.sort ?? "nextOccurrence";
  const direction =
    filters.direction ?? DEFAULT_RECURRING_SORT_DIRECTIONS[sort];

  const filtered = rules.filter((rule) => {
    if (type === "income" && rule.amount <= 0) return false;
    if (type === "expense" && rule.amount >= 0) return false;
    if (status === "all") return true;
    return recurringRuleStatus(rule) === status;
  });

  return [...filtered].sort((a, b) => {
    const aEnded = !a.nextOccurrenceDate;
    const bEnded = !b.nextOccurrenceDate;
    if (aEnded !== bEnded) return aEnded ? 1 : -1;

    let primary = 0;
    if (sort === "nextOccurrence") {
      primary = compareNullableDate(
        a.nextOccurrenceDate,
        b.nextOccurrenceDate,
        direction,
      );
    } else if (sort === "name") {
      primary =
        direction === "asc" ? compareRuleNames(a, b) : compareRuleNames(b, a);
    } else if (sort === "amount") {
      primary = direction === "asc" ? a.amount - b.amount : b.amount - a.amount;
    } else {
      const aFrequency = cadenceOccurrencesPerYear(a.unit, a.interval);
      const bFrequency = cadenceOccurrencesPerYear(b.unit, b.interval);
      primary =
        direction === "asc" ? aFrequency - bFrequency : bFrequency - aFrequency;
    }
    if (primary !== 0) return primary;

    return (
      compareNullableDate(a.nextOccurrenceDate, b.nextOccurrenceDate, "asc") ||
      compareRuleNames(a, b) ||
      a.id.localeCompare(b.id)
    );
  });
}
