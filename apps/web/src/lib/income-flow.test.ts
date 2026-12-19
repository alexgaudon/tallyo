import { describe, expect, it } from "vite-plus/test";
import {
  FLOW_SOURCE_HEIGHT,
  groupExpenseFlows,
  layoutIncomeFlow,
} from "./income-flow";

describe("groupExpenseFlows", () => {
  it("groups direct and nested spending without double counting or losing drill-down IDs", () => {
    const housing = { id: "housing", name: "Housing" };
    const utilities = { id: "utilities", name: "Utilities" };
    expect(
      groupExpenseFlows([
        { amount: 1700, category: { ...housing, parentCategory: null } },
        { amount: 200, category: { ...utilities, parentCategory: housing } },
        {
          amount: 100,
          category: {
            id: "power",
            name: "Electricity",
            parentCategory: utilities,
          },
        },
        {
          amount: 300,
          category: { id: "food", name: "Food", parentCategory: null },
        },
        {
          amount: 0,
          category: { id: "zero", name: "Zero", parentCategory: null },
        },
      ]),
    ).toMatchObject([
      {
        id: "housing",
        amount: 2000,
        categories: [{ id: "housing" }, { id: "utilities" }, { id: "power" }],
      },
      { id: "food", amount: 300, categories: [{ id: "food" }] },
    ]);
  });
});

describe("layoutIncomeFlow", () => {
  it("allocates the full source proportionally including the remainder", () => {
    const { rows } = layoutIncomeFlow(
      [{ amount: 6000 }, { amount: 4000 }],
      10000,
    );
    expect(rows[0].width).toBeCloseTo(FLOW_SOURCE_HEIGHT * 0.6);
    expect(rows[1].width).toBeCloseTo(FLOW_SOURCE_HEIGHT * 0.4);
    expect(rows[0].rowHeight).toBeGreaterThan(rows[0].width);
  });

  it("does not render a negative balance as a ribbon", () => {
    const { rows } = layoutIncomeFlow(
      [{ amount: 2000 }, { amount: -1000 }],
      2000,
    );
    expect(rows[0].width).toBe(FLOW_SOURCE_HEIGHT);
    expect(rows[1].width).toBe(0);
  });

  it("splits the source proportionally when expenses exceed income", () => {
    const { rows, source } = layoutIncomeFlow(
      [{ amount: 15000 }, { amount: -5000 }],
      15000,
      10000,
    );
    expect(rows[0].width).toBe(FLOW_SOURCE_HEIGHT);
    expect(rows[1].width).toBe(0);
    expect(source.incomeHeight).toBeCloseTo(
      FLOW_SOURCE_HEIGHT * (10000 / 15000),
    );
    expect(source.shortfallHeight).toBeCloseTo(
      FLOW_SOURCE_HEIGHT * (5000 / 15000),
    );
    expect(source.incomeHeight + source.shortfallHeight).toBeCloseTo(
      FLOW_SOURCE_HEIGHT,
    );
  });
});
