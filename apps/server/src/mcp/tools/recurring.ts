import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { TallyoClient } from "../client";
import { runTool } from "../result";

/**
 * MCP surface for recurring-transaction rules.
 *
 * Rules are forecast-only: they never create transactions. The tools here
 * manage the rules themselves and read the projected upcoming occurrences,
 * sharing the exact oRPC procedures the web UI uses (in-process, one
 * implementation of validation and ownership checks).
 */

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** Cadence + identification fields shared by create and update. */
const cadenceFields = {
  unit: z
    .enum(["weekly", "monthly", "yearly"])
    .describe(
      "Recurrence unit. Interval multiplies it (interval 2 = every 2 weeks/months/years).",
    ),
  interval: z
    .number()
    .int()
    .min(1)
    .max(52)
    .describe(
      "Step size in units. 1 = every week/month/year, 2 = every other, 3 = quarterly for monthly.",
    ),
  anchorDate: isoDate.describe(
    "YYYY-MM-DD of any known occurrence (usually the most recent real one). Future dates derive from it; for monthly rules the day-of-month comes from this date (31 clamps to each month's length).",
  ),
};

export function registerRecurringTools(
  server: McpServer,
  client: TallyoClient,
) {
  server.registerTool(
    "list_recurring_rules",
    {
      title: "List recurring rules",
      description: `List the user's recurring-transaction rules with merchant and
category names, each rule's next occurrence date, and active state sorted
first. Paused rules are included with isActive false; ended rules (endDate in
the past) have nextOccurrenceDate null.

Amounts are integer cents: negative is an expense, positive is income.
Rules never create transactions; they only drive forecasts.`,
      inputSchema: {},
      annotations: readOnly,
    },
    () => runTool("list_recurring_rules", () => client.recurring.list()),
  );

  server.registerTool(
    "get_upcoming_recurring",
    {
      title: "Get upcoming recurring occurrences",
      description: `Projected occurrences from the user's recurring rules: the
dashboard's "what's coming up" list. Covers a 5-day grace window in the past
through "days" ahead (default 14, max 90).

Each item carries a status:
- "projected" — a plain forecast item.
- "recorded" — a real transaction already covers this occurrence (paid early).
  It must match the rule's linked merchant and/or category, compatible amount
  (exact for fixed rules, within 50% for estimated rules), and date within the
  ±5-day tolerance. matchedTransactionId is set only when exactly one
  user-owned transaction matches.
- "overdue" — the due date passed and no matching transaction was found
  ("expected, not seen yet"). Rules with a merchant or category link can be
  overdue.

Period totals cover the full requested window before the 100-item response cap
and exclude recorded and overdue items. Amounts are integer cents. This is a
forecast: nothing here exists in the ledger.`,
      inputSchema: {
        days: z
          .number()
          .int()
          .min(1)
          .max(90)
          .default(14)
          .describe("How many days ahead to include (1-90)."),
      },
      annotations: readOnly,
    },
    ({ days }) =>
      runTool("get_upcoming_recurring", () =>
        client.recurring.upcoming({ days }),
      ),
  );

  server.registerTool(
    "create_recurring_rule",
    {
      title: "Create a recurring rule",
      description: `Create a recurring-transaction rule for forecasting, e.g.
"rent, -140000, monthly". The rule never creates transactions; it powers the
upcoming-occurrences list and the month-end spend projection.

"amount" is integer cents (negative expense, positive income).
"anchorDate" is any known occurrence date — pick the most recent real one.
Merchant and category are optional ids (see list_merchants / list_categories)
but a merchant link enables the "expected, not seen yet" check.`,
      inputSchema: {
        name: z
          .string()
          .min(1)
          .max(100)
          .describe('Human-readable rule name, e.g. "Rent".'),
        amount: z
          .number()
          .int()
          .refine((value) => value !== 0, "Amount cannot be zero")
          .describe("Integer cents. Negative = expense, positive = income."),
        ...cadenceFields,
        merchantId: z
          .string()
          .nullable()
          .optional()
          .describe("Merchant id, or null."),
        categoryId: z
          .string()
          .nullable()
          .optional()
          .describe("Category id, or null."),
        isAmountEstimated: z
          .boolean()
          .default(false)
          .describe(
            "True when the amount varies (utilities); forecasts show it as an estimate.",
          ),
        isActive: z
          .boolean()
          .default(true)
          .describe("False creates the rule paused (hidden from forecasts)."),
        endDate: isoDate
          .nullable()
          .optional()
          .describe("Inclusive last occurrence date, or null to run forever."),
      },
      annotations: { ...readOnly, readOnlyHint: false, idempotentHint: false },
    },
    (input) =>
      runTool("create_recurring_rule", () =>
        client.recurring.create({
          name: input.name,
          amount: input.amount,
          unit: input.unit,
          interval: input.interval,
          anchorDate: input.anchorDate,
          merchantId: input.merchantId ?? null,
          categoryId: input.categoryId ?? null,
          isAmountEstimated: input.isAmountEstimated,
          isActive: input.isActive,
          endDate: input.endDate ?? null,
        }),
      ),
  );

  server.registerTool(
    "update_recurring_rule",
    {
      title: "Update a recurring rule",
      description: `Update a recurring rule. Only the fields you pass change;
find ids with list_recurring_rules.

Cadence is changed as a whole: pass "unit", "interval" and "anchorDate"
together when changing how often something repeats, since they derive the
schedule. "amount" stays integer cents (negative expense, positive income).
"isActive": false pauses the rule without deleting it.`,
      inputSchema: {
        id: z.string().describe("Rule id from list_recurring_rules."),
        name: z.string().min(1).max(100).optional(),
        amount: z
          .number()
          .int()
          .refine((value) => value !== 0, "Amount cannot be zero")
          .optional()
          .describe("Integer cents. Negative = expense, positive = income."),
        unit: cadenceFields.unit.optional(),
        interval: cadenceFields.interval.optional(),
        anchorDate: cadenceFields.anchorDate.optional(),
        merchantId: z
          .string()
          .nullable()
          .optional()
          .describe("Merchant id, or null to clear."),
        categoryId: z
          .string()
          .nullable()
          .optional()
          .describe("Category id, or null to clear."),
        isAmountEstimated: z.boolean().optional(),
        isActive: z.boolean().optional().describe("False pauses the rule."),
        endDate: isoDate
          .nullable()
          .optional()
          .describe("Inclusive last occurrence date, or null to run forever."),
      },
      annotations: { ...readOnly, readOnlyHint: false },
    },
    ({ id, unit, interval, anchorDate, ...rest }) =>
      runTool("update_recurring_rule", () =>
        client.recurring.update({
          id,
          ...rest,
          ...(unit !== undefined && { unit }),
          ...(interval !== undefined && { interval }),
          ...(anchorDate !== undefined && { anchorDate }),
        }),
      ),
  );

  server.registerTool(
    "delete_recurring_rule",
    {
      title: "Delete a recurring rule",
      description: `Permanently delete a recurring rule. This only removes the
forecast template; no transactions are ever affected. Prefer update with
isActive false to pause instead.`,
      inputSchema: {
        id: z.string().describe("Rule id from list_recurring_rules."),
      },
      annotations: { ...readOnly, readOnlyHint: false, destructiveHint: true },
    },
    ({ id }) =>
      runTool("delete_recurring_rule", () => client.recurring.delete({ id })),
  );
}
