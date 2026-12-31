import { useQuery } from "@tanstack/react-query";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  GitMergeIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { findMerchantsMatchingDetails } from "@/lib/merchant-suggestions";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

export type EntityPickerKind = "merchant" | "category";

export interface EntityPickerProps {
  kind: EntityPickerKind;
  value?: string | string[] | null;
  onChange: (value: string | string[] | null) => void;
  multiple?: boolean;
  placeholder?: string;
  disabled?: boolean;
  /** Surface a create affordance; the caller owns the dialog. */
  allowCreate?: boolean;
  /** Surface an edit affordance; the caller owns the dialog. */
  allowEdit?: boolean;
  /** Surface a merge affordance; the caller owns the dialog. */
  allowMerge?: boolean;
  /** Surface a clear affordance for single-value selection. */
  allowClear?: boolean;
  onCreate?: () => void;
  onEdit?: (id: string) => void;
  onMerge?: (id: string) => void;
  className?: string;
  /** Used to prioritize merchants that match a bank/import description. */
  transactionDetails?: string;
}

interface PickerEntity {
  id: string;
  name: string;
  parentName: string | null;
}

interface PickerAction {
  label: string;
  icon: ReactNode;
  onClick: () => void;
}

const pickerPageSize = 40;

function getPickerLabels(
  kind: EntityPickerKind,
  multiple: boolean,
  placeholder?: string,
) {
  const noun = kind === "merchant" ? "merchant" : "category";
  const nounPlural = kind === "merchant" ? "merchants" : "categories";
  const defaultPlaceholder = multiple
    ? kind === "merchant"
      ? "All merchants"
      : "All categories"
    : kind === "merchant"
      ? "Select merchant..."
      : "Select category...";
  return {
    noun,
    nounPlural,
    resolvedPlaceholder: placeholder ?? defaultPlaceholder,
    searchPlaceholder: `Search ${nounPlural}...`,
  };
}

function formatPickerEntity(entity: PickerEntity): ReactNode {
  if (entity.parentName) {
    return (
      <span className="flex min-w-0 items-center gap-1">
        <span className="min-w-0 wrap-anywhere">{entity.parentName}</span>
        <ArrowRightIcon className="h-3 w-3 shrink-0 opacity-70" />
        <span className="min-w-0 wrap-anywhere">{entity.name}</span>
      </span>
    );
  }
  return entity.name;
}

function formatPickerEntityText(entity: PickerEntity) {
  return entity.parentName
    ? `${entity.parentName} → ${entity.name}`
    : entity.name;
}

function buildPickerActions({
  noun,
  allowCreate,
  allowEdit,
  allowMerge,
  allowClear,
  multiple,
  onCreate,
  onEdit,
  onMerge,
  onChange,
  singleSelected,
  firstSelectedEntity,
}: {
  noun: string;
  allowCreate: boolean;
  allowEdit: boolean;
  allowMerge: boolean;
  allowClear: boolean;
  multiple: boolean;
  onCreate?: () => void;
  onEdit?: (id: string) => void;
  onMerge?: (id: string) => void;
  onChange: (value: string | string[] | null) => void;
  singleSelected?: PickerEntity;
  firstSelectedEntity?: PickerEntity;
}): PickerAction[] {
  const actions: PickerAction[] = [];
  if (allowCreate && onCreate) {
    actions.push({
      label: `Create new ${noun}`,
      icon: <PlusIcon />,
      onClick: onCreate,
    });
  }
  if (allowEdit && onEdit && firstSelectedEntity) {
    actions.push({
      label: `Edit ${noun}`,
      icon: <PencilIcon />,
      onClick: () => onEdit(firstSelectedEntity.id),
    });
  }
  if (allowMerge && onMerge && firstSelectedEntity) {
    actions.push({
      label: `Merge ${noun}`,
      icon: <GitMergeIcon />,
      onClick: () => onMerge(firstSelectedEntity.id),
    });
  }
  if (allowClear && !multiple && singleSelected) {
    actions.push({
      label: `Clear ${noun}`,
      icon: <XIcon />,
      onClick: () => onChange(null),
    });
  }
  return actions;
}

