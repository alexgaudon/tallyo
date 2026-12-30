import { X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface FilterChipProps extends Omit<ComponentProps<"div">, "onClick"> {
  label: ReactNode;
  /** Toggleable chips expose their pressed state; removable-only chips leave this unset. */
  selected?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
}

/**
 * Compact filter token. It can be a toggle (`onClick`), a removable applied
 * filter (`onRemove`), or both; the remove affordance is always a separate
 * button so pointer and keyboard users never hit the wrong action.
 */
export function FilterChip({
  label,
  selected = false,
  onClick,
  onRemove,
  removeLabel,
  className,
  ...props
}: FilterChipProps) {
  const labelContent = (
    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
      {label}
    </span>
  );

  return (
    <div
      data-slot="filter-chip"
      data-selected={selected ? "true" : undefined}
      className={cn(
        "inline-flex max-w-full items-center rounded-full border border-border bg-card text-xs text-foreground transition-soft focus-within:ring-2 focus-within:ring-ring/40",
        selected && "border-accent/40 bg-accent/10 text-accent",
        className,
      )}
      {...props}
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-pressed={selected}
          className="inline-flex min-h-9 min-w-0 items-center rounded-full px-2.5 text-left font-medium hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {labelContent}
        </button>
      ) : (
        <span className="inline-flex min-h-9 min-w-0 items-center px-2.5 font-medium">
          {labelContent}
        </span>
      )}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={
            removeLabel ??
            `Remove ${typeof label === "string" ? label : "filter"}`
          }
          className="-ml-1 inline-flex size-11 shrink-0 md:size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
