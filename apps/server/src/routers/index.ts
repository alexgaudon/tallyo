import type { InferRouterOutputs } from "@orpc/server";
import { healthCheck } from "../db";
import { protectedProcedure, publicProcedure } from "../lib/orpc";
import { authRouter } from "./auth";
import { categoriesRouter } from "./categories";
import { dashboardRouter } from "./dashboard";
import { merchantsRouter } from "./merchants";
import { metaRouter } from "./meta";
import { recurringRouter } from "./recurring";
import { settingsRouter } from "./settings";
import { transactionsRouter } from "./transactions";

export type WebhookResult = InferRouterOutputs<
  typeof metaRouter
>["triggerWebhookRefresh"]["results"][number];

export type Category = InferRouterOutputs<
  typeof categoriesRouter
>["getUserCategories"]["categories"][number];

export type MerchantWithKeywordsAndCategory = InferRouterOutputs<
  typeof merchantsRouter
>["getUserMerchants"][number];

export type Transaction = InferRouterOutputs<
  typeof transactionsRouter
>["getView"]["transactions"][number];

export type DashboardStats = InferRouterOutputs<
  typeof dashboardRouter
>["getStatsCounts"];

export type DashboardCategoryData = InferRouterOutputs<
  typeof dashboardRouter
>["getCategoryData"];

export type DashboardMerchantStats = InferRouterOutputs<
  typeof dashboardRouter
>["getMerchantStats"];

export type DashboardTransactionStats = InferRouterOutputs<
  typeof dashboardRouter
>["getTransactionStats"];

export type DashboardSankeyData = InferRouterOutputs<
  typeof dashboardRouter
>["getSankeyData"];

export type DashboardPeriodComparison = InferRouterOutputs<
  typeof dashboardRouter
>["getPeriodComparison"];

export type DashboardMonthlyTrend = InferRouterOutputs<
  typeof dashboardRouter
>["getMonthlyTrend"];

export type DashboardSpendCalendar = InferRouterOutputs<
  typeof dashboardRouter
>["getSpendCalendar"];

export type RecurringRules = InferRouterOutputs<
  typeof recurringRouter
>["list"]["rules"];

export type UpcomingRecurringItem = InferRouterOutputs<
  typeof recurringRouter
>["upcoming"]["items"][number];

export const appRouter = {
  healthCheck: publicProcedure.handler(async () => {
    try {
      await healthCheck();
      return "OK";
    } catch (_error) {
      throw new Error("DB Not OK");
    }
  }),
  privateData: protectedProcedure.handler(({ context }) => {
    return {
      message: "This is private",
      user: context.session?.user,
    };
  }),
  auth: authRouter,
  categories: categoriesRouter,
  merchants: merchantsRouter,
  transactions: transactionsRouter,
  recurring: recurringRouter,
  settings: settingsRouter,
  meta: metaRouter,
  dashboard: dashboardRouter,
};

export type AppRouter = typeof appRouter;
