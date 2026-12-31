import { useHotkey } from "@tanstack/react-hotkeys";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import {
  ArrowUpDown,
  ChevronDown,
  SlidersHorizontal,
  Store,
  X,
} from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { DateRange } from "react-day-picker";
import DateRangePicker from "@/components/date-picker/date-range-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { EntityPicker } from "@/components/ui/entity-picker";
import { FilterChip } from "@/components/ui/filter-chip";
import { Input } from "@/components/ui/input";
import {
  ManagementToolbar,
  ManagementToolbarSearch,
} from "@/components/ui/management-toolbar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDebounce } from "@/hooks/use-debounce";
import { canUseScopedShortcut } from "@/lib/ledger-keyboard";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSession } from "@/lib/auth-client";
import {
  clearedViewSearch,
  countAdvancedViewFilters,
  getViewFilterChips,
  hasActiveViewFilters,
  updateViewSearch,
  type ViewSearch,
  viewQueryOptions,
} from "@/lib/transaction-view";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
            value === option.value
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

/** Number of active filters, for the collapsed mobile summary badge. */
function countActiveFilters(search: ViewSearch): number {
  return (
    (search.from ? 1 : 0) +
    (search.to ? 1 : 0) +
    (search.categories?.length ?? 0) +
    (search.merchants?.length ?? 0) +
    (search.transactionId ? 1 : 0) +
    (search.q ? 1 : 0) +
    (search.review !== "all" ? 1 : 0) +
    (search.side !== "all" ? 1 : 0) +
    (search.noMerchant ? 1 : 0) +
    (search.min !== undefined ? 1 : 0) +
    (search.max !== undefined ? 1 : 0)
  );
}

interface ViewControlsProps {
  /**
   * Which ledger surface these controls edit. Every view route shares the
   * frozen `viewSearchSchema`, so the only difference is the route the params
   * are read from and written back to.
   */
  route?: "transactions" | "reports";
  /**
   * Controlled mode. When both `view` and `onViewChange` are supplied, the
   * controls edit the given view directly (e.g. inside a lens) instead of
   * reading and writing route search params.
   */
  view?: ViewSearch;
  onViewChange?: (next: ViewSearch) => void;
  /** Full filtered result count, when the caller has already loaded the view. */
  resultCount?: number;
  isUpdating?: boolean;
  /** Contextual bulk action controls, shown while rows are selected. */
  bulk?: ReactNode;
  selectedCount?: number;
  bulkLabel?: ReactNode;
}

/**
 * The ledger's view editor. Transactions use the compact toolbar (visible
 * search/date/review/sort, advanced filters in a popover or mobile sheet),
 * while Reports keeps its existing full-width filter form.
 */
export function ViewControls({
  route = "transactions",
  view,
  onViewChange,
  resultCount,
  isUpdating,
  bulk,
  selectedCount,
  bulkLabel,
}: ViewControlsProps = {}) {
  useHotkey(
    "/",
    (event) => {
      if (!canUseScopedShortcut(event)) return;
      const input = document.querySelector<HTMLInputElement>(
        'input[aria-label="Search transactions"]',
      );
      if (!input) return;
      input.focus({ preventScroll: true });
      input.select();
    },
    { ignoreInputs: true },
  );

  if (view && onViewChange) {
    return (
      <TransactionsToolbar
        search={view}
        onUpdate={(updates) => onViewChange(updateViewSearch(view, updates))}
        onClear={() => onViewChange(clearedViewSearch(view))}
        resultCount={resultCount}
        isUpdating={isUpdating}
        bulk={bulk}
        selectedCount={selectedCount}
        bulkLabel={bulkLabel}
      />
    );
  }

  return route === "reports" ? (
    <ReportsViewControls />
  ) : (
    <TransactionsViewControls />
  );
}

function TransactionsViewControls() {
  const navigate = useNavigate();
  const search = useSearch({ from: "/_app/transactions" });
  const { data } = useQuery(viewQueryOptions(search));

  const update = useCallback(
    (updates: Partial<ViewSearch>) => {
      navigate({
        to: "/transactions",
        search: (prev) => ({ ...prev, ...updates, page: 1 }),
      });
    },
    [navigate],
  );

  const clear = useCallback(() => {
    navigate({ to: "/transactions", search: clearedViewSearch(search) });
  }, [navigate, search]);

  return (
    <TransactionsToolbar
      search={search}
      onUpdate={update}
      onClear={clear}
      resultCount={data?.pagination.total}
    />
  );
}

