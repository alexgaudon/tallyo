import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { addDays, format, subDays } from "date-fns";
import { z } from "zod";
import { db } from "@/db";
import { category, merchant, recurringRule, transaction } from "@/db/schema";
import {
  computeCommittedRecurring,
  nextOccurrence,
  nextOccurrences,
  type RecurrenceSpec,
  summarizeMonthlyEquivalent,
  summarizeProjectedRecurring,
} from "@/lib/recurring";
import { protectedProcedure } from "../lib/orpc";

/**
 * Recurring-transaction rules. Forecast-only by design: these procedures never
 * insert into `transactions` — the ledger stays owned by the user's imports,
 * manual entries, and the external API/MCP. The dashboard reads `upcoming` to
 * show projected occurrences; a "recorded" one just means a real transaction
 * already covers it.
 */

const recurrenceFields = {
  unit: z.enum(["weekly", "monthly", "yearly"]),
  interval: z.number().int().min(1).max(52),
  anchorDate: z.iso.date(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  endDate: z.iso.date().nullable().optional(),
};

/** Full rule payload. Shared with the MCP tools so the two surfaces never drift. */
export const ruleInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  // Signed integer cents like transactions: negative expense, positive income.
  amount: z
    .number()
    .int()
    .refine((value) => value !== 0, "Amount cannot be zero"),
  merchantId: z.string().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  isAmountEstimated: z.boolean(),
  isActive: z.boolean(),
  ...recurrenceFields,
});

export const ruleUpdateSchema = ruleInputSchema.partial().extend({
  id: z.string(),
});

/** How many days back an unmet occurrence stays visible as "expected". */
const OVERDUE_GRACE_DAYS = 5;
/** Tolerance around an occurrence date for finding its real transaction. */
const RECORDED_MATCH_DAYS = 5;
/** Default and bounds for the upcoming horizon, in days. */
const DEFAULT_HORIZON_DAYS = 14;
const MAX_HORIZON_DAYS = 60;
/** Response cap so a huge horizon stays a list, not a firehose. */
const MAX_UPCOMING_ITEMS = 100;

type RuleRow = typeof recurringRule.$inferSelect;

function toSpec(rule: RuleRow): RecurrenceSpec {
  return {
    unit: rule.unit,
    interval: rule.interval,
    anchorDate: rule.anchorDate,
    dayOfMonth: rule.dayOfMonth,
    endDate: rule.endDate,
  };
}

/**
 * Attaches merchant/category names to rules with two `inArray` lookups instead
 * of per-row queries, then computes each rule's next occurrence.
 */
async function decorateRules(rules: RuleRow[], today: string) {
  const merchantIds = [
    ...new Set(
      rules
        .map((rule) => rule.merchantId)
        .filter((id): id is string => id != null),
    ),
  ];
  const categoryIds = [
    ...new Set(
      rules
        .map((rule) => rule.categoryId)
        .filter((id): id is string => id != null),
    ),
  ];

  const [merchants, categories] = await Promise.all([
    merchantIds.length > 0
      ? db
          .select({ id: merchant.id, name: merchant.name })
          .from(merchant)
          .where(inArray(merchant.id, merchantIds))
      : Promise.resolve([] as Array<{ id: string; name: string }>),
    categoryIds.length > 0
      ? db
          .select({
            id: category.id,
            name: category.name,
            icon: category.icon,
          })
          .from(category)
          .where(inArray(category.id, categoryIds))
      : Promise.resolve(
          [] as Array<{ id: string; name: string; icon: string | null }>,
        ),
  ]);

  const merchantNames = new Map(merchants.map((row) => [row.id, row.name]));
  const categoryMeta = new Map(
    categories.map((row) => [row.id, { name: row.name, icon: row.icon }]),
  );

  return rules.map((rule) => ({
    ...rule,
    merchantName: rule.merchantId
      ? (merchantNames.get(rule.merchantId) ?? null)
      : null,
    categoryName: rule.categoryId
      ? (categoryMeta.get(rule.categoryId)?.name ?? null)
      : null,
    categoryIcon: rule.categoryId
      ? (categoryMeta.get(rule.categoryId)?.icon ?? null)
      : null,
    nextOccurrenceDate: nextOccurrence(toSpec(rule), today)?.date ?? null,
  }));
}

