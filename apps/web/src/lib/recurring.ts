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