function EntityPickerTrigger({
  multiple,
  selectedEntities,
  singleSelected,
  resolvedPlaceholder,
  formatEntity,
  className,
  disabled,
  open,
}: {
  multiple: boolean;
  selectedEntities: PickerEntity[];
  singleSelected?: PickerEntity;
  resolvedPlaceholder: string;
  formatEntity: (entity: PickerEntity) => ReactNode;
  className?: string;
  disabled: boolean;
  open: boolean;
}) {
  const selectionSummary = multiple
    ? selectedEntities.length === 0
      ? <span className="truncate">{resolvedPlaceholder}</span>
      : selectedEntities.length <= 2
        ? selectedEntities.map((entity) => (
            <Badge key={entity.id} variant="secondary" className="text-xs">
              {formatEntity(entity)}
            </Badge>
          ))
        : (
            <>
              <Badge variant="secondary" className="text-xs">
                {formatEntity(selectedEntities[0])}
              </Badge>
              <span className="text-muted-foreground">
                +{selectedEntities.length - 1} more
              </span>
            </>
          )
    : singleSelected
      ? (
          <div
            className="flex min-w-0 flex-1 flex-col items-start leading-tight text-left"
            title={formatPickerEntityText(singleSelected)}
          >
            {singleSelected.parentName ? (
              <span className="max-w-full truncate text-[11px] text-muted-foreground">
                {singleSelected.parentName}
              </span>
            ) : null}
            <span className="max-w-full truncate text-sm">
              {singleSelected.name}
            </span>
          </div>
        )
      : (
          <div className="min-w-0 flex-1 truncate text-left">
            {resolvedPlaceholder}
          </div>
        );

  return (
    <Button
      variant="outline"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      className={cn(
        "min-h-10 w-full justify-between gap-2 border-input/50 text-sm",
        !selectedEntities.length && "text-muted-foreground",
        className,
      )}
      disabled={disabled}
    >
      {multiple ? (
        <div className="flex min-w-0 flex-1 flex-wrap gap-1">
          {selectionSummary}
        </div>
      ) : (
        selectionSummary
      )}
      <ChevronsUpDownIcon className="h-3.5 w-3.5 shrink-0 opacity-50" />
    </Button>
  );
}

function EntityPickerShowMore({
  remaining,
  isMobile,
  onShowMore,
}: {
  remaining: number;
  isMobile: boolean;
  onShowMore: () => void;
}) {
  if (remaining <= 0) return null;
  return (
    <div className="shrink-0 border-t px-2 py-1">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className={cn("w-full", isMobile && "min-h-11")}
        onClick={onShowMore}
      >
        Show more ({remaining} remaining)
      </Button>
    </div>
  );
}

function EntityPickerActionButtons({
  actions,
  onAction,
}: {
  actions: PickerAction[];
  onAction: (action: PickerAction) => void;
}) {
  if (actions.length === 0) return null;
  return (
    <div className="shrink-0 space-y-1 border-t p-2">
      {actions.map((action) => (
        <Button
          key={action.label}
          variant="ghost"
          size="sm"
          className="w-full justify-start"
          onClick={() => onAction(action)}
        >
          {action.icon ? (
            <span className="mr-2 h-3 w-3">{action.icon}</span>
          ) : null}
          {action.label}
        </Button>
      ))}
    </div>
  );
}

function EntityPickerMobileList({
  filteredEntities,
  visibleEntities,
  selectedIdSet,
  nounPlural,
  formatEntity,
  onSelect,
}: {
  filteredEntities: PickerEntity[];
  visibleEntities: PickerEntity[];
  selectedIdSet: Set<string>;
  nounPlural: string;
  formatEntity: (entity: PickerEntity) => ReactNode;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      {filteredEntities.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No {nounPlural} available
        </p>
      ) : null}
      {visibleEntities.map((entity) => {
        const selected = selectedIdSet.has(entity.id);
        return (
          <button
            key={entity.id}
            type="button"
            className={cn(
              "flex min-h-11 w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm hover:bg-muted/60 active:bg-muted",
              selected && "bg-muted/50",
            )}
            onClick={() => onSelect(entity.id)}
          >
            <CheckIcon
              className={cn(
                "h-4 w-4 shrink-0",
                selected ? "opacity-100" : "opacity-0",
              )}
            />
            <span className="min-w-0 flex-1 wrap-break-word">
              {formatEntity(entity)}
            </span>
          </button>
        );
      })}
    </>
  );
}

