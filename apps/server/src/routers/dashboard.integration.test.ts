import { randomUUID } from "node:crypto";
import { createRouterClient } from "@orpc/server";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { db } from "@/db";
import { category, transaction } from "@/db/schema";
import { dashboardRouter } from "./dashboard";

describe.skipIf(!process.env.DATABASE_URL)("canvas category totals", () => {
  const userId = randomUUID();
  const range = { from: "2026-12-01", to: "2026-12-27" };
  const client = createRouterClient(dashboardRouter, {
    context: {
      cookieHeader: undefined,
      session: {
        user: {
          id: userId,
          name: "Dashboard test",
          email: "test@example.test",
          image: null,
        },
        expiresAt: new Date(Date.now() + 60_000),
      },
    },
  });

  afterAll(async () => {
    await db.delete(transaction).where(eq(transaction.userId, userId));
    await db.delete(category).where(eq(category.userId, userId));
  });

  it("shares totals across panels while preserving effective sides and refunds", async () => {
    const parentId = randomUUID();
    const childId = randomUUID();
    const otherId = randomUUID();
    const salaryId = randomUUID();
    const reversalId = randomUUID();
    const hiddenId = randomUUID();
    await db.insert(category).values({
      id: parentId,
      userId,
      name: "Parent",
    });
    await db.insert(category).values([
      { id: childId, userId, name: "Child", parentCategoryId: parentId },
      { id: otherId, userId, name: "Other" },
      { id: salaryId, userId, name: "Salary", treatAsIncome: true },
      { id: reversalId, userId, name: "Reversal", treatAsIncome: true },
      { id: hiddenId, userId, name: "Hidden", hideFromInsights: true },
    ]);
    const rows: Partial<typeof transaction.$inferInsert>[] = [
      { categoryId: childId, amount: -5_000 },
      { categoryId: childId, amount: 1_000 }, // Expense refund
      { categoryId: childId, amount: 500, flow: "income" },
      { categoryId: otherId, amount: -2_000 },
      { categoryId: salaryId, amount: 10_000 },
      { categoryId: reversalId, amount: -2_000 },
      { categoryId: hiddenId, amount: -9_000 },
      { categoryId: childId, amount: -9_000, flow: "transfer" },
      { categoryId: childId, amount: -9_000, reviewed: false },
      { categoryId: childId, amount: -9_000, excludedFromInsights: true },
      { categoryId: childId, amount: -9_000, date: "2026-11-30" },
      { categoryId: null, amount: -9_000 },
    ];
    await db.insert(transaction).values(
      rows.map((row) => ({
        userId,
        amount: 0,
        date: "2026-12-12",
        reviewed: true,
        transactionDetails: "Dashboard test",
        ...row,
      })),
    );

    const [canvas, expense, income, sankey] = await Promise.all([
      client.getCanvasOverview({ range }),
      client.getCategoryData(range),
      client.getCategoryData({ ...range, income: true }),
      client.getSankeyData(range),
    ]);
    expect(canvas.categoryData).toMatchObject([
      {
        amount: 2_000,
        count: 1,
        category: { id: otherId, parentCategory: null },
      },
      {
        amount: 4_000,
        count: 2,
        category: { id: childId, parentCategory: { id: parentId } },
      },
    ]);
    expect(canvas.incomeCategoryData).toMatchObject([
      {
        amount: 10_000,
        count: 1,
        category: { id: salaryId, treatAsIncome: true },
      },
      { amount: 500, count: 1, category: { id: childId, treatAsIncome: true } },
    ]);
    expect(canvas.sankeyData).toMatchObject({
      totalIncome: 8_500,
      totalExpenses: 6_000,
      savedAmount: 2_500,
      expensesByCategory: [
        { amount: 2_000, category: { id: otherId } },
        {
          amount: 4_000,
          category: { id: childId, parentCategory: { id: parentId } },
        },
      ],
    });
    expect(expense).toMatchObject(
      canvas.categoryData.map(({ amount, count, category }) => ({
        amount,
        count,
        category: { id: category.id },
      })),
    );
    expect(income).toMatchObject(
      canvas.incomeCategoryData.map(({ amount, count, category }) => ({
        amount,
        count,
        category: { id: category.id },
      })),
    );
    expect(sankey).toMatchObject({
      totalIncome: 8_500,
      totalExpenses: 6_000,
      savedAmount: 2_500,
    });
  });

  it("returns empty panels for an empty date range", async () => {
    const canvas = await client.getCanvasOverview({
      range: { from: "2020-01-01", to: "2020-01-01" },
    });
    expect(canvas.categoryData).toEqual([]);
    expect(canvas.incomeCategoryData).toEqual([]);
    expect(canvas.sankeyData).toEqual({
      totalIncome: 0,
      totalExpenses: 0,
      savedAmount: 0,
      expensesByCategory: [],
    });
  });
});
