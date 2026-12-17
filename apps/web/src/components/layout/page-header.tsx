import type { ReactNode } from "react";
import { useScrolled } from "@/hooks/use-scrolled";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  eyebrow?: string;
  title: ReactNode;
  description?: string;
  actions?: ReactNode;
  /**
   * Stack the actions under the title on mobile. Use this for wide action
   * groups (e.g. a date range plus a button); a single action sits inline to
   * the right of the title by default.
   */
  stackOnMobile?: boolean;
  /**
   * Pin the header to the top of the viewport on desktop (lg+) so its
   * actions stay reachable while scrolling. Once scrolled, the header
   * collapses to a single compact line: the eyebrow and description fold
   * away and the title shrinks. Mobile keeps the plain in-flow header.
   */
  sticky?: boolean;
  className?: string;
}

/**
 * Row that folds its content away smoothly. Animating grid-template-rows
 * between 1fr and 0fr (with the content clipped inside) collapses arbitrary
 * content to zero height, spacing included, so the sticky header condenses
 * without popping. All folding is lg-scoped: on smaller screens the row is
 * always open.
 */
function CollapseRow({
  collapsed,
  children,
}: {
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid transition-collapse",
        collapsed ? "lg:grid-rows-[0fr] lg:opacity-0" : "lg:grid-rows-[1fr]",
      )}
    >
      <div className="overflow-hidden">{children}</div>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  stackOnMobile = false,
  sticky = false,
  className,
}: PageHeaderProps) {
  const collapsed = useScrolled(sticky);

  return (
    <header
      className={cn(
        "border-b border-border bg-background",
        sticky && "lg:sticky lg:top-0 lg:z-30 lg:transition-collapse",
        // A faint shadow separates the compact bar from the content flowing
        // beneath it; the shared transition fades it in and out.
        collapsed && "lg:shadow-sm",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto max-w-screen-2xl px-4 py-4 transition-collapse sm:py-6 lg:px-8 lg:py-7",
          collapsed && "lg:py-3",
        )}
      >
        <div
          className={cn(
            "flex justify-between gap-3",
            stackOnMobile
              ? "flex-col sm:flex-row sm:items-center sm:gap-5"
              : "flex-row items-center",
          )}
        >
          <div className="min-w-0 max-w-2xl">
            {eyebrow && (
              <CollapseRow collapsed={collapsed}>
                {/* Spacing lives inside the folding row so it collapses
                    together with the text. */}
                <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground sm:pb-1.5 sm:text-xs">
                  {eyebrow}
                </p>
              </CollapseRow>
            )}
            <h1
              className={cn(
                "truncate text-2xl font-semibold tracking-tight text-foreground transition-collapse sm:text-4xl",
                collapsed && "lg:text-xl",
              )}
            >
              {title}
            </h1>
            {/* Hidden on mobile to save vertical space; the page body is the
                priority on a small screen. */}
            {description && (
              <CollapseRow collapsed={collapsed}>
                <p className="hidden pt-1 text-sm leading-6 text-muted-foreground sm:block sm:pt-1.5 sm:text-base">
                  {description}
                </p>
              </CollapseRow>
            )}
          </div>
          {actions && (
            <div
              className={cn(
                "flex gap-2",
                stackOnMobile
                  ? "w-full items-stretch sm:w-auto sm:items-center"
                  : "shrink-0 items-center",
              )}
            >
              {actions}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
