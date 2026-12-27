import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface PaginationInfo {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface PaginatorProps {
  pagination: PaginationInfo;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  className?: string;
  isLoading?: boolean;
}

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

export function Paginator({
  pagination,
  onPageChange,
  onPageSizeChange,
  className = "",
  isLoading = false,
}: PaginatorProps) {
  if (pagination.totalPages <= 1) return null;

  const pageLabel = isLoading
    ? "Updating…"
    : `Page ${pagination.page} of ${pagination.totalPages}`;

  return (
    <div
      aria-busy={isLoading || undefined}
      className={cn(
        "flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-2 py-4",
        className,
      )}
    >
      {/* Mobile: Stacked layout with larger touch targets */}
      <div className="flex items-center justify-between sm:hidden">
        <Button
          variant="outline"
          size="default"
          className="h-11 w-11"
          aria-label="Previous page"
          title="Previous page"
          onClick={() => onPageChange(Math.max(1, pagination.page - 1))}
          disabled={pagination.page === 1 || isLoading}
        >
          <ChevronLeft className="h-5 w-5" />
        </Button>

        <div className="flex flex-col items-center">
          <span className="text-sm font-medium tabular-nums">
            {pageLabel}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {pagination.total} items
          </span>
        </div>

        <Button
          variant="outline"
          size="default"
          className="h-11 w-11"
          aria-label="Next page"
          title="Next page"
          onClick={() =>
            onPageChange(Math.min(pagination.totalPages, pagination.page + 1))
          }
          disabled={pagination.page === pagination.totalPages || isLoading}
        >
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      {/* Mobile: Page size selector below */}
      <div className="flex items-center justify-center gap-2 sm:hidden">
        <span className="text-sm text-muted-foreground">Show</span>
        <Select
          value={pagination.pageSize.toString()}
          onValueChange={(value) =>
            onPageSizeChange(Number.parseInt(value, 10))
          }
          disabled={isLoading}
        >
          <SelectTrigger aria-label="Page size" className="h-9 w-[80px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZE_OPTIONS.map((size) => (
              <SelectItem key={size} value={size.toString()}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Desktop: Horizontal layout */}
      <div className="hidden sm:flex sm:items-center sm:gap-4">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label="Previous page"
            title="Previous page"
            onClick={() => onPageChange(Math.max(1, pagination.page - 1))}
            disabled={pagination.page === 1 || isLoading}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            {pageLabel}
          </span>
          <Button
            variant="outline"
            size="sm"
            aria-label="Next page"
            title="Next page"
            onClick={() =>
              onPageChange(Math.min(pagination.totalPages, pagination.page + 1))
            }
            disabled={pagination.page === pagination.totalPages || isLoading}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <Select
          value={pagination.pageSize.toString()}
          onValueChange={(value) =>
            onPageSizeChange(Number.parseInt(value, 10))
          }
          disabled={isLoading}
        >
          <SelectTrigger aria-label="Page size" className="h-8 w-[70px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZE_OPTIONS.map((size) => (
              <SelectItem key={size} value={size.toString()}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="hidden text-sm text-muted-foreground tabular-nums sm:block">
        {pagination.total} total items
      </div>
    </div>
  );
}
