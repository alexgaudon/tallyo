import "dotenv/config";
import { format, getDaysInMonth, parseISO } from "date-fns";
import { and, eq } from "drizzle-orm";
import { db } from "./index";
import {
  category,
  merchant,
  recurringRule,
  settings,
  transaction,
} from "./schema/app";

/**
 * Demo data seeder: fills the dashboard canvas with realistic reviewed
 * history so the redesigned layout can be reviewed with meaningful numbers.
 *
 * - Generates a full month of everyday spending for every month that is
 *   currently empty, mirroring the conventions already in the ledger
 *   (salary on the 1st/15th, rent on the 1st, bills early in the month).
 * - December is generated only up to today, so the month-to-date KPIs and
 *   the spend calendar read like a real mid-month snapshot.
 * - Adds a handful of active recurring rules (with merchant links) so the
 *   Upcoming panel shows projected, recorded, and overdue occurrences.
 * - Leaves three recent transactions unreviewed so the review banner has
 *   something to count.
 *
 * Idempotent: every generated row carries a deterministic `externalId`
 * (`demo-<month>-<day>-<kind>`), so re-running never duplicates.
 */

/** Deterministic pseudo-random in [min, max] from a string seed. */
function jitter(seed: string, min: number, max: number): number {
  let h = 2166136261;
  for (const ch of seed) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const n = (h >>> 0) / 2 ** 32;
  return Math.round(min + n * (max - min));
}