export const recurringRouter = {
  list: protectedProcedure.handler(async ({ context }) => {
    const rules = await db
      .select()
      .from(recurringRule)
      .where(eq(recurringRule.userId, context.session.user.id));

    const today = format(new Date(), "yyyy-MM-dd");
    const decorated = await decorateRules(rules, today);

    return {
      rules: decorated.sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        const aNext = a.nextOccurrenceDate ?? "9999-12-31";
        const bNext = b.nextOccurrenceDate ?? "9999-12-31";
        if (aNext !== bNext) return aNext < bNext ? -1 : 1;
        return a.name.localeCompare(b.name);
      }),
    };
  }),

  create: protectedProcedure
    .input(ruleInputSchema)
    .handler(async ({ context, input }) => {
      const created = await db
        .insert(recurringRule)
        .values({
          userId: context.session.user.id,
          name: input.name,
          amount: input.amount,
          merchantId: input.merchantId ?? null,
          categoryId: input.categoryId ?? null,
          unit: input.unit,
          interval: input.interval,
          anchorDate: input.anchorDate,
          dayOfMonth: input.dayOfMonth ?? null,
          isAmountEstimated: input.isAmountEstimated,
          isActive: input.isActive,
          endDate: input.endDate ?? null,
        })
        .returning();

      if (created.length === 0) throw new Error("Failed to create rule");
      return { rule: created[0] };
    }),

  update: protectedProcedure
    .input(ruleUpdateSchema)
    .handler(async ({ context, input }) => {
      const { id, ...changes } = input;
      const updated = await db
        .update(recurringRule)
        .set({ ...changes, updatedAt: new Date() })
        .where(
          and(
            eq(recurringRule.id, id),
            eq(recurringRule.userId, context.session.user.id),
          ),
        )
        .returning();

      if (updated.length === 0) {
        throw new Error("Recurring rule not found or update failed");
      }
      return { rule: updated[0] };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ context, input }) => {
      const deleted = await db
        .delete(recurringRule)
        .where(
          and(
            eq(recurringRule.id, input.id),
            eq(recurringRule.userId, context.session.user.id),
          ),
        )
        .returning();

      if (deleted.length === 0) {
        throw new Error("Recurring rule not found");
      }
      return { success: true };
    }),

  /**
   * Estimated monthly-equivalent overview from active rules, separate from the
   * selected-date unpaid forecast. Paused and ended rules are excluded.
   */
  overview: protectedProcedure.handler(async ({ context }) => {
    const today = format(new Date(), "yyyy-MM-dd");
    const rules = await db
      .select()
      .from(recurringRule)
      .where(
        and(
          eq(recurringRule.userId, context.session.user.id),
          eq(recurringRule.isActive, true),
        ),
      );

    return summarizeMonthlyEquivalent(rules, today);
  }),

  /**
   * Projected occurrences for the dashboard: everything due from a short grace
   * window in the past through `days` ahead, each tagged with how it relates
   * to the real ledger:
   *
   * - `overdue` — due date passed, no matching transaction yet ("expected,
   *   not seen"). Only merchant-linked rules can be flagged, since matching
   *   rides on the merchant.
   * - `recorded` — a matching transaction already covers a future occurrence
   *   (paid early). Past occurrences that matched are simply omitted; the
   *   ledger already shows them.
   * - `projected` — a plain forecast item.
   */
  upcoming: protectedProcedure
    .input(
      z
        .object({
          days: z.number().int().min(1).max(MAX_HORIZON_DAYS).optional(),
        })
        .optional(),
    )
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;
      const days = input?.days ?? DEFAULT_HORIZON_DAYS;

      const today = format(new Date(), "yyyy-MM-dd");
      const from = format(
        subDays(new Date(), OVERDUE_GRACE_DAYS),
        "yyyy-MM-dd",
      );
      const to = format(addDays(new Date(), days), "yyyy-MM-dd");

      const rules = await db
        .select()
        .from(recurringRule)
        .where(
          and(
            eq(recurringRule.userId, userId),
            eq(recurringRule.isActive, true),
          ),
        );

      if (rules.length === 0) {
        return {
          range: { from, to },
          items: [],
          summary: summarizeProjectedRecurring([]),
          totalItems: 0,
        };
      }

      // One transaction fetch for every merchant-linked rule in the horizon
      // (widened by the match tolerance), then match in memory.
      const merchantIds = [
        ...new Set(
          rules
            .map((rule) => rule.merchantId)
            .filter((id): id is string => id != null),
        ),
      ];
      const horizonTransactions =
        merchantIds.length > 0
          ? await db
              .select({
                id: transaction.id,
                merchantId: transaction.merchantId,
                date: transaction.date,
                amount: transaction.amount,
              })
              .from(transaction)
              .where(
                and(
                  eq(transaction.userId, userId),
                  inArray(transaction.merchantId, merchantIds),
                  gte(
                    transaction.date,
                    format(
                      subDays(
                        new Date(),
                        OVERDUE_GRACE_DAYS + RECORDED_MATCH_DAYS,
                      ),
                      "yyyy-MM-dd",
                    ),
                  ),
                  lte(
                    transaction.date,
                    format(
                      addDays(new Date(), days + RECORDED_MATCH_DAYS),
                      "yyyy-MM-dd",
                    ),
                  ),
                ),
              )
          : [];

      const items = rules
        .flatMap((rule) => {
          const occurrences = nextOccurrences(toSpec(rule), from, to);
          return occurrences.map((occurrence) => {
            const matched = rule.merchantId
              ? horizonTransactions.some(
                  (row) =>
                    row.merchantId === rule.merchantId &&
                    Math.abs(dayDiff(row.date, occurrence.date)) <=
                      RECORDED_MATCH_DAYS,
                )
              : false;

            let status: "projected" | "recorded" | "overdue" | "dropped";
            if (matched) {
              status = "recorded";
            } else if (occurrence.date < today) {
              // Without a merchant there is no honest way to verify the bill,
              // so past occurrences are dropped instead of nagging forever.
              status = rule.merchantId ? "overdue" : "dropped";
            } else {
              status = "projected";
            }

            return {
              key: `${rule.id}:${occurrence.date}`,
              ruleId: rule.id,
              name: rule.name,
              amount: rule.amount,
              isAmountEstimated: rule.isAmountEstimated,
              date: occurrence.date,
              status,
              merchantId: rule.merchantId,
              categoryId: rule.categoryId,
              unit: rule.unit,
              interval: rule.interval,
            };
          });
        })
        .filter((item) => item.status !== "dropped")
        // Past occurrences lead the list (they are the actionable ones),
        // then chronological order.
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

      return {
        range: { from, to },
        items: items.slice(0, MAX_UPCOMING_ITEMS),
        summary: summarizeProjectedRecurring(items),
        totalItems: items.length,
      };
    }),

  /**
   * Committed recurring expenses left this month, for the month-end spend
   * projection. Shared with the dashboard router so the canvas stats and any
   * other consumer compute it identically.
   */
  getCommittedRemaining: protectedProcedure.handler(async ({ context }) => {
    const rules = await db
      .select({
        unit: recurringRule.unit,
        interval: recurringRule.interval,
        anchorDate: recurringRule.anchorDate,
        dayOfMonth: recurringRule.dayOfMonth,
        endDate: recurringRule.endDate,
        amount: recurringRule.amount,
        isActive: recurringRule.isActive,
        merchantId: recurringRule.merchantId,
      })
      .from(recurringRule)
      .where(
        and(
          eq(recurringRule.userId, context.session.user.id),
          eq(recurringRule.isActive, true),
        ),
      );

    return computeCommittedRecurring(rules);
  }),
};

/** Whole-day difference between two `yyyy-MM-dd` strings. */
function dayDiff(a: string, b: string): number {
  return Math.round(
    (new Date(`${a}T00:00:00`).getTime() -
      new Date(`${b}T00:00:00`).getTime()) /
      (1000 * 60 * 60 * 24),
  );
}