function EntityPickerCommandItems({
  allowCreate,
  onCreate,
  noun,
  filteredEntities,
  nounPlural,
  visibleEntities,
  selectedIdSet,
  formatEntity,
  onSelect,
}: {
  allowCreate: boolean;
  onCreate?: () => void;
  noun: string;
  filteredEntities: PickerEntity[];
  nounPlural: string;
  visibleEntities: PickerEntity[];
  selectedIdSet: Set<string>;
  formatEntity: (entity: PickerEntity) => ReactNode;
  onSelect: (id: string) => void;
}) {
  return (
    <CommandGroup>
      {allowCreate && onCreate ? (
        <CommandItem
          value={`create-new-${noun}`}
          onSelect={onCreate}
          className="flex min-h-9 items-center gap-2 text-sm text-primary"
        >
          <PlusIcon className="h-3.5 w-3.5 shrink-0" />
          <div className="min-w-0 flex-1 wrap-break-word">
            Create new {noun}
          </div>
        </CommandItem>
      ) : null}
      {filteredEntities.length === 0 ? (
        <div className="py-6 text-center text-sm text-muted-foreground">
          No {nounPlural} available
        </div>
      ) : null}
      {visibleEntities.map((entity) => {
        const selected = selectedIdSet.has(entity.id);
        return (
          <CommandItem
            key={entity.id}
            value={entity.id}
            onSelect={() => onSelect(entity.id)}
            className="flex min-h-9 items-center gap-2 text-sm"
          >
            <CheckIcon
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                selected ? "opacity-100" : "opacity-0",
              )}
            />
            <div className="min-w-0 flex-1 wrap-break-word">
              {formatEntity(entity)}
            </div>
          </CommandItem>
        );
      })}
    </CommandGroup>
  );
}

/**
 * The single entity selector for both merchants and categories. It renders a
 * Popover + Command on desktop and a Drawer on mobile, and deliberately does
 * not own any create/edit/merge dialog: it only surfaces the callbacks so the
 * consumer stays in control of those flows.
 */
