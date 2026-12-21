import { and, eq, gte, inArray, lte, or } from "drizzle-orm";
import { format } from "date-fns";
import { z } from "zod";
import { db } from "@/db";
import { category, merchant, recurringRule, transaction } from "@/db/schema";
import {
  buildUpcomingForecast,
  computeCommittedRecurring,
  DEFAULT_HORIZON_DAYS,
  MAX_HORIZON_DAYS,
  nextOccurrence,
  summarizeMonthlyEquivalent,
  type RecurrenceSpec,
  upcomingMatchRange,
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

type RuleRow = typeof recurringRule.$inferSelect;

function toSpec(rule: RecurrenceSpec): RecurrenceSpec {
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
   * Projected occurrences from a short grace window in the past through `days`
   * ahead (default 14, max 90), each tagged with how it relates to the real
   * ledger:
   *
   * - `overdue` — due date passed, no matching transaction yet ("expected,
   *   not seen"). Rules with a merchant or category link can be flagged.
   * - `recorded` — a matching transaction already covers this occurrence
   *   (paid early): linked merchant/category, compatible amount, and date
   *   within the tolerance. `matchedTransactionId` is set only when exactly
   *   one user-owned transaction matches.
   * - `projected` — a plain forecast item.
   *
   * `summary` covers the full requested window before the 100-item response
   * cap (the query cost is one rules query plus at most one transaction query
   * for linked rules, independent of horizon length).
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
      const rules = await db
        .select()
        .from(recurringRule)
        .where(
          and(
            eq(recurringRule.userId, userId),
            eq(recurringRule.isActive, true),
          ),
        );

      // One transaction fetch for every rule with a merchant or category link
      // in the horizon (widened by the match tolerance), then match in memory.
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
      const identityConditions = [
        ...(merchantIds.length > 0
          ? [inArray(transaction.merchantId, merchantIds)]
          : []),
        ...(categoryIds.length > 0
          ? [inArray(transaction.categoryId, categoryIds)]
          : []),
      ];
      const matchRange = upcomingMatchRange(today, days);
      const horizonTransactions =
        identityConditions.length > 0
          ? await db
              .select({
                id: transaction.id,
                merchantId: transaction.merchantId,
                categoryId: transaction.categoryId,
                amount: transaction.amount,
                date: transaction.date,
              })
              .from(transaction)
              .where(
                and(
                  eq(transaction.userId, userId),
                  or(...identityConditions),
                  gte(transaction.date, matchRange.from),
                  lte(transaction.date, matchRange.to),
                ),
              )
          : [];

      return buildUpcomingForecast({
        rules,
        transactions: horizonTransactions,
        today,
        days,
      });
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
        isAmountEstimated: recurringRule.isAmountEstimated,
        isActive: recurringRule.isActive,
        merchantId: recurringRule.merchantId,
        categoryId: recurringRule.categoryId,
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