function ReportsViewControls() {
  const navigate = useNavigate();
  const search = useSearch({ from: "/_app/reports" });

  const update = useCallback(
    (updates: Partial<ViewSearch>) => {
      navigate({
        to: "/reports",
        search: (prev) => ({ ...prev, ...updates, page: 1 }),
      });
    },
    [navigate],
  );

  const clear = useCallback(() => {
    navigate({ to: "/reports", search: clearedViewSearch(search) });
  }, [navigate, search]);

  return (
    <ViewControlsForm
      search={search}
      onUpdate={update}
      onClear={clear}
      datePicker="range"
    />
  );
}

interface TransactionsToolbarProps {
  search: ViewSearch;
  onUpdate: (updates: Partial<ViewSearch>) => void;
  onClear: () => void;
  resultCount?: number;
  isUpdating?: boolean;
  bulk?: ReactNode;
  selectedCount?: number;
  bulkLabel?: ReactNode;
}

/**
 * Compact transaction toolbar. Search, dates, review state and sort stay in
 * view at every width; category, merchant, side, amount bounds and the missing
 * merchant toggle live in an advanced popover on desktop and a sheet on mobile.
 * Every active filter also appears as a removable chip below the toolbar.
 */
function TransactionsToolbar({
  search,
  onUpdate,
  onClear,
  resultCount,
  isUpdating = false,
  bulk,
  selectedCount,
  bulkLabel,
}: TransactionsToolbarProps) {
  const { data: session } = useSession();
  const outstandingCount = session?.meta?.unreviewedTransactionCount;

  const categoriesQuery = useQuery({
    ...orpc.categories.getUserCategories.queryOptions(),
    enabled: Boolean(search.categories?.length),
  });
  const merchantsQuery = useQuery({
    ...orpc.merchants.getUserMerchants.queryOptions(),
    enabled: Boolean(search.merchants?.length),
  });
  const recurringRulesQuery = useQuery({
    ...orpc.recurring.list.queryOptions(),
    enabled: Boolean(search.ruleId),
  });

  const categoryNames = useMemo(
    () =>
      Object.fromEntries(
        (categoriesQuery.data?.categories ?? []).map((category) => [
          category.id,
          category.name,
        ]),
      ),
    [categoriesQuery.data],
  );
  const merchantNames = useMemo(
    () =>
      Object.fromEntries(
        (merchantsQuery.data ?? []).map((merchant) => [
          merchant.id,
          merchant.name,
        ]),
      ),
    [merchantsQuery.data],
  );
  const ruleNames = useMemo(
    () =>
      Object.fromEntries(
        (recurringRulesQuery.data?.rules ?? []).map((rule) => [
          rule.id,
          rule.name,
        ]),
      ),
    [recurringRulesQuery.data],
  );
  const chips = useMemo(
    () =>
      getViewFilterChips(search, {
        categories: categoryNames,
        merchants: merchantNames,
        rules: ruleNames,
      }),
    [search, categoryNames, merchantNames, ruleNames],
  );

  const [text, setText] = useState(search.q ?? "");
  const debouncedText = useDebounce(text, 300);
  const lastTextRef = useRef(search.q ?? "");

  useEffect(() => {
    // Ignore a stale debounced value while the input is being reset from the
    // URL (for example when the search chip is removed).
    if (debouncedText !== text) return;
    const next = debouncedText.trim() ? debouncedText : undefined;
    if ((next ?? "") === lastTextRef.current) return;
    lastTextRef.current = next ?? "";
    onUpdate({ q: next });
  }, [debouncedText, text, onUpdate]);

  useEffect(() => {
    const next = search.q ?? "";
    if (next === lastTextRef.current) return;
    lastTextRef.current = next;
    setText(next);
  }, [search.q]);

  const [minInput, setMinInput] = useState(
    search.min !== undefined ? String(search.min) : "",
  );
  const [maxInput, setMaxInput] = useState(
    search.max !== undefined ? String(search.max) : "",
  );
  const debouncedMin = useDebounce(minInput, 300);
  const debouncedMax = useDebounce(maxInput, 300);
  const lastMinRef = useRef<number | undefined>(search.min);
  const lastMaxRef = useRef<number | undefined>(search.max);

  useEffect(() => {
    if (debouncedMin !== minInput) return;
    const parsed =
      debouncedMin.trim() === "" ? undefined : Number(debouncedMin);
    const value =
      parsed !== undefined && Number.isNaN(parsed) ? undefined : parsed;
    if (value === lastMinRef.current) return;
    lastMinRef.current = value;
    onUpdate({ min: value });
  }, [debouncedMin, minInput, onUpdate]);

  useEffect(() => {
    if (debouncedMax !== maxInput) return;
    const parsed =
      debouncedMax.trim() === "" ? undefined : Number(debouncedMax);
    const value =
      parsed !== undefined && Number.isNaN(parsed) ? undefined : parsed;
    if (value === lastMaxRef.current) return;
    lastMaxRef.current = value;
    onUpdate({ max: value });
  }, [debouncedMax, maxInput, onUpdate]);

  useEffect(() => {
    if (search.min === lastMinRef.current) return;
    lastMinRef.current = search.min;
    setMinInput(search.min !== undefined ? String(search.min) : "");
  }, [search.min]);

  useEffect(() => {
    if (search.max === lastMaxRef.current) return;
    lastMaxRef.current = search.max;
    setMaxInput(search.max !== undefined ? String(search.max) : "");
  }, [search.max]);

  const isMobile = useIsMobile();
  const activeFilters =
    chips.length > 0 ? (
      <div
        aria-label="Active filters"
        className="flex min-w-0 flex-wrap items-center gap-1.5"
      >
        {chips.map((chip) => (
          <FilterChip
            key={chip.key}
            label={chip.label}
            removeLabel={`Remove ${chip.label}`}
            onRemove={() => onUpdate(chip.clear)}
          />
        ))}
      </div>
    ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ManagementToolbar
        search={
          <div className="flex min-w-0 flex-col gap-2">
            <ManagementToolbarSearch
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Search transactions, notes, or IDs..."
              className="pl-9"
              aria-label="Search transactions"
              aria-keyshortcuts="/"
            />
            {isMobile && activeFilters}
          </div>
        }
        filters={
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <Input
                type="date"
                value={search.from ?? ""}
                onChange={(event) =>
                  onUpdate({ from: event.target.value || undefined })
                }
                className="h-9 w-[10.5rem] max-w-full"
                aria-label="Start date"
              />
              <span className="text-muted-foreground">–</span>
              <Input
                type="date"
                value={search.to ?? ""}
                onChange={(event) =>
                  onUpdate({ to: event.target.value || undefined })
                }
                className="h-9 w-[10.5rem] max-w-full"
                aria-label="End date"
              />
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <Segmented
                label="Review state"
                value={search.review}
                onChange={(review) => onUpdate({ review })}
                options={[
                  { value: "all", label: "All transactions" },
                  { value: "unreviewed", label: "To review" },
                  { value: "reviewed", label: "Reviewed" },
                ]}
              />
              {typeof outstandingCount === "number" ? (
                <Badge
                  variant={outstandingCount > 0 ? "warning" : "secondary"}
                  className="h-7 rounded-full px-2.5"
                  title="Unreviewed transactions across all dates"
                  aria-label={`${outstandingCount} ${
                    outstandingCount === 1 ? "transaction" : "transactions"
                  } to review across all dates`}
                >
                  <span className="whitespace-nowrap">
                    <span className="tabular-nums">{outstandingCount}</span> to
                    review
                  </span>
                </Badge>
              ) : null}
            </div>
            <AdvancedFilters
              search={search}
              onUpdate={onUpdate}
              onClear={onClear}
              minInput={minInput}
              maxInput={maxInput}
              onMinInputChange={setMinInput}
              onMaxInputChange={setMaxInput}
            />
          </>
        }
        sort={
          <Select
            value={search.sort}
            onValueChange={(value) =>
              onUpdate({ sort: value as ViewSearch["sort"] })
            }
          >
            <SelectTrigger className="h-9 w-[10.5rem]" aria-label="Sort">
              <ArrowUpDown className="h-3.5 w-3.5 opacity-60" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date">Newest first</SelectItem>
              <SelectItem value="amount">Largest first</SelectItem>
            </SelectContent>
          </Select>
        }
        count={
          <span role="status">
            {isUpdating
              ? "Updating…"
              : resultCount !== undefined
                ? `${resultCount} ${resultCount === 1 ? "result" : "results"}`
                : null}
          </span>
        }
        actions={
          hasActiveViewFilters(search) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9"
              onClick={onClear}
            >
              <X className="h-3.5 w-3.5" />
              Clear filters
            </Button>
          ) : null
        }
        bulk={bulk}
        selectedCount={selectedCount}
        bulkLabel={bulkLabel}
      />
      {!isMobile && activeFilters}
    </div>
  );
}