export function EntityPicker({
  kind,
  value,
  onChange,
  multiple = false,
  placeholder,
  disabled = false,
  allowCreate = false,
  allowEdit = false,
  allowMerge = false,
  allowClear = false,
  onCreate,
  onEdit,
  onMerge,
  className,
  transactionDetails,
}: EntityPickerProps) {
  const [open, setOpen] = useState(false);
  const mobileTitleRef = useRef<HTMLHeadingElement>(null);
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(pickerPageSize);
  const isMobile = useIsMobile();

  const merchantsQuery = useQuery({
    ...orpc.merchants.getUserMerchants.queryOptions(),
    enabled: kind === "merchant",
  });
  const categoriesQuery = useQuery({
    ...orpc.categories.getUserCategories.queryOptions(),
    enabled: kind === "category",
  });

  const entities = useMemo<PickerEntity[]>(() => {
    if (kind === "merchant") {
      return (merchantsQuery.data ?? []).map((merchant) => ({
        id: merchant.id,
        name: merchant.name,
        parentName: null,
      }));
    }
    return (categoriesQuery.data?.categories ?? []).map((category) => ({
      id: category.id,
      name: category.name,
      parentName: category.parentCategory?.name ?? null,
    }));
  }, [kind, merchantsQuery.data, categoriesQuery.data]);

  const priorityIds = useMemo(() => {
    if (kind !== "merchant" || !transactionDetails) return [];
    return findMerchantsMatchingDetails(
      merchantsQuery.data ?? [],
      transactionDetails,
    ).map((merchant) => merchant.id);
  }, [kind, transactionDetails, merchantsQuery.data]);

  const sortedEntities = useMemo(() => {
    if (priorityIds.length === 0) return entities;
    const priority = new Set(priorityIds);
    return [
      ...entities.filter((entity) => priority.has(entity.id)),
      ...entities.filter((entity) => !priority.has(entity.id)),
    ];
  }, [entities, priorityIds]);

  const selectedIds = useMemo(() => {
    if (multiple) return Array.isArray(value) ? value : [];
    return typeof value === "string" && value ? [value] : [];
  }, [multiple, value]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedEntities = useMemo(
    () => entities.filter((entity) => selectedIdSet.has(entity.id)),
    [entities, selectedIdSet],
  );
  const singleSelected = selectedEntities[0];

  const filteredEntities = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return sortedEntities;
    return sortedEntities.filter((entity) =>
      `${entity.parentName ?? ""} ${entity.name}`.toLowerCase().includes(query),
    );
  }, [sortedEntities, search]);
  const visibleEntities = filteredEntities.slice(0, visibleCount);
  const remaining = filteredEntities.length - visibleEntities.length;
  const showMore = () => setVisibleCount((count) => count + pickerPageSize);
  const changeSearch = (value: string) => {
    setSearch(value);
    setVisibleCount(pickerPageSize);
  };

  const { noun, nounPlural, resolvedPlaceholder, searchPlaceholder } =
    getPickerLabels(kind, multiple, placeholder);

  const close = () => {
    setOpen(false);
    changeSearch("");
  };

  const handleSelect = (id: string) => {
    if (multiple) {
      const next = selectedIdSet.has(id)
        ? selectedIds.filter((selectedId) => selectedId !== id)
        : [...selectedIds, id];
      onChange(next);
      return;
    }
    onChange(id);
    close();
  };

  const actions = buildPickerActions({
    noun,
    allowCreate,
    allowEdit,
    allowMerge,
    allowClear,
    multiple,
    onCreate,
    onEdit,
    onMerge,
    onChange,
    singleSelected,
    firstSelectedEntity: singleSelected,
  });

  const trigger = (
    <EntityPickerTrigger
      multiple={multiple}
      selectedEntities={selectedEntities}
      singleSelected={singleSelected}
      resolvedPlaceholder={resolvedPlaceholder}
      formatEntity={formatPickerEntity}
      className={className}
      disabled={disabled}
      open={open}
    />
  );

  const runAction = (action: PickerAction) => {
    action.onClick();
    close();
  };
  const handleOpenChange = (next: boolean) => {
    if (!next) close();
    else setOpen(true);
  };

  if (isMobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={handleOpenChange}
        direction="bottom"
        shouldScaleBackground={false}
      >
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            mobileTitleRef.current?.focus({ preventScroll: true });
          }}
          solid
          className="flex w-full flex-col rounded-t-xl border-t border-border text-popover-foreground"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <DrawerHeader className="shrink-0 pb-2 pt-3 text-left">
            <DrawerTitle ref={mobileTitleRef} tabIndex={-1} className="text-base">
              Choose {noun}
            </DrawerTitle>
          </DrawerHeader>
          <div className="shrink-0 border-b border-border px-3 pb-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => changeSearch(event.target.value)}
                placeholder={searchPlaceholder}
                className="h-10 pl-9 text-base"
              />
            </div>
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
            style={{ maxHeight: "min(60dvh, 480px)" }}
          >
            {allowCreate && onCreate ? (
              <button
                type="button"
                className="flex w-full items-center gap-2 px-4 py-3 text-left text-base text-primary hover:bg-muted/60 active:bg-muted"
                onClick={runActionCreate(onCreate, close)}
              >
                <PlusIcon className="h-4 w-4 shrink-0" />
                Create new {noun}
              </button>
            ) : null}
            <div className="py-1">
              <EntityPickerMobileList
                filteredEntities={filteredEntities}
                visibleEntities={visibleEntities}
                selectedIdSet={selectedIdSet}
                nounPlural={nounPlural}
                formatEntity={formatPickerEntity}
                onSelect={handleSelect}
              />
            </div>
          </div>
          <EntityPickerShowMore
            remaining={remaining}
            isMobile
            onShowMore={showMore}
          />
          <EntityPickerActionButtons actions={actions} onAction={runAction} />
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {open ? (
        <PopoverContent
          align="start"
          className="flex max-h-[340px] w-[var(--radix-popover-trigger-width)] min-w-[20rem] max-w-[calc(100vw-2rem)] flex-col p-0"
        >
          <Command
            shouldFilter={false}
            className="flex min-h-0 w-full flex-1 flex-col"
          >
            <CommandInput
              placeholder={searchPlaceholder}
              className="h-10 shrink-0 text-base"
              value={search}
              onValueChange={changeSearch}
              autoFocus
            />
            <CommandList className="flex-1 overflow-auto">
              <EntityPickerCommandItems
                allowCreate={allowCreate}
                onCreate={onCreate ? runActionCreate(onCreate, close) : undefined}
                noun={noun}
                filteredEntities={filteredEntities}
                nounPlural={nounPlural}
                visibleEntities={visibleEntities}
                selectedIdSet={selectedIdSet}
                formatEntity={formatPickerEntity}
                onSelect={handleSelect}
              />
            </CommandList>
          </Command>
          <EntityPickerShowMore
            remaining={remaining}
            isMobile={false}
            onShowMore={showMore}
          />
          <EntityPickerActionButtons actions={actions} onAction={runAction} />
        </PopoverContent>
      ) : null}
    </Popover>
  );
}

function runActionCreate(onCreate: () => void, close: () => void) {
  return () => {
    onCreate();
    close();
  };
}
