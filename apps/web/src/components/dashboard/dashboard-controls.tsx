import { Panel, type PanelProps } from "@/components/ui/panel";
import { cn } from "@/lib/utils";

export function DashboardPanel(props: PanelProps) {
  return <Panel {...props} variant="dashboard" />;
}

/**
 * Small pill-style toggle used by the dashboard panel headers. Mirrors the
 * visual language of the Expenses/Income switch on the spending breakdown.
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex w-fit flex-wrap items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-8 px-2.5 rounded-md cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-ring",
            value === option.value
              ? "bg-card text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span className="text-xs font-medium">{option.label}</span>
        </button>
      ))}
    </div>
  );
}
