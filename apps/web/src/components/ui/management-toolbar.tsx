import { SearchIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface ManagementToolbarProps {
  /** Search input, usually a `ManagementToolbarSearch`. */
  search?: ReactNode;
  /** Filter chips or compact filter triggers. */
  filters?: ReactNode;
  /** Sort selector. */
  sort?: ReactNode;
  /** Result count or scope label. */
  count?: ReactNode;
  /** Primary actions on the trailing edge. */
  actions?: ReactNode;
  /** Bulk actions shown only while `selectedCount` is greater than zero. */
  bulk?: ReactNode;
  selectedCount?: number;
  bulkLabel?: ReactNode;
  className?: string;
}

/**
 * Responsive management toolbar with compact search/filter/sort/count slots
 * and a contextual bulk row. It wraps rather than overflowing at narrow widths.
 */
export function ManagementToolbar({
  search,
  filters,
  sort,
  count,
  actions,
  bulk,
  selectedCount = 0,
  bulkLabel,
  className,
}: ManagementToolbarProps) {
  const showBulk = Boolean(bulk) && selectedCount > 0;

  return (
    <div
      data-slot="management-toolbar"
      className={cn("flex min-w-0 flex-col gap-2", className)}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {search ? (
          <div className="min-w-48 flex-1 basis-56 sm:max-w-sm">{search}</div>
        ) : null}
        {filters ? (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {filters}
          </div>
        ) : null}
        {sort ? (
          <div className="flex shrink-0 items-center gap-2">{sort}</div>
        ) : null}
        {count || actions ? (
          <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
            {count ? (
              <span
                data-slot="management-toolbar-count"
                className="text-xs tabular-nums text-muted-foreground"
              >
                {count}
              </span>
            ) : null}
            {actions}
          </div>
        ) : null}
      </div>
      {showBulk ? (
        <div
          role="group"
          aria-label="Bulk actions"
          data-slot="management-toolbar-bulk"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm"
        >
          <span className="font-medium text-foreground">
            {bulkLabel ?? `${selectedCount} selected`}
          </span>
          <div className="flex flex-wrap items-center gap-2">{bulk}</div>
        </div>
      ) : null}
    </div>
  );
}

interface ManagementToolbarSearchProps
  extends Omit<ComponentProps<"input">, "className"> {
  className?: string;
  containerClassName?: string;
}

/** Compact search field with the shared leading icon and touch-safe height. */
export function ManagementToolbarSearch({
  className,
  containerClassName,
  ...props
}: ManagementToolbarSearchProps) {
  return (
    <div className={cn("relative min-w-0", containerClassName)}>
      <SearchIcon
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        {...props}
        className={cn("h-10 pl-9 lg:h-9", className)}
      />
    </div>
  );
}
