import type { DashboardSankeyData } from "../../../server/src/routers";

type Category = DashboardSankeyData["expensesByCategory"][number]["category"];
type Expense = {
  amount: number;
  category: Pick<Category, "id" | "name"> & {
    parentCategory: Pick<Category, "id" | "name"> | null;
  };
};

export interface ExpenseFlow {
  id: string;
  label: string;
  amount: number;
  categories: { id: string; label: string; amount: number }[];
}

export function groupExpenseFlows(expenses: Expense[]): ExpenseFlow[] {
  const parents = new Map(
    expenses.map(({ category }) => [category.id, category.parentCategory]),
  );
  const groups = new Map<string, ExpenseFlow>();

  for (const { amount, category } of expenses) {
    if (amount <= 0) continue;
    let root: { id: string; name: string } = category;
    const visited = new Set([root.id]);
    for (
      let parent = parents.get(root.id);
      parent;
      parent = parents.get(root.id)
    ) {
      if (visited.has(parent.id)) break;
      visited.add(parent.id);
      root = parent;
    }

    let group = groups.get(root.id);
    if (!group) {
      group = { id: root.id, label: root.name, amount: 0, categories: [] };
      groups.set(root.id, group);
    }
    group.amount += amount;
    group.categories.push({ id: category.id, label: category.name, amount });
  }

  return [...groups.values()].sort((a, b) => b.amount - a.amount);
}

/** Connect two vertical segments with a filled ribbon. */
export function incomeRibbon(sourceY: number, targetY: number, width: number) {
  return `M0 ${sourceY} C52 ${sourceY} 48 ${targetY} 100 ${targetY} V${targetY + width} C48 ${targetY + width} 52 ${sourceY + width} 0 ${sourceY + width} Z`;
}

export const FLOW_SOURCE_HEIGHT = 128;
const ROW_GAP = 4;

export function layoutIncomeFlow<T extends { amount: number }>(
  destinations: T[],
  totalFlow: number,
  sourceIncome: number = totalFlow,
) {
  const bands = destinations.map((destination) => {
    const width =
      totalFlow > 0
        ? (Math.max(0, destination.amount) / totalFlow) * FLOW_SOURCE_HEIGHT
        : 0;
    return { ...destination, width, rowHeight: Math.max(42, width + 4) };
  });
  const rowsHeight =
    bands.reduce((height, row) => height + row.rowHeight, 0) +
    Math.max(0, bands.length - 1) * ROW_GAP;
  const height = Math.max(rowsHeight, FLOW_SOURCE_HEIGHT);
  let sourceY = (height - FLOW_SOURCE_HEIGHT) / 2;
  let rowY = (height - rowsHeight) / 2;
  const rows = bands.map((band) => {
    const path = incomeRibbon(
      sourceY,
      rowY + (band.rowHeight - band.width) / 2,
      band.width,
    );
    sourceY += band.width;
    rowY += band.rowHeight + ROW_GAP;
    return { ...band, path };
  });
  const safeTotal = Math.max(0, totalFlow);
  const safeIncome = Math.min(safeTotal, Math.max(0, sourceIncome));
  return {
    height,
    rows,
    source: {
      incomeHeight:
        safeTotal > 0
          ? (safeIncome / safeTotal) * FLOW_SOURCE_HEIGHT
          : FLOW_SOURCE_HEIGHT,
      shortfallHeight:
        safeTotal > 0
          ? ((safeTotal - safeIncome) / safeTotal) * FLOW_SOURCE_HEIGHT
          : 0,
    },
  };
}
