import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import type { ReactNode } from "react";
import {
  ArrowUpRightIcon,
  GitMergeIcon,
  PencilIcon,
  RepeatIcon,
  Trash2Icon,
  ZapIcon,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RecordDrawer } from "@/components/ui/record-drawer";
import { cadenceLabel, type RecurringRule } from "@/lib/recurring";
import { getMerchantMatchTerms, type MerchantUsageLike } from "@/lib/taxonomy";
import { formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import type { MerchantWithKeywordsAndCategory } from "../../../../server/src/routers";

function formatActivityDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return format(date, "MMM d, yyyy");
}

function DetailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold tracking-[0.12em] uppercase text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

export interface MerchantDetailDrawerProps {
  merchant: MerchantWithKeywordsAndCategory | null;
  usage?: MerchantUsageLike;
  recurringRules: RecurringRule[];
  isPrivacyMode: boolean;
  isApplying: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (merchantId: string) => void;
  onEdit: (merchantId: string) => void;
  onMerge: (merchantId: string) => void;
  onDelete: (merchantId: string) => void;
}

/**
 * Merchant detail surface. Reuses the shared right-side drawer/mobile sheet
 * and keeps every existing merchant workflow reachable from the footer.
 */
export function MerchantDetailDrawer({
  merchant,
  usage,
  recurringRules,
  isPrivacyMode,
  isApplying,
  onOpenChange,
  onApply,
  onEdit,
  onMerge,
  onDelete,
}: MerchantDetailDrawerProps) {
  const associatedRules = merchant
    ? recurringRules.filter((rule) => rule.merchantId === merchant.id)
    : [];
  const terms = merchant ? getMerchantMatchTerms(merchant) : [];
  const lastActivity = formatActivityDate(usage?.lastTransactionDate);
  const transactionCount = usage?.transactionCount ?? 0;
  const transactionValue = formatValueWithPrivacy(
    formatCurrency(usage?.totalAmount ?? 0),
    isPrivacyMode,
  );

  return (
    <RecordDrawer
      open={merchant !== null}
      onOpenChange={onOpenChange}
      title={merchant?.name ?? "Merchant"}
      description="Merchant details, matching setup, and related records"
      size="md"
      contentKey={merchant?.id}
      footerClassName="sm:grid sm:grid-cols-2"
      footer={
        merchant ? (
          <>
            <Button
              className="w-full"
              onClick={() => onApply(merchant.id)}
              disabled={isApplying}
            >
              <ZapIcon className="mr-1.5 h-4 w-4" />
              Apply to unreviewed
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => onEdit(merchant.id)}
            >
              <PencilIcon className="mr-1.5 h-4 w-4" />
              Edit / aliases
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => onMerge(merchant.id)}
            >
              <GitMergeIcon className="mr-1.5 h-4 w-4" />
              Merge
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2Icon className="mr-1.5 h-4 w-4" />
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {merchant.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes the merchant and its aliases. Any transactions
                    using it will have no merchant. This action cannot be
                    undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onDelete(merchant.id)}>
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        ) : null
      }
    >
      {merchant ? (
        <div className="space-y-6">
          <DetailSection title="Overview">
            <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3">
              <div className="col-span-2 space-y-1">
                <dt className="text-xs text-muted-foreground">
                  Default category
                </dt>
                <dd className="text-sm font-medium text-foreground">
                  {merchant.recommendedCategory ? (
                    merchant.recommendedCategory.name
                  ) : (
                    <Badge
                      variant="warning"
                      className="text-[10px]"
                      aria-label="No default category"
                    >
                      Not set
                    </Badge>
                  )}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-xs text-muted-foreground">Usage</dt>
                <dd className="text-sm tabular-nums text-foreground">
                  {transactionCount}{" "}
                  {transactionCount === 1 ? "transaction" : "transactions"}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-xs text-muted-foreground">
                  Transaction value
                </dt>
                <dd className="font-mono text-sm tabular-nums text-foreground">
                  {transactionValue}
                </dd>
              </div>
              <div className="col-span-2 space-y-1">
                <dt className="text-xs text-muted-foreground">Last activity</dt>
                <dd className="text-sm text-foreground">
                  {lastActivity ?? "No activity"}
                </dd>
              </div>
            </dl>
            {!merchant.recommendedCategory ? (
              <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                No default category is set. Applying this merchant updates the
                merchant only; add a default category in Edit / aliases to also
                assign one.
              </p>
            ) : null}
          </DetailSection>

          <DetailSection title={`Aliases (${merchant.keywords?.length ?? 0})`}>
            {merchant.keywords && merchant.keywords.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5">
                {merchant.keywords.map((keyword) => (
                  <li key={keyword.id}>
                    <Badge variant="outline" className="text-[11px]">
                      {keyword.keyword}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No aliases stored yet. Add aliases in Edit / aliases so keyword
                matching can find more statement descriptions.
              </p>
            )}
          </DetailSection>

          <DetailSection title="Matching setup">
            <p className="text-sm text-muted-foreground">
              Applies only to unreviewed transactions. Statement details are
              checked against the merchant name and aliases below using any
              match.
            </p>
            {terms.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5">
                {terms.map((term, index) => (
                  <li key={`${term.source}-${term.term}-${index}`}>
                    <Badge variant="outline" className="gap-1.5 text-[11px]">
                      <span>{term.term}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {term.source === "name" ? "name" : "alias"} ·{" "}
                        {term.mode === "exact" ? "exact" : "contains"}
                      </span>
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No matching terms are available yet.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Terms under 4 characters require exact statement text; longer
              terms match case-insensitive text anywhere. No affected-record
              preview is shown because matching and precedence are evaluated by
              the server when you apply; the result reports the updated
              transaction count.
            </p>
          </DetailSection>

          <DetailSection title="Related ledger">
            <Link
              to="/transactions"
              search={{ merchants: [merchant.id] }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              View transactions for {merchant.name}
              <ArrowUpRightIcon className="h-4 w-4" />
            </Link>
            <p className="text-xs text-muted-foreground">
              Opens the ledger filtered to transactions assigned to this
              merchant.
            </p>
          </DetailSection>

          <DetailSection title={`Recurring rules (${associatedRules.length})`}>
            {associatedRules.length > 0 ? (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {associatedRules.map((rule) => (
                  <li
                    key={rule.id}
                    className="flex items-start justify-between gap-3 p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {rule.name}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                        <RepeatIcon className="h-3 w-3 shrink-0" />
                        {cadenceLabel(rule.unit, rule.interval)}
                      </p>
                    </div>
                    <Badge
                      variant={rule.isActive ? "success" : "outline"}
                      className="text-[10px]"
                    >
                      {rule.isActive ? "Active" : "Paused"}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No recurring rules are linked to this merchant.
              </p>
            )}
            <Link
              to="/recurring"
              search={{}}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Open recurring rules
              <ArrowUpRightIcon className="h-4 w-4" />
            </Link>
          </DetailSection>
        </div>
      ) : null}
    </RecordDrawer>
  );
}