async function main() {
  const [settingsRow] = await db.select().from(settings).limit(1);
  if (!settingsRow) throw new Error("No settings row found — sign in first.");
  const userId = settingsRow.userId;

  const categories = await db
    .select()
    .from(category)
    .where(eq(category.userId, userId));
  const merchants = await db
    .select()
    .from(merchant)
    .where(eq(merchant.userId, userId));
  const catId = (name: string) => {
    const row = categories.find((c) => c.name === name);
    if (!row)
      throw new Error(`Category "${name}" not found — run db:seed first.`);
    return row.id;
  };
  const merchId = (name: string) => {
    const row = merchants.find((m) => m.name === name);
    if (!row)
      throw new Error(`Merchant "${name}" not found — run db:seed first.`);
    return row.id;
  };

  // Mirror the existing ledger's conventions.
  const C = {
    income: catId("Income"),
    rent: catId("Rent"),
    utilities: catId("Utilities"),
    internet: catId("Internet"),
    phone: catId("Phone Bill"),
    gym: catId("Gym Membership"),
    subscriptions: catId("Subscriptions"),
    groceries: catId("Groceries"),
    gas: catId("Gas"),
    treats: catId("Treats"),
    fastFood: catId("Fast Food"),
    restaurants: catId("Restaurants"),
    shopping: catId("Shopping"),
    donations: catId("Donations"),
    misc: catId("Misc"),
    homelab: catId("Homelab"),
    gifts: catId("Gifts"),
    entertainment: catId("Entertainment"),
  };
  const M = {
    employer: merchId("Employer"),
    landlord: merchId("Landlord"),
    electric: merchId("Electric Company"),
    comcast: merchId("Comcast"),
    verizon: merchId("Verizon"),
    gym: merchId("Local Gym"),
    netflix: merchId("Netflix"),
    spotify: merchId("Spotify"),
    walmart: merchId("Walmart"),
    wholeFoods: merchId("Whole Foods"),
    traderJoes: merchId("Trader Joe's"),
    costco: merchId("Costco"),
    target: merchId("Target"),
    amazon: merchId("Amazon"),
    bestBuy: merchId("Best Buy"),
    homeDepot: merchId("Home Depot"),
    shell: merchId("Shell"),
    chevron: merchId("Chevron"),
    starbucks: merchId("Starbucks"),
    chipotle: merchId("Chipotle"),
    mcdonalds: merchId("McDonald's"),
    restaurant: merchId("Restaurant"),
    uber: merchId("Uber"),
    redCross: merchId("Red Cross"),
  };

  type NewTx = typeof transaction.$inferInsert;

  const rows: NewTx[] = [];
  const add = (
    monthKey: string,
    day: number,
    kind: string,
    amount: number,
    details: string,
    categoryId: string,
    merchantId: string,
    reviewed = true,
  ) => {
    const days = getDaysInMonth(parseISO(`${monthKey}-01`));
    if (day > days) return;
    rows.push({
      userId,
      merchantId,
      categoryId,
      amount,
      date: `${monthKey}-${String(day).padStart(2, "0")}`,
      transactionDetails: details,
      reviewed,
      externalId: `demo-${monthKey}-${String(day).padStart(2, "0")}-${kind}`,
      excludedFromInsights: false,
    });
  };

  /** Everyday month, in the ledger's own style. `throughDay` caps the month. */
  function generateMonth(monthKey: string, throughDay: number, index: number) {
    const s = (k: string) => `${monthKey}:${k}`;
    const salary = jitter(s("salary"), 232000, 262000);
    const isWinter = ["10", "11", "12", "01", "02"].includes(monthKey.slice(5));

    // Income and the big fixed costs.
    add(monthKey, 1, "salary-a", salary, "Salary", C.income, M.employer);
    add(monthKey, 1, "rent", -150000, "Rent Payment", C.rent, M.landlord);
    add(monthKey, 15, "salary-b", salary, "Salary", C.income, M.employer);

    // Bills, early in the month like the real ledger.
    add(
      monthKey,
      3,
      "electric",
      -jitter(s("electric"), isWinter ? 9500 : 6200, isWinter ? 14200 : 9800),
      "Electricity Bill",
      C.utilities,
      M.electric,
    );
    add(
      monthKey,
      4,
      "internet",
      -7399,
      "Internet Service",
      C.internet,
      M.comcast,
    );
    add(monthKey, 5, "phone", -4599, "Wireless Bill", C.phone, M.verizon);
    add(
      monthKey,
      6,
      "netflix",
      -1599,
      "Streaming Subscription",
      C.subscriptions,
      M.netflix,
    );
    add(monthKey, 8, "gym", -3500, "Monthly Membership", C.gym, M.gym);
    add(monthKey, 10, "donation", -5000, "Donation", C.donations, M.redCross);

    // Groceries, roughly weekly.
    add(
      monthKey,
      2,
      "groceries-a",
      -jitter(s("ga"), 7600, 9800),
      "Weekly groceries",
      C.groceries,
      M.walmart,
    );
    add(
      monthKey,
      11,
      "groceries-b",
      -jitter(s("gb"), 9800, 13400),
      "Weekly groceries run",
      C.groceries,
      M.wholeFoods,
    );
    add(
      monthKey,
      19,
      "groceries-c",
      -jitter(s("gc"), 7900, 11200),
      "Weekly groceries",
      C.groceries,
      M.traderJoes,
    );
    add(
      monthKey,
      26,
      "groceries-d",
      -jitter(s("gd"), 7200, 10400),
      "Bulk groceries run",
      C.groceries,
      M.costco,
    );

    // Getting around.
    add(
      monthKey,
      2,
      "gas-a",
      -jitter(s("gas-a"), 3400, 5600),
      "Gas fill-up",
      C.gas,
      M.shell,
    );
    add(
      monthKey,
      23,
      "gas-b",
      -jitter(s("gas-b"), 3400, 5600),
      "Gas fill-up",
      C.gas,
      M.chevron,
    );

    // Everyday small spends.
    add(
      monthKey,
      3,
      "treats-a",
      -jitter(s("ta"), 850, 1650),
      "Morning coffee",
      C.treats,
      M.starbucks,
    );
    add(
      monthKey,
      17,
      "treats-b",
      -jitter(s("tb"), 600, 1300),
      "Coffee run",
      C.treats,
      M.starbucks,
    );
    add(
      monthKey,
      4,
      "fastfood-a",
      -jitter(s("fa"), 2200, 3400),
      "Lunch burrito bowl",
      C.fastFood,
      M.chipotle,
    );
    add(
      monthKey,
      16,
      "fastfood-b",
      -jitter(s("fb"), 1400, 2100),
      "Drive-thru meal",
      C.fastFood,
      M.mcdonalds,
    );
    add(
      monthKey,
      14,
      "restaurant-a",
      -jitter(s("ra"), 5400, 8600),
      "Dinner out",
      C.restaurants,
      M.restaurant,
    );

    // Discretionary, with the occasional big month.
    add(
      monthKey,
      5,
      "shopping-a",
      -jitter(s("sa"), 3800, 8600),
      "Household supplies",
      C.shopping,
      M.target,
    );
    const bigSpendMonth = index % 4 === 1;
    if (bigSpendMonth) {
      add(
        monthKey,
        21,
        "shopping-b",
        -jitter(s("sb"), 11800, 23400),
        "Online order",
        C.shopping,
        M.amazon,
      );
    } else {
      add(
        monthKey,
        21,
        "shopping-b",
        -jitter(s("sb"), 3200, 7400),
        "Online order",
        C.shopping,
        M.amazon,
      );
    }

    // Occasional rows keep months from looking cloned.
    if (index % 3 === 0) {
      add(
        monthKey,
        9,
        "uber",
        -jitter(s("uber"), 1100, 2900),
        "Ride across town",
        C.misc,
        M.uber,
      );
    }
    if (index % 3 === 1) {
      add(
        monthKey,
        25,
        "restaurant-b",
        -jitter(s("rb"), 4200, 7600),
        "Dinner with friends",
        C.restaurants,
        M.chipotle,
      );
    }
    if (index % 3 === 2) {
      add(
        monthKey,
        27,
        "treats-c",
        -jitter(s("tc"), 700, 1400),
        "Afternoon pick-me-up",
        C.treats,
        M.starbucks,
      );
    }
    if (index % 4 === 2) {
      add(
        monthKey,
        29,
        "homelab",
        -jitter(s("hl"), 8500, 22400),
        "Homelab upgrade",
        C.homelab,
        M.homeDepot,
      );
    }
    if (index % 5 === 3) {
      add(
        monthKey,
        22,
        "entertainment",
        -jitter(s("ent"), 2400, 5600),
        "Movie night gear",
        C.entertainment,
        M.bestBuy,
      );
    }
    if (monthKey.endsWith("-11") || monthKey.endsWith("-12")) {
      add(
        monthKey,
        12,
        "gifts-a",
        -jitter(s("gf1"), 6800, 12400),
        "Holiday gifts",
        C.gifts,
        M.amazon,
      );
      add(
        monthKey,
        16,
        "gifts-b",
        -jitter(s("gf2"), 5200, 9800),
        "Holiday gifts",
        C.gifts,
        M.target,
      );
    }

    // December is capped at today so the canvas reads month-to-date.
    if (throughDay < 31) {
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i];
        if (
          row.date?.startsWith(monthKey) &&
          Number(row.date.slice(8, 10)) > throughDay
        ) {
          rows.splice(i, 1);
        }
      }
    }
  }

  // Every month that is currently empty, oldest first: late 2025 plus
  // January through August 2026 fill the 12-month trend, and December gets
  // a partial month up to today. Sep-Nov 2026 already have real rows.
  const today = new Date();
  const todayKey = format(today, "yyyy-MM-dd");
  const monthKeys: string[] = [];
  for (const ym of [
    "2025-10",
    "2025-11",
    "2025-12",
    "2026-01",
    "2026-02",
    "2026-03",
    "2026-04",
    "2026-05",
    "2026-06",
    "2026-07",
    "2026-08",
  ]) {
    monthKeys.push(ym);
  }
  monthKeys.forEach((monthKey, i) => generateMonth(monthKey, 31, i));

  // December 2026: the current month, up to today.
  const decemberKey = format(today, "yyyy-MM");
  generateMonth(decemberKey, today.getDate(), monthKeys.length);
  // The Netflix rule below is anchored to today; book it so the upcoming
  // panel shows a "recorded" occurrence.
  add(
    decemberKey,
    today.getDate(),
    "netflix-today",
    -1599,
    "Streaming Subscription",
    C.subscriptions,
    M.netflix,
  );

  // A few unreviewed rows so the review banner has something to count.
  const yesterday = format(new Date(today.getTime() - 86400000), "yyyy-MM-dd");
  const twoDaysAgo = format(
    new Date(today.getTime() - 2 * 86400000),
    "yyyy-MM-dd",
  );
  rows.push(
    {
      userId,
      merchantId: M.starbucks,
      categoryId: C.treats,
      amount: -1140,
      date: yesterday,
      transactionDetails: "Morning coffee",
      reviewed: false,
      externalId: `demo-unreviewed-${yesterday}-coffee`,
    },
    {
      userId,
      merchantId: M.amazon,
      categoryId: C.shopping,
      amount: -6899,
      date: yesterday,
      transactionDetails: "Online order",
      reviewed: false,
      externalId: `demo-unreviewed-${yesterday}-order`,
    },
    {
      userId,
      merchantId: M.chipotle,
      categoryId: C.fastFood,
      amount: -2899,
      date: twoDaysAgo,
      transactionDetails: "Lunch burrito bowl",
      reviewed: false,
      externalId: `demo-unreviewed-${twoDaysAgo}-lunch`,
    },
  );

  // Insert transactions; deterministic external IDs make re-rows no-ops.
  let inserted = 0;
  const chunk = 100;
  for (let i = 0; i < rows.length; i += chunk) {
    const result = await db
      .insert(transaction)
      .values(rows.slice(i, i + chunk))
      .onConflictDoNothing({
        target: [transaction.externalId, transaction.userId],
      })
      .returning({ id: transaction.id });
    inserted += result.length;
  }

  // Recurring rules, so the Upcoming panel has a story: projected salary
  // and rent, a recorded Netflix occurrence, an overdue Spotify bill, and
  // an estimated electric bill. Only added when no rule of that name exists.
  const rules: (typeof recurringRule.$inferInsert)[] = [
    {
      userId,
      name: "Paycheck (1st)",
      amount: 245830,
      merchantId: M.employer,
      categoryId: C.income,
      unit: "monthly",
      interval: 1,
      anchorDate: `${decemberKey}-01`,
      dayOfMonth: 1,
    },
    {
      userId,
      name: "Paycheck (15th)",
      amount: 245830,
      merchantId: M.employer,
      categoryId: C.income,
      unit: "monthly",
      interval: 1,
      anchorDate: `${decemberKey}-15`,
      dayOfMonth: 15,
    },
    {
      userId,
      name: "Rent",
      amount: -150000,
      merchantId: M.landlord,
      categoryId: C.rent,
      unit: "monthly",
      interval: 1,
      anchorDate: `${decemberKey}-01`,
      dayOfMonth: 1,
    },
    {
      userId,
      name: "Netflix",
      amount: -1599,
      merchantId: M.netflix,
      categoryId: C.subscriptions,
      unit: "monthly",
      interval: 1,
      anchorDate: todayKey,
      dayOfMonth: today.getDate(),
    },
    {
      // No Spotify transaction this month: shows the overdue state.
      userId,
      name: "Spotify",
      amount: -1199,
      merchantId: M.spotify,
      categoryId: C.subscriptions,
      unit: "monthly",
      interval: 1,
      anchorDate: `${decemberKey}-16`,
      dayOfMonth: 16,
    },
    {
      userId,
      name: "Electric bill",
      amount: -9800,
      merchantId: M.electric,
      categoryId: C.utilities,
      unit: "monthly",
      interval: 1,
      anchorDate: `${decemberKey}-03`,
      dayOfMonth: 3,
      isAmountEstimated: true,
    },
    {
      userId,
      name: "Gym membership",
      amount: -3500,
      merchantId: M.gym,
      categoryId: C.gym,
      unit: "monthly",
      interval: 1,
      anchorDate: `${decemberKey}-08`,
      dayOfMonth: 8,
    },
    {
      userId,
      name: "Internet",
      amount: -7399,
      merchantId: M.comcast,
      categoryId: C.internet,
      unit: "monthly",
      interval: 1,
      anchorDate: `${decemberKey}-04`,
      dayOfMonth: 4,
    },
  ];

  let rulesAdded = 0;
  for (const rule of rules) {
    const existing = await db
      .select({ id: recurringRule.id })
      .from(recurringRule)
      .where(
        and(
          eq(recurringRule.userId, userId),
          eq(recurringRule.name, rule.name),
        ),
      )
      .limit(1);
    if (existing.length === 0) {
      await db.insert(recurringRule).values(rule);
      rulesAdded += 1;
    }
  }

  console.log(
    `Demo seed complete: ${inserted} new transactions (of ${rows.length} generated), ${rulesAdded} new recurring rules.`,
  );
  console.log(
    `Today is ${todayKey}; December was generated through day ${today.getDate()}.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
