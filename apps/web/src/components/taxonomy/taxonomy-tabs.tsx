import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type TaxonomyTab = "merchants" | "categories";

interface TaxonomyTabsProps {
  activeTab: TaxonomyTab;
  onTabChange: (tab: TaxonomyTab) => void;
  merchantCount: number;
  categoryCount: number;
}

const TABS: TaxonomyTab[] = ["merchants", "categories"];

export function taxonomyTabId(tab: TaxonomyTab) {
  return `taxonomy-tab-${tab}`;
}

export function taxonomyPanelId(tab: TaxonomyTab) {
  return `taxonomy-panel-${tab}`;
}

/**
 * Merchants / Categories switcher that sits above each tab's search and
 * actions toolbar. Implements the ARIA tabs keyboard pattern with Left/Right,
 * Home, and End while keeping normal Tab order for the active tab only.
 */
export function TaxonomyTabs({
  activeTab,
  onTabChange,
  merchantCount,
  categoryCount,
}: TaxonomyTabsProps) {
  const tabRefs = useRef<Record<TaxonomyTab, HTMLButtonElement | null>>({
    merchants: null,
    categories: null,
  });

  const counts: Record<TaxonomyTab, number> = {
    merchants: merchantCount,
    categories: categoryCount,
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = TABS.indexOf(activeTab);
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;

    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = TABS[nextIndex];
    onTabChange(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Taxonomy views"
      className="inline-flex w-full max-w-md rounded-lg border border-border bg-muted/50 p-0.5 sm:w-auto"
    >
      {TABS.map((tab) => {
        const selected = activeTab === tab;
        return (
          <button
            key={tab}
            ref={(element) => {
              tabRefs.current[tab] = element;
            }}
            id={taxonomyTabId(tab)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={taxonomyPanelId(tab)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onTabChange(tab)}
            onKeyDown={handleKeyDown}
            className={cn(
              "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9",
              selected
                ? "bg-card text-foreground shadow-soft"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span>{tab === "merchants" ? "Merchants" : "Categories"}</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                selected ? "bg-muted text-foreground" : "text-muted-foreground",
              )}
            >
              {counts[tab]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
