import { cn } from "@/lib/utils";

interface SelectionCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
  className?: string;
}

/**
 * Native checkbox with a touch-safe hit area. Stops row-level activation so
 * ticking a row never opens its detail drawer.
 */
export function SelectionCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  label,
  onChange,
  className,
}: SelectionCheckboxProps) {
  return (
    <label
      className={cn(
        "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-muted/60",
        disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
        className,
      )}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <input
        ref={(node) => {
          if (node) node.indeterminate = indeterminate;
        }}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 cursor-pointer rounded border-border accent-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed"
      />
    </label>
  );
}
