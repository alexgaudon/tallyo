import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: ReactNode;
  actions?: ReactNode;
  /** Give wider action groups their own row on phones. */
  stackOnMobile?: boolean;
  /** Keep the header in reach on desktop without changing its height. */
  sticky?: boolean;
}

export function PageHeader({
  title,
  actions,
  stackOnMobile = false,
  sticky = false,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "border-b border-border bg-background",
        sticky && "lg:sticky lg:top-0 lg:z-30",
      )}
    >
      <div
        className={cn(
          "mx-auto flex min-h-[4.25rem] max-w-screen-2xl justify-between gap-3 px-4 py-3 lg:px-8",
          stackOnMobile && actions
            ? "flex-col sm:flex-row sm:items-center"
            : "items-center",
        )}
      >
        <h1 className="min-w-0 text-xl leading-tight font-semibold tracking-tight text-foreground sm:text-2xl [overflow-wrap:anywhere]">
          {title}
        </h1>
        {actions && (
          <div
            className={cn(
              "flex items-center gap-2",
              stackOnMobile ? "w-full sm:w-auto sm:shrink-0" : "shrink-0",
            )}
          >
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}
