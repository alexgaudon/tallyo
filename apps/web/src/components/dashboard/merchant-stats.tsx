import { useNavigate } from "@tanstack/react-router";
import { StoreIcon } from "lucide-react";
import type {
  DashboardMerchantStats,
  DashboardPeriodComparison,
} from "../../../../server/src/routers";
import { useSession } from "@/lib/auth-client";
import { formatValueWithPrivacy } from "@/lib/utils";
import { CardListEmpty } from "../ui/card-list";
import { CurrencyAmount } from "../ui/currency-amount";

export function MerchantStats({
  data,
  previous,
  from,
  to,
  onMerchantSelect,
}: {
  data: DashboardMerchantStats | undefined;
  previous?: DashboardPeriodComparison["merchants"];
  from?: string;
  to?: string;
  /** When provided, drill-down opens a lens instead of navigating away. */
  onMerchantSelect?: (merchantId: string, title: string) => void;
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
    navigate({
      to: "/transactions",
      search: { merchants: [merchantId], from, to },
    });
  };

  return (
    <div className="divide-y divide-border/65">
      {data.map((merchant) => {
        const current = Math.abs(Number(merchant.totalAmount));
        const prevTotal = previousTotals.get(merchant.merchantId);
        const changePct =
          prevTotal === undefined || prevTotal === 0
            ? null
            : Math.round(((current - prevTotal) / prevTotal) * 100);
        return (
          <button
            type="button"
            key={merchant.merchantId}
            className="block min-h-11 w-full cursor-pointer rounded px-1.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() =>
              handleMerchantClick(merchant.merchantId, merchant.merchantName)
            }
            aria-label={`View transactions for ${merchant.merchantName}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <div className="shrink-0 p-1.5 rounded-md bg-muted">
                  <StoreIcon className="w-3.5 h-3.5 text-muted-foreground" />
                </div>
                <div>
                  <p className="wrap-anywhere font-medium text-sm text-foreground">
                    {merchant.merchantName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {merchant.count} transaction
                    {merchant.count !== 1 ? "s" : ""}
                    {changePct !== null && !isPrivacyMode && (
                      <span
                        className={`ml-1.5 ${
                          changePct > 0
                            ? "text-expense"
                            : changePct < 0
                              ? "text-income"
                              : "text-muted-foreground"
                        }`}
                      >
                        {changePct > 0 ? "▲" : changePct < 0 ? "▼" : "—"}{" "}
                        {formatValueWithPrivacy(
                          `${Math.abs(changePct)}%`,
                          isPrivacyMode,
                        )}{" "}
                        vs last period
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <CurrencyAmount
                  amount={Number(merchant.totalAmount)}
                  className="text-sm font-medium text-foreground"
                />
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
