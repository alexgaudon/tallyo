import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { recurringRule, transaction } from "@/db/schema";
import {
  findRuleMatchingTransactions,
  ruleAmountBounds,
  ruleHasMatchIdentity,
} from "@/lib/recurring";

/**
 * Resolves all ledger rows that genuinely match a recurring rule: same
 * configured merchant/category links, compatible amount, and a date within the
 * recorded-match tolerance of one of the rule's occurrences.
 */
export async function getRuleMatchedTransactionIds(
  userId: string,
  ruleId: string,
): Promise<string[]> {
  const [rule] = await db
    .select({
      id: recurringRule.id,
      amount: recurringRule.amount,
      isAmountEstimated: recurringRule.isAmountEstimated,
      merchantId: recurringRule.merchantId,
      categoryId: recurringRule.categoryId,
      unit: recurringRule.unit,
      interval: recurringRule.interval,
      anchorDate: recurringRule.anchorDate,
      dayOfMonth: recurringRule.dayOfMonth,
      endDate: recurringRule.endDate,
    })
    .from(recurringRule)
    .where(and(eq(recurringRule.id, ruleId), eq(recurringRule.userId, userId)))
    .limit(1);

  if (!rule || !ruleHasMatchIdentity(rule)) return [];

  const bounds = ruleAmountBounds(rule);
  const conditions = [
    eq(transaction.userId, userId),
    gte(transaction.amount, bounds.min),
    lte(transaction.amount, bounds.max),
  ];
  if (rule.merchantId) {
    conditions.push(eq(transaction.merchantId, rule.merchantId));
  }
  if (rule.categoryId) {
    conditions.push(eq(transaction.categoryId, rule.categoryId));
  }

  const candidates = await db
    .select({
      id: transaction.id,
      merchantId: transaction.merchantId,
      categoryId: transaction.categoryId,
      amount: transaction.amount,
      date: transaction.date,
    })
    .from(transaction)
    .where(and(...conditions));

  return findRuleMatchingTransactions(rule, candidates).map((row) => row.id);
}
