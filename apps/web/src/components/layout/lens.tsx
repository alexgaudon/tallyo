import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, X } from "lucide-react";
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { Drawer as DrawerPrimitive } from "vaul";
import Loader from "@/components/loader";
import { Button } from "@/components/ui/button";
import { EntityPickerProvider } from "@/components/ui/entity-picker-sheet";
import type { ViewScope, ViewSearch } from "@/lib/transaction-view";
import { cn } from "@/lib/utils";

const DESKTOP_MEDIA_QUERY = "(min-width: 1024px)";

const LedgerView = lazy(async () => ({
  default: (await import("@/components/transactions/ledger-view")).LedgerView,
}));

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window === "undefined"
      ? false
      : window.matchMedia(DESKTOP_MEDIA_QUERY).matches,
  );

  useEffect(() => {
    const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const onChange = () => setIsDesktop(mql.matches);
    mql.addEventListener("change", onChange);
    setIsDesktop(mql.matches);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

export interface TransactionsLensProps {
  title: string;
  description?: string;
  /** The lens view; the parent owns it (URL search params), not this component. */
  view: ViewSearch;
  scope?: ViewScope;
  /** Persist a filter/page change. */
  onViewChange: (next: ViewSearch) => void;
  /** Dismiss the lens. */
  onClose: () => void;
}

/**
 * A drill-down lens rendered over the canvas. It is URL-owned: the parent route
 * derives `view` from search params and persists every change, so a lens is
 * deep-linkable and the browser Back button dismisses it.
 */
export function TransactionsLens({
  title,
  description,
  view,
  scope,
  onViewChange,
  onClose,
}: TransactionsLensProps) {
  const isDesktop = useIsDesktop();

  // A plain overlay keeps the modal visuals and dismissal behavior without
  // mounting Radix's RemoveScroll wrapper, whose non-passive window wheel
  // listener scans scrollable ancestors on every wheel tick and makes this
  // panel's long ledger scroll feel sluggish on desktop. Lock the page here
  // instead while reserving the scrollbar gutter so nothing shifts.
  useLayoutEffect(() => {
    if (!isDesktop) return;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    const previousScrollbarGutter = root.style.scrollbarGutter;
    // Reserve the scrollbar gutter before hiding it so the fixed lens does
    // not jump sideways when the page scrollbar disappears.
    root.style.scrollbarGutter = "stable";
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previousOverflow;
      root.style.scrollbarGutter = previousScrollbarGutter;
    };
  }, [isDesktop]);

  const header = (
    <header className="flex items-start justify-between gap-3 border-b border-glass-border px-4 py-4">
      <div className="min-w-0 space-y-1">
        <h2 className="truncate text-base font-semibold text-foreground">
          {title}
        </h2>
        {description ? (
          <p className="text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button asChild variant="outline" size="sm" onClick={onClose}>
          <Link to="/transactions" search={view}>
            <ArrowUpRight className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {scope === "insights" ? "Open in ledger" : "Open full page"}
            </span>
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close lens"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );

  const body = (
    <Suspense fallback={<Loader />}>
      <EntityPickerProvider>
        <LedgerView
          view={view}
          onViewChange={onViewChange}
          scope={scope}
          dense
        />
      </EntityPickerProvider>
    </Suspense>
  );

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  if (isDesktop) {
    return (
      <DialogPrimitive.Root open onOpenChange={handleOpenChange}>
        <DialogPrimitive.Portal>
          <div
            aria-hidden="true"
            data-state="open"
            className="motion-fade pointer-events-auto fixed inset-0 z-50 bg-overlay/40"
          />
          <DialogPrimitive.Content
            data-slot="transactions-lens"
            aria-describedby={undefined}
            className={cn(
              "menu-surface motion-lens fixed inset-y-0 right-0 z-50 flex w-full max-w-[52rem] flex-col border-l border-glass-border shadow-glass-lg outline-hidden",
            )}
          >
            <DialogPrimitive.Title className="sr-only">
              {title}
            </DialogPrimitive.Title>
            {header}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-4">
              {body}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  return (
    <DrawerPrimitive.Root
      open
      onOpenChange={handleOpenChange}
      direction="bottom"
      shouldScaleBackground={false}
    >
      <DrawerPrimitive.Portal>
        <DrawerPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay/60" />
        <DrawerPrimitive.Content
          data-slot="transactions-lens"
          // Fixed to the layout viewport (inset-0) rather than h-dvh: on iOS the
          // on-screen keyboard shrinks dvh, which collapsed the sheet to half
          // height whenever a field was focused.
          className="menu-surface fixed inset-0 z-50 flex flex-col rounded-t-2xl border-t border-glass-border outline-hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <DrawerPrimitive.Title className="sr-only">
            {title}
          </DrawerPrimitive.Title>
          <div className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-foreground/20" />
          {header}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-4">
            {body}
          </div>
        </DrawerPrimitive.Content>
      </DrawerPrimitive.Portal>
    </DrawerPrimitive.Root>
  );
}
