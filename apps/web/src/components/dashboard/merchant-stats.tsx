import { useNavigate } from "@tanstack/react-router";
import { StoreIcon } from "lucide-react";
import type {
  DashboardMerchantStats,
  DashboardPeriodComparison,
} from "../../../../server/src/routers";
import { useSession } from "@/lib/auth-client";
import { formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import { CardListEmpty } from "../ui/card-list";
import { CurrencyAmount } from "../ui/currency-amount";

export function MerchantStats({
  data,
  previous,
  totalSpending,
  from,
  to,
  comparisonLabel = "vs previous period",
  onMerchantSelect,
  onViewAll,
}: {
  data: DashboardMerchantStats | undefined;
  previous?: DashboardPeriodComparison["merchants"];
  /** Total spending over the same filter, used as the share denominator. */
  totalSpending?: number;
  from?: string;
  to?: string;
  comparisonLabel?: string;
  /** When provided, drill-down opens a lens instead of navigating away. */
  onMerchantSelect?: (merchantId: string, title: string) => void;
  onViewAll?: () => void;
}) {
  const navigate = useNavigate();
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;

  const previousTotals = new Map(
    (previous ?? []).map((item) => [item.merchantId, item.totalAmount]),
  );

  if (!data || data.length === 0) {
    return (
      <CardListEmpty
        icon={<span className="text-4xl">🏪</span>}
        title="No Merchant Data Available"
        description="Merchant breakdown will appear here once you have transactions with merchants."
      />
    );
  }

  const handleMerchantClick = (merchantId: string, title: string) => {
    if (onMerchantSelect) {
      onMerchantSelect(merchantId, title);
      return;
    }
    void navigate({
      to: "/transactions",
      search: { merchants: [merchantId], from, to },
    });
  };

  const handleViewAll = () => {
    if (onViewAll) {
      onViewAll();
      return;
    }
    void navigate({
      to: "/transactions",
      search: {
        side: "expense",
        sort: "amount",
        from,
        to,
      },
    });
  };

  return (
    <div className="space-y-1">
      <div className="divide-y divide-border/65">
        {data.map((merchant) => {
          const current = Math.abs(Number(merchant.totalAmount));
          const share =
            totalSpending && totalSpending > 0
              ? (current / totalSpending) * 100
              : null;
          const shareWidth =
            share === null ? 0 : Math.min(100, Math.max(0, share));
          const prevTotal = previousTotals.get(merchant.merchantId);
          const changePct =
            prevTotal === undefined || prevTotal === 0
              ? null
              : Math.round(((current - prevTotal) / prevTotal) * 100);
          const comparisonTitle =
            prevTotal === undefined
              ? undefined
              : `${comparisonLabel} · previous ${formatValueWithPrivacy(formatCurrency(prevTotal), isPrivacyMode)}`;
          return (
            <button
              type="button"
              key={merchant.merchantId}
              className="block min-h-11 w-full cursor-pointer rounded px-1.5 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() =>
                handleMerchantClick(merchant.merchantId, merchant.merchantName)
              }
              aria-label={`View transactions for ${merchant.merchantName}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="shrink-0 rounded-md bg-muted p-1.5">
                    <StoreIcon className="size-3.5 text-muted-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="wrap-anywhere text-sm font-medium text-foreground">
                      {merchant.merchantName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {merchant.count} transaction
                      {merchant.count !== 1 ? "s" : ""}
                      {share !== null ? (
                        <>
                          {" · "}
                          {formatValueWithPrivacy(
                            `${share.toFixed(1)}%`,
                            isPrivacyMode,
                          )}{" "}
                          of spending
                        </>
                      ) : null}
                      {changePct !== null && !isPrivacyMode ? (
                        <span
                          className={`ml-1.5 ${
                            changePct > 0
                              ? "text-expense"
                              : changePct < 0
                                ? "text-income"
                                : "text-muted-foreground"
                          }`}
                          title={comparisonTitle}
                        >
                          {changePct > 0 ? "▲" : changePct < 0 ? "▼" : "—"}{" "}
                          {formatValueWithPrivacy(
                            `${Math.abs(changePct)}%`,
                            isPrivacyMode,
                          )}
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <CurrencyAmount
                    amount={current}
                    className="justify-end text-sm font-medium tabular-nums text-foreground"
                  />
                </div>
              </div>
              <div
                aria-hidden
                className="mt-1.5 ml-8 h-1 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${shareWidth}%`,
                    backgroundColor:
                      "color-mix(in srgb, var(--primary) 70%, var(--card))",
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>
      <div className="border-t border-border/65 pt-1">
        <button
          type="button"
          onClick={handleViewAll}
          className="inline-flex min-h-8 cursor-pointer items-center rounded px-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          View all merchant spending →
        </button>
      </div>
    </div>
  );
}