interface AdvancedFiltersProps {
  search: ViewSearch;
  onUpdate: (updates: Partial<ViewSearch>) => void;
  onClear: () => void;
  minInput: string;
  maxInput: string;
  onMinInputChange: (value: string) => void;
  onMaxInputChange: (value: string) => void;
}

function AdvancedFilters({
  search,
  onUpdate,
  onClear,
  minInput,
  maxInput,
  onMinInputChange,
  onMaxInputChange,
}: AdvancedFiltersProps) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const activeCount = countAdvancedViewFilters(search);

  const trigger = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-9"
      aria-haspopup="dialog"
      aria-label={
        activeCount > 0 ? `More filters, ${activeCount} active` : "More filters"
      }
    >
      <SlidersHorizontal className="h-3.5 w-3.5" />
      <span>More filters</span>
      {activeCount > 0 ? (
        <span className="rounded-full bg-accent/15 px-1.5 text-xs font-semibold text-accent">
          {activeCount}
        </span>
      ) : null}
    </Button>
  );

  const fields = (
    <AdvancedFilterFields
      search={search}
      onUpdate={onUpdate}
      minInput={minInput}
      maxInput={maxInput}
      onMinInputChange={onMinInputChange}
      onMaxInputChange={onMaxInputChange}
    />
  );

  if (isMobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={setOpen}
        direction="bottom"
        shouldScaleBackground={false}
      >
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent
          solid
          className="flex w-full flex-col rounded-t-xl border-t border-border text-popover-foreground"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <DrawerHeader className="shrink-0 pb-2 pt-3 text-left">
            <DrawerTitle className="text-base">More filters</DrawerTitle>
            <DrawerDescription className="text-xs">
              Narrow by category, merchant, side, amount or missing merchant.
            </DrawerDescription>
          </DrawerHeader>
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3"
            style={{ maxHeight: "min(60dvh, 480px)" }}
          >
            {fields}
          </div>
          <DrawerFooter className="border-t border-border p-4 pt-3">
            <div className="flex items-center gap-2">
              {hasActiveViewFilters(search) ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 flex-1"
                  onClick={onClear}
                >
                  Clear filters
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="h-10 flex-1"
                onClick={() => setOpen(false)}
              >
                Done
              </Button>
            </div>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="More filters"
        className="w-[22rem] max-w-[calc(100vw-2rem)] p-4"
      >
        <div className="space-y-4">
          <p className="text-sm font-semibold text-foreground">More filters</p>
          {fields}
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface AdvancedFilterFieldsProps {
  search: ViewSearch;
  onUpdate: (updates: Partial<ViewSearch>) => void;
  minInput: string;
  maxInput: string;
  onMinInputChange: (value: string) => void;
  onMaxInputChange: (value: string) => void;
}

function AdvancedFilterFields({
  search,
  onUpdate,
  minInput,
  maxInput,
  onMinInputChange,
  onMaxInputChange,
}: AdvancedFilterFieldsProps) {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Side</p>
        <Segmented
          label="Side"
          value={search.side}
          onChange={(side) => onUpdate({ side })}
          options={[
            { value: "all", label: "All sides" },
            { value: "income", label: "Income" },
            { value: "expense", label: "Expense" },
          ]}
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Category</p>
        <EntityPicker
          kind="category"
          multiple
          value={search.categories ?? []}
          onChange={(next) =>
            onUpdate({
              categories: Array.isArray(next) && next.length ? next : undefined,
            })
          }
          placeholder="All categories"
          className="w-full"
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Merchant</p>
        <EntityPicker
          kind="merchant"
          multiple
          value={search.merchants ?? []}
          onChange={(next) =>
            onUpdate({
              merchants: Array.isArray(next) && next.length ? next : undefined,
            })
          }
          placeholder="All merchants"
          className="w-full"
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">
          Amount (dollars)
        </p>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="Min $"
            value={minInput}
            onChange={(event) => onMinInputChange(event.target.value)}
            className="h-9 min-w-0 flex-1"
            aria-label="Minimum amount in dollars"
          />
          <span className="text-muted-foreground">–</span>
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="Max $"
            value={maxInput}
            onChange={(event) => onMaxInputChange(event.target.value)}
            className="h-9 min-w-0 flex-1"
            aria-label="Maximum amount in dollars"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">
          Missing merchant
        </p>
        <FilterChip
          label={
            <>
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              No merchant
            </>
          }
          selected={Boolean(search.noMerchant)}
          onClick={() =>
            onUpdate({ noMerchant: search.noMerchant ? undefined : true })
          }
        />
      </div>
    </div>
  );
}

interface ViewControlsFormProps {
  search: ViewSearch;
  onUpdate: (updates: Partial<ViewSearch>) => void;
  onClear: () => void;
  /**
   * The date filter UI. The compact `inputs` variant (two native date fields)
   * is the ledger default; `range` swaps in the dashboard's popover calendar.
   */
  datePicker?: "inputs" | "range";
}

function ViewControlsForm({
  search,
  onUpdate,
  onClear,
  datePicker = "inputs",
}: ViewControlsFormProps) {
  const dateRange = useMemo<DateRange | undefined>(() => {
    if (!search.from && !search.to) return undefined;
    return {
      from: search.from ? parseISO(search.from) : undefined,
      to: search.to ? parseISO(search.to) : undefined,
    };
  }, [search.from, search.to]);

  const [text, setText] = useState(search.q ?? "");
  const debouncedText = useDebounce(text, 300);
  const lastTextRef = useRef(search.q ?? "");

  useEffect(() => {
    // Ignore a stale debounced value while the input is being reset from the
    // URL (for example when the search chip is removed).
    if (debouncedText !== text) return;
    const next = debouncedText.trim() ? debouncedText : undefined;
    if ((next ?? "") === lastTextRef.current) return;
    lastTextRef.current = next ?? "";
    onUpdate({ q: next });
  }, [debouncedText, text, onUpdate]);

  useEffect(() => {
    const next = search.q ?? "";
    if (next === lastTextRef.current) return;
    lastTextRef.current = next;
    setText(next);
  }, [search.q]);

  const [minInput, setMinInput] = useState(
    search.min !== undefined ? String(search.min) : "",
  );
  const [maxInput, setMaxInput] = useState(
    search.max !== undefined ? String(search.max) : "",
  );
  const debouncedMin = useDebounce(minInput, 300);
  const debouncedMax = useDebounce(maxInput, 300);
  const lastMinRef = useRef<number | undefined>(search.min);
  const lastMaxRef = useRef<number | undefined>(search.max);

  useEffect(() => {
    if (debouncedMin !== minInput) return;
    const parsed =
      debouncedMin.trim() === "" ? undefined : Number(debouncedMin);
    const value =
      parsed !== undefined && Number.isNaN(parsed) ? undefined : parsed;
    if (value === lastMinRef.current) return;
    lastMinRef.current = value;
    onUpdate({ min: value });
  }, [debouncedMin, minInput, onUpdate]);

  useEffect(() => {
    if (debouncedMax !== maxInput) return;
    const parsed =
      debouncedMax.trim() === "" ? undefined : Number(debouncedMax);
    const value =
      parsed !== undefined && Number.isNaN(parsed) ? undefined : parsed;
    if (value === lastMaxRef.current) return;
    lastMaxRef.current = value;
    onUpdate({ max: value });
  }, [debouncedMax, maxInput, onUpdate]);

  useEffect(() => {
    if (search.min === lastMinRef.current) return;
    lastMinRef.current = search.min;
    setMinInput(search.min !== undefined ? String(search.min) : "");
  }, [search.min]);

  useEffect(() => {
    if (search.max === lastMaxRef.current) return;
    lastMaxRef.current = search.max;
    setMaxInput(search.max !== undefined ? String(search.max) : "");
  }, [search.max]);

  const [expanded, setExpanded] = useState(false);
  const activeCount = countActiveFilters(search);
  // On mobile the controls collapse to just the search bar; on lg they are
  // always shown. `expandable` toggles the rest.
  const expandable = expanded ? "flex" : "hidden lg:flex";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <ManagementToolbarSearch
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search transactions, notes, or IDs..."
          className="pl-9"
          containerClassName="flex-1"
          aria-label="Search transactions"
          aria-keyshortcuts="/"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 justify-between gap-2 lg:hidden"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            {activeCount > 0 ? (
              <span className="rounded-full bg-accent/15 px-1.5 text-xs font-semibold text-accent">
                {activeCount}
              </span>
            ) : null}
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform",
              expanded && "rotate-180",
            )}
          />
        </Button>
        <div className={cn(expandable, "flex-wrap items-center gap-2")}>
          <Segmented
            label="Review state"
            value={search.review}
            onChange={(review) => onUpdate({ review })}
            options={[
              { value: "all", label: "All" },
              { value: "unreviewed", label: "To review" },
              { value: "reviewed", label: "Reviewed" },
            ]}
          />
          <Segmented
            label="Side"
            value={search.side}
            onChange={(side) => onUpdate({ side })}
            options={[
              { value: "all", label: "All" },
              { value: "income", label: "Income" },
              { value: "expense", label: "Expense" },
            ]}
          />
          <Select
            value={search.sort}
            onValueChange={(value) =>
              onUpdate({ sort: value as ViewSearch["sort"] })
            }
          >
            <SelectTrigger className="h-9 w-[10.5rem]" aria-label="Sort">
              <ArrowUpDown className="h-3.5 w-3.5 opacity-60" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date">Newest first</SelectItem>
              <SelectItem value="amount">Largest first</SelectItem>
            </SelectContent>
          </Select>
          <FilterChip
            label={
              <>
                <Store className="h-3.5 w-3.5" aria-hidden="true" />
                No merchant
              </>
            }
            selected={Boolean(search.noMerchant)}
            onClick={() =>
              onUpdate({ noMerchant: search.noMerchant ? undefined : true })
            }
          />
          {hasActiveViewFilters(search) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9"
              onClick={onClear}
            >
              <X className="h-3.5 w-3.5" />
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {/* Date range. The ledger and reports both filter on it; drill-downs and
          the reports page rely on it as the start/end of the reporting period. */}
      <div className={cn(expandable, "flex-wrap items-center gap-2")}>
        <span className="text-xs font-medium text-muted-foreground">Dates</span>
        {datePicker === "range" ? (
          <DateRangePicker
            value={dateRange}
            onRangeChange={(next) =>
              onUpdate({
                from: next?.from ? format(next.from, "yyyy-MM-dd") : undefined,
                to: next?.to ? format(next.to, "yyyy-MM-dd") : undefined,
              })
            }
          />
        ) : (
          <>
            <Input
              type="date"
              value={search.from ?? ""}
              onChange={(event) =>
                onUpdate({ from: event.target.value || undefined })
              }
              className="h-9 w-[10.5rem]"
              aria-label="Start date"
            />
            <span className="text-muted-foreground">–</span>
            <Input
              type="date"
              value={search.to ?? ""}
              onChange={(event) =>
                onUpdate({ to: event.target.value || undefined })
              }
              className="h-9 w-[10.5rem]"
              aria-label="End date"
            />
          </>
        )}
      </div>

      <div
        className={cn(expandable, "flex-col gap-2 sm:flex-row sm:items-center")}
      >
        <EntityPicker
          kind="category"
          multiple
          value={search.categories ?? []}
          onChange={(next) =>
            onUpdate({
              categories: Array.isArray(next) && next.length ? next : undefined,
            })
          }
          placeholder="All categories"
          className="flex-1"
        />
        <EntityPicker
          kind="merchant"
          multiple
          value={search.merchants ?? []}
          onChange={(next) =>
            onUpdate({
              merchants: Array.isArray(next) && next.length ? next : undefined,
            })
          }
          placeholder="All merchants"
          className="flex-1"
        />
        <div className="flex items-center gap-2">
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="Min $"
            value={minInput}
            onChange={(event) => setMinInput(event.target.value)}
            className="h-9 w-24"
            aria-label="Minimum amount in dollars"
          />
          <span className="text-muted-foreground">–</span>
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="Max $"
            value={maxInput}
            onChange={(event) => setMaxInput(event.target.value)}
            className="h-9 w-24"
            aria-label="Maximum amount in dollars"
          />
        </div>
      </div>
    </div>
  );
}
