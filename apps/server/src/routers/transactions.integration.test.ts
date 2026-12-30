import crypto from "node:crypto";
import { createRouterClient } from "@orpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.hoisted(() => {
  process.env.DISCORD_CLIENT_ID ||= "test-client-id";
  process.env.DISCORD_CLIENT_SECRET ||= "test-client-secret";
  process.env.CORS_ORIGIN ||= "http://localhost:3001";
});

import { db } from "@/db";
import {
  category,
  merchant,
  merchantKeyword,
  transaction,
  user,
} from "@/db/schema";
import { MAX_BULK_TRANSACTION_IDS } from "@/routers/transactions";
import { appRouter } from "@/routers/index";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const trackedUserIds: string[] = [];
const trackedTransactionIds: string[] = [];

function clientFor(userId: string) {
  return createRouterClient(appRouter, {
    context: {
      cookieHeader: undefined,
      session: {
        user: {
          id: userId,
          name: "Test User",
          email: `${userId}@example.test`,
          emailVerified: true,
          image: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        expiresAt: new Date(Date.now() + 60_000),
      },
    } as never,
  });
}

async function createTestUser(label: string) {
  const id = `test-${label}-${crypto.randomUUID()}`;
  trackedUserIds.push(id);
  await db.insert(user).values({
    id,
    name: `Test ${label}`,
    email: `${id}@example.test`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

async function createTestCategory(
  userId: string,
  name: string,
  options: { treatAsIncome?: boolean; hideFromInsights?: boolean } = {},
) {
  const [row] = await db
    .insert(category)
    .values({
      userId,
      name,
      treatAsIncome: options.treatAsIncome ?? false,
      hideFromInsights: options.hideFromInsights ?? false,
    })
    .returning();
  return row;
}

async function createTestMerchant(
  userId: string,
  name: string,
  recommendedCategoryId: string | null = null,
) {
  const [row] = await db
    .insert(merchant)
    .values({ userId, name, recommendedCategoryId })
    .returning();
  return row;
}

async function createTestTransaction(
  userId: string,
  overrides: Partial<typeof transaction.$inferInsert> = {},
) {
  const [row] = await db
    .insert(transaction)
    .values({
      userId,
      amount: -1000,
      date: "2026-03-01",
      transactionDetails: `Test transaction ${crypto.randomUUID()}`,
      ...overrides,
    })
    .returning();
  trackedTransactionIds.push(row.id);
  return row;
}

afterEach(async () => {
  if (!hasDatabase) return;
  const transactionIds = trackedTransactionIds.splice(0);
  if (transactionIds.length > 0) {
    await db.delete(transaction).where(inArray(transaction.id, transactionIds));
  }
  const userIds = trackedUserIds.splice(0);
  if (userIds.length > 0) {
    await db.delete(transaction).where(inArray(transaction.userId, userIds));
    await db
      .delete(merchantKeyword)
      .where(inArray(merchantKeyword.userId, userIds));
    await db.delete(merchant).where(inArray(merchant.userId, userIds));
    await db.delete(category).where(inArray(category.userId, userIds));
    await db.delete(user).where(inArray(user.id, userIds));
  }
});

describe.skipIf(!hasDatabase)("transaction bulk operations (Postgres)", () => {
  it("sets explicit review state per row, reports partial failures and enforces user ownership", async () => {
    const userA = await createTestUser("a");
    const userB = await createTestUser("b");
    const catA = await createTestCategory(userA, "Food");
    const merA = await createTestMerchant(userA, "Cafe");
    const complete = await createTestTransaction(userA, {
      categoryId: catA.id,
      merchantId: merA.id,
      reviewed: false,
    });
    const incomplete = await createTestTransaction(userA, {
      reviewed: false,
    });
    const missingCategory = await createTestTransaction(userA, {
      merchantId: merA.id,
    });
    const missingMerchant = await createTestTransaction(userA, {
      categoryId: catA.id,
    });
    const secondComplete = await createTestTransaction(userA, {
      categoryId: catA.id,
      merchantId: merA.id,
    });
    const foreign = await createTestTransaction(userB, { reviewed: false });

    const clientA = clientFor(userA);
    const result = await clientA.transactions.bulkUpdateTransactionReviewed({
      ids: [
        secondComplete.id,
        incomplete.id,
        foreign.id,
        "missing-id",
        missingCategory.id,
        complete.id,
        missingMerchant.id,
        secondComplete.id,
      ],
      reviewed: true,
    });

    expect(result.succeededIds).toEqual([secondComplete.id, complete.id]);
    expect(result.failed).toEqual([
      {
        id: incomplete.id,
        message: "Assign a category and merchant before reviewing",
      },
      {
        id: foreign.id,
        message: "Unauthorized to update this transaction",
      },
      { id: "missing-id", message: "Transaction not found" },
      {
        id: missingCategory.id,
        message: "Assign a category before reviewing",
      },
      {
        id: missingMerchant.id,
        message: "Assign a merchant before reviewing",
      },
    ]);

    const refreshed = await db.query.transaction.findMany({
      where: inArray(transaction.id, [complete.id, incomplete.id, foreign.id]),
    });
    expect(refreshed.find((row) => row.id === complete.id)?.reviewed).toBe(
      true,
    );
    expect(refreshed.find((row) => row.id === incomplete.id)?.reviewed).toBe(
      false,
    );
    expect(refreshed.find((row) => row.id === foreign.id)?.reviewed).toBe(
      false,
    );

    const unreviewed = await clientA.transactions.bulkUpdateTransactionReviewed(
      {
        ids: [complete.id, incomplete.id],
        reviewed: false,
      },
    );
    expect(unreviewed.succeededIds).toEqual([complete.id, incomplete.id]);
    expect(unreviewed.failed).toEqual([]);
  });

  it("rejects foreign category and merchant targets and keeps merchant side effects scoped", async () => {
    const userA = await createTestUser("a");
    const userB = await createTestUser("b");
    const catA = await createTestCategory(userA, "A category");
    const catB = await createTestCategory(userB, "B category");
    const merA = await createTestMerchant(userA, "A merchant", catA.id);
    const merB = await createTestMerchant(userB, "B merchant", catB.id);
    const txA = await createTestTransaction(userA, {
      transactionDetails: "BLUE BOTTLE 123",
    });
    const txB = await createTestTransaction(userB, {
      transactionDetails: "FOREIGN SHOP",
      categoryId: catB.id,
      merchantId: merB.id,
    });
    const clientA = clientFor(userA);

    await expect(
      clientA.transactions.bulkUpdateTransactionCategory({
        ids: [txA.id],
        categoryId: catB.id,
      }),
    ).rejects.toThrow(/Category not found/);
    await expect(
      clientA.transactions.bulkUpdateTransactionMerchant({
        ids: [txA.id],
        merchantId: merB.id,
      }),
    ).rejects.toThrow(/Merchant not found/);

    const before = await db.query.transaction.findFirst({
      where: eq(transaction.id, txA.id),
    });
    expect(before?.categoryId).toBeNull();
    expect(before?.merchantId).toBeNull();

    const categoryResult =
      await clientA.transactions.bulkUpdateTransactionCategory({
        ids: [txA.id, txB.id],
        categoryId: catA.id,
      });
    expect(categoryResult.succeededIds).toEqual([txA.id]);
    expect(categoryResult.failed.map((entry) => entry.id)).toEqual([txB.id]);

    const merchantResult =
      await clientA.transactions.bulkUpdateTransactionMerchant({
        ids: [txA.id, txB.id],
        merchantId: merA.id,
      });
    expect(merchantResult.succeededIds).toEqual([txA.id]);
    expect(merchantResult.failed.map((entry) => entry.id)).toEqual([txB.id]);

    const updatedA = await db.query.transaction.findFirst({
      where: eq(transaction.id, txA.id),
    });
    expect(updatedA?.merchantId).toBe(merA.id);
    expect(updatedA?.categoryId).toBe(catA.id);
    const keywords = await db.query.merchantKeyword.findMany({
      where: and(
        eq(merchantKeyword.merchantId, merA.id),
        eq(merchantKeyword.userId, userA),
      ),
    });
    expect(keywords.map((keyword) => keyword.keyword)).toContain(
      "BLUE BOTTLE 123",
    );

    const updatedB = await db.query.transaction.findFirst({
      where: eq(transaction.id, txB.id),
    });
    expect(updatedB?.merchantId).toBe(merB.id);
    expect(updatedB?.categoryId).toBe(catB.id);

    // Clearing the merchant also forgets the learned keyword.
    const clearResult =
      await clientA.transactions.bulkUpdateTransactionMerchant({
        ids: [txA.id],
        merchantId: null,
      });
    expect(clearResult.succeededIds).toEqual([txA.id]);
    const cleared = await db.query.transaction.findFirst({
      where: eq(transaction.id, txA.id),
    });
    expect(cleared?.merchantId).toBeNull();
    const remainingKeywords = await db.query.merchantKeyword.findMany({
      where: and(
        eq(merchantKeyword.merchantId, merA.id),
        eq(merchantKeyword.userId, userA),
      ),
    });
    expect(remainingKeywords).toHaveLength(0);
  });

  it("handles more than one page of results, scopes deletes by user and enforces id limits", async () => {
    const userA = await createTestUser("a");
    const userB = await createTestUser("b");
    const totalForA = MAX_BULK_TRANSACTION_IDS + 30;
    const rows = Array.from({ length: totalForA }, (_, index) => ({
      userId: userA,
      amount: -(index + 1),
      date: "2026-03-02",
      transactionDetails: `Bulk row ${index + 1}`,
    }));
    await db.insert(transaction).values(rows);
    const foreign = await createTestTransaction(userB, {
      transactionDetails: "Foreign row",
    });
    const clientA = clientFor(userA);

    const firstPage = await clientA.transactions.getView({
      scope: "ledger",
      reviewState: "all",
      side: "all",
      sort: "date",
      page: 1,
      pageSize: 25,
    });
    const secondPage = await clientA.transactions.getView({
      scope: "ledger",
      reviewState: "all",
      side: "all",
      sort: "date",
      page: 2,
      pageSize: 25,
    });
    expect(firstPage.pagination.total).toBe(totalForA);
    expect(firstPage.pagination.totalPages).toBeGreaterThan(1);
    expect(firstPage.transactions).toHaveLength(25);
    expect(secondPage.transactions).toHaveLength(25);
    expect(firstPage.transactions.map((row) => row.id)).not.toEqual(
      secondPage.transactions.map((row) => row.id),
    );

    const pageOneIds = firstPage.transactions.map((row) => row.id);
    const deleteResult = await clientA.transactions.bulkDeleteTransactions({
      ids: [...pageOneIds, foreign.id],
    });
    expect(deleteResult.succeededIds).toEqual(pageOneIds);
    expect(deleteResult.failed).toEqual([
      { id: foreign.id, message: "Transaction not found" },
    ]);

    const afterDelete = await clientA.transactions.getView({
      scope: "ledger",
      reviewState: "all",
      side: "all",
      sort: "date",
      page: 1,
      pageSize: 25,
    });
    expect(afterDelete.pagination.total).toBe(totalForA - 25);
    expect(afterDelete.pagination.totalPages).toBeGreaterThan(1);
    const foreignStillExists = await db.query.transaction.findFirst({
      where: eq(transaction.id, foreign.id),
    });
    expect(foreignStillExists).toBeTruthy();

    const tooManyIds = Array.from(
      { length: MAX_BULK_TRANSACTION_IDS + 1 },
      (_, index) => `id-${index}`,
    );
    await expect(
      clientA.transactions.bulkDeleteTransactions({ ids: tooManyIds }),
    ).rejects.toThrow();
  });

  it("keeps pages stable across tied amounts and hydrates only matching rows", async () => {
    const userA = await createTestUser("a");
    const userB = await createTestUser("b");
    const cat = await createTestCategory(userA, "Groceries");
    const mer = await createTestMerchant(userA, "Shop");
    const matches = await Promise.all(
      Array.from({ length: 3 }, () =>
        createTestTransaction(userA, {
          transactionDetails: "Coffee",
          categoryId: cat.id,
          merchantId: mer.id,
          suggestedCategoryId: cat.id,
          suggestedMerchantId: mer.id,
        }),
      ),
    );
    await createTestTransaction(userA, { transactionDetails: "Tea" });
    await createTestTransaction(userB, { transactionDetails: "Coffee" });

    const client = clientFor(userA);
    const expectedIds = matches.map((row) => row.id).sort();
    for (const sort of ["date", "amount"] as const) {
      const filter = {
        text: "Coffee",
        side: "expense",
        pageSize: 2,
        sort,
      } as const;
      const first = await client.transactions.getView({ ...filter, page: 1 });
      const second = await client.transactions.getView({ ...filter, page: 2 });
      const empty = await client.transactions.getView({ ...filter, page: 3 });
      expect(first.transactions.map((row) => row.id)).toEqual(
        expectedIds.slice(0, 2),
      );
      expect(second.transactions.map((row) => row.id)).toEqual(
        expectedIds.slice(2),
      );
      expect(second.transactions[0]).toMatchObject({
        category: { id: cat.id },
        merchant: { id: mer.id },
        suggestedCategory: { id: cat.id },
        suggestedMerchant: { id: mer.id },
      });
      expect(empty).toMatchObject({
        transactions: [],
        pagination: { total: 3, totalPages: 2, page: 3 },
      });
    }
  });

  it("aggregates full filtered totals in SQL with transfer and refund semantics", async () => {
    const userA = await createTestUser("a");
    const userB = await createTestUser("b");
    const incomeCategory = await createTestCategory(userA, "Salary", {
      treatAsIncome: true,
    });
    const expenseCategory = await createTestCategory(userA, "Shopping");
    const hiddenCategory = await createTestCategory(userA, "Hidden", {
      hideFromInsights: true,
    });
    await createTestTransaction(userA, {
      amount: 5000,
      date: "2026-01-10",
      categoryId: incomeCategory.id,
    });
    await createTestTransaction(userA, {
      amount: -3000,
      date: "2026-02-10",
      categoryId: expenseCategory.id,
    });
    // Refund on the expense side reduces net expenses.
    await createTestTransaction(userA, {
      amount: 500,
      date: "2026-02-15",
      categoryId: expenseCategory.id,
    });
    // Transfers count in total but not in income/expenses/net.
    await createTestTransaction(userA, {
      amount: -1000,
      date: "2026-03-01",
      flow: "transfer",
      categoryId: hiddenCategory.id,
    });
    // Another user's matching data must never enter the summary.
    await createTestTransaction(userB, {
      amount: 999999,
      date: "2026-01-10",
      categoryId: expenseCategory.id,
    });
    const clientA = clientFor(userA);

    const ledger = await clientA.transactions.getViewSummary({
      scope: "ledger",
      reviewState: "all",
      side: "all",
    });
    expect(ledger).toMatchObject({
      totalCount: 4,
      totalAmount: 1500,
      incomeAmount: 5000,
      expenseAmount: 2500,
      netAmount: 2500,
      averageAmount: 375,
    });

    const insights = await clientA.transactions.getViewSummary({
      scope: "insights",
      reviewState: "all",
      side: "all",
    });
    expect(insights).toMatchObject({
      totalCount: 3,
      totalAmount: 2500,
      incomeAmount: 5000,
      expenseAmount: 2500,
      netAmount: 2500,
    });

    const expenseOnly = await clientA.transactions.getViewSummary({
      scope: "ledger",
      reviewState: "all",
      side: "expense",
    });
    expect(expenseOnly).toMatchObject({
      totalCount: 2,
      totalAmount: -2500,
      incomeAmount: 0,
      expenseAmount: 2500,
      netAmount: -2500,
    });

    // The summary is over the whole filtered set, not a single page.
    const page = await clientA.transactions.getView({
      scope: "ledger",
      reviewState: "all",
      side: "all",
      sort: "date",
      page: 1,
      pageSize: 1,
    });
    expect(page.transactions).toHaveLength(1);
    expect(ledger.totalCount).toBe(4);

    const monthly = await clientA.transactions.getViewSummary({
      scope: "ledger",
      reviewState: "all",
      side: "all",
      categories: [expenseCategory.id],
    });
    expect(monthly.totalCount).toBe(2);
    expect(monthly.monthlyAverage).toBe(-2500);
  });
});
