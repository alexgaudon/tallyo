import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type SortDirection = "ascending" | "descending" | "none";

interface ManagementTableFrameProps extends ComponentProps<"section"> {
  /** Toolbar rendered above the table, separated by a rule. */
  toolbar?: ReactNode;
  /** Footer rendered below the table, separated by a rule (pagination, totals). */
  footer?: ReactNode;
}

/**
 * Shared surface for management lists. The frame is the card around a table
 * and its optional toolbar/footer; it deliberately uses `overflow-clip` rather
 * than `overflow-hidden` so sticky table headers still stick to the page scroll
 * container instead of an inner overflow ancestor.
 */
export function ManagementTableFrame({
  className,
  toolbar,
  footer,
  children,
  ...props
}: ManagementTableFrameProps) {
  return (
    <section
      data-slot="management-table-frame"
      className={cn(
        "glass-surface text-card-foreground flex min-w-0 flex-col overflow-clip rounded-xl",
        className,
      )}
      {...props}
    >
      {toolbar ? (
        <div
          data-slot="management-table-toolbar"
          className="border-b border-border px-3 py-3 sm:px-4"
        >
          {toolbar}
        </div>
      ) : null}
      <div data-slot="management-table-body" className="min-w-0">
        {children}
      </div>
      {footer ? (
        <div
          data-slot="management-table-footer"
          className="border-t border-border px-3 py-2 sm:px-4"
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}

interface ManagementTableProps extends ComponentProps<"table"> {
  /**
   * When set, the table scrolls inside this wrapper and sticky headers stick to
   * that wrapper. Without it headers stick to the page's scroll container.
   */
  maxHeight?: string | number;
}

/**
 * Semantic table when its own container is wide enough (`60rem+`) and a block
 * flow in narrower containers so consumers can lay each cell out as a compact
 * record without sideways scroll. The scroll wrapper is the query container so
 * layout follows the table's actual width rather than the viewport.
 */
export function ManagementTable({
  className,
  maxHeight,
  children,
  ...props
}: ManagementTableProps) {
  const scrolls = maxHeight !== undefined;
  return (
    <div
      data-slot="management-table-scroll"
      className={cn(
        "@container min-w-0",
        scrolls && "overflow-auto overscroll-contain",
      )}
      style={scrolls ? { maxHeight } : undefined}
    >
      <table
        data-slot="management-table"
        className={cn(
          "block w-full border-separate border-spacing-0 text-sm @min-[60rem]:table @min-[60rem]:table-fixed",
          className,
        )}
        {...props}
      >
        {children}
      </table>
    </div>
  );
}

export function ManagementTableHead({
  className,
  ...props
}: ComponentProps<"thead">) {
  return (
    <thead
      data-slot="management-table-head"
      className={cn(
        "hidden bg-muted text-muted-foreground @min-[60rem]:table-header-group",
        className,
      )}
      {...props}
    />
  );
}

interface ManagementTableHeaderCellProps
  extends Omit<ComponentProps<"th">, "align"> {
  align?: "left" | "center" | "right";
  /** Current sort state for this column; omit when the column is not sortable. */
  sortDirection?: SortDirection;
  onSort?: () => void;
  sortLabel?: string;
}

export function ManagementTableHeaderCell({
  align = "left",
  sortDirection,
  onSort,
  sortLabel,
  className,
  children,
  ...props
}: ManagementTableHeaderCellProps) {
  const sortable = Boolean(onSort);
  const direction = sortDirection ?? "none";
  const SortIcon =
    direction === "ascending"
      ? ArrowUp
      : direction === "descending"
        ? ArrowDown
        : ChevronsUpDown;

  return (
    <th
      scope="col"
      data-slot="management-table-header-cell"
      aria-sort={sortable ? direction : undefined}
      className={cn(
        "sticky top-0 z-20 h-10 border-b border-border bg-muted px-3 text-xs font-medium",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
      {...props}
    >
      {sortable ? (
        <button
          type="button"
          onClick={onSort}
          aria-label={sortLabel}
          className={cn(
            "inline-flex min-h-8 items-center gap-1 rounded-md px-1 -mx-1 text-inherit transition-soft hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            align === "right" && "justify-end",
          )}
        >
          <span>{children}</span>
          <SortIcon
            className={cn(
              "size-3.5 shrink-0",
              direction === "none" ? "opacity-45" : "text-foreground",
            )}
            aria-hidden="true"
          />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function ManagementTableBody({
  className,
  ...props
}: ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="management-table-body"
      className={cn(
        "block @min-[60rem]:table-row-group [&>tr:last-child>td]:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

interface ManagementTableRowProps extends ComponentProps<"tr"> {
  selected?: boolean;
  /** Mark the first column with the accent review rail. */
  accent?: boolean;
}

export function ManagementTableRow({
  selected = false,
  accent = false,
  className,
  ...props
}: ManagementTableRowProps) {
  return (
    <tr
      data-slot="management-table-row"
      data-selected={selected ? "true" : undefined}
      className={cn(
        "block border-b border-border/70 transition-soft last:border-b-0 hover:bg-muted/35 focus-within:bg-muted/30 data-[selected=true]:bg-accent/10 @min-[60rem]:table-row @min-[60rem]:border-b-0",
        accent &&
          "border-l-2 border-l-accent @min-[60rem]:border-l-0 @min-[60rem]:[&>td:first-child]:border-l-2 @min-[60rem]:[&>td:first-child]:border-l-accent",
        className,
      )}
      {...props}
    />
  );
}

interface ManagementTableCellProps
  extends Omit<ComponentProps<"td">, "align"> {
  /** Mobile record label; hidden on the desktop table where the header labels it. */
  label?: ReactNode;
  align?: "left" | "center" | "right";
}

export function ManagementTableCell({
  label,
  align = "left",
  className,
  children,
  ...props
}: ManagementTableCellProps) {
  return (
    <td
      data-slot="management-table-cell"
      className={cn(
        "block min-w-0 align-middle @min-[60rem]:table-cell @min-[60rem]:border-b @min-[60rem]:border-border/70 @min-[60rem]:px-3 @min-[60rem]:py-2",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
      {...props}
    >
      {label ? (
        <span className="mb-0.5 block text-[11px] font-medium text-muted-foreground @min-[60rem]:hidden">
          {label}
        </span>
      ) : null}
      {children}
    </td>
  );
}

interface ManagementTableStateProps {
  state: "loading" | "empty";
  title?: string;
  description?: string;
  loadingLabel?: string;
  loadingRows?: number;
  className?: string;
}

/**
 * Shared loading/empty presentation for management frames. Loading keeps the
 * table footprint so a transition does not jump the surrounding controls.
 */
export function ManagementTableState({
  state,
  title,
  description,
  loadingLabel = "Loading records",
  loadingRows = 5,
  className,
}: ManagementTableStateProps) {
  if (state === "loading") {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={loadingLabel}
        data-slot="management-table-loading"
        className={cn("@container divide-y divide-border/70", className)}
      >
        <span className="sr-only">{loadingLabel}</span>
        {Array.from({ length: loadingRows }, (_, index) => (
          <div
            key={index}
            className="grid grid-cols-2 items-start gap-x-3 gap-y-2 px-3 py-2.5 @min-[60rem]:flex @min-[60rem]:min-h-12 @min-[60rem]:items-center @min-[60rem]:gap-3 @min-[60rem]:px-3 @min-[60rem]:py-2"
          >
            <Skeleton className="col-start-1 row-start-1 h-3 w-20 @min-[60rem]:w-16 @min-[60rem]:shrink-0" />
            <div className="col-span-2 col-start-1 row-start-2 flex flex-col gap-1.5 @min-[60rem]:col-span-1 @min-[60rem]:col-start-auto @min-[60rem]:row-auto @min-[60rem]:min-w-0 @min-[60rem]:flex-1">
              <Skeleton className="h-4 w-2/5 @min-[60rem]:h-3.5 @min-[60rem]:w-32" />
              <Skeleton className="h-3 w-1/4 @min-[60rem]:w-24" />
            </div>
            <Skeleton className="col-start-1 row-start-4 h-3 w-20 @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:w-24 @min-[60rem]:shrink-0" />
            <Skeleton className="col-start-2 row-start-4 h-3 w-12 justify-self-end @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:w-16 @min-[60rem]:shrink-0" />
            <Skeleton className="col-start-2 row-start-1 h-4 w-16 justify-self-end @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:h-3.5 @min-[60rem]:w-20 @min-[60rem]:shrink-0" />
            <Skeleton className="col-start-1 row-start-3 h-6 w-24 rounded-full @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:h-7 @min-[60rem]:w-20 @min-[60rem]:shrink-0" />
            <Skeleton className="hidden @min-[60rem]:block @min-[60rem]:size-8 @min-[60rem]:shrink-0 @min-[60rem]:rounded-full" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <EmptyState
      compact
      bordered={false}
      title={title ?? "No records yet"}
      description={description}
      className={className}
    />
  );
}
