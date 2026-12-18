import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function RowActions({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      data-slot="row-actions"
      className={cn(
        "flex shrink-0 items-center justify-end gap-0.5 lg:gap-1",
        className,
      )}
      {...props}
    />
  );
}

interface RowActionButtonProps
  extends Omit<ComponentProps<typeof Button>, "size" | "variant"> {
  label: string;
  tooltip?: ReactNode;
  tone?: "default" | "positive" | "destructive";
}

/** Icon-only row action with a 44px touch target on compact layouts. */
export function RowActionButton({
  label,
  tooltip,
  tone = "default",
  className,
  children,
  ...props
}: RowActionButtonProps) {
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      className={cn(
        "size-11 rounded-full border border-transparent text-muted-foreground transition-soft hover:border-muted-foreground/30 hover:bg-muted/60 hover:text-foreground active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:size-9",
        tone === "positive" && "text-income hover:text-income",
        tone === "destructive" &&
          "hover:bg-destructive/10 hover:text-destructive",
        className,
      )}
      {...props}
    >
      {children}
    </Button>
  );

  if (!tooltip) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>
        <p>{tooltip}</p>
      </TooltipContent>
    </Tooltip>
  );
}

export interface RowActionMenuItem {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

export interface RowActionMenuGroup {
  label?: string;
  items: RowActionMenuItem[];
}

interface RowActionMenuProps {
  label: string;
  icon: ReactNode;
  groups: RowActionMenuGroup[];
  align?: "start" | "center" | "end";
  triggerClassName?: string;
  contentClassName?: string;
  onCloseAutoFocus?: ComponentProps<typeof DropdownMenuContent>["onCloseAutoFocus"];
}

/**
 * Overflow actions menu built on the shared glass DropdownMenu. Radix owns
 * arrow-key navigation, typeahead, Escape and focus return; the trigger keeps
 * the same touch size as other row actions on compact layouts.
 */
export function RowActionMenu({
  label,
  icon,
  groups,
  align = "end",
  triggerClassName,
  contentClassName,
  onCloseAutoFocus,
}: RowActionMenuProps) {
  const hasItems = groups.some((group) => group.items.length > 0);
  if (!hasItems) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          className={cn(
            "size-11 rounded-full border border-transparent text-muted-foreground transition-soft hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:size-9",
            triggerClassName,
          )}
        >
          {icon}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className={cn("min-w-44", contentClassName)}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {groups.map((group, groupIndex) => (
          <div key={group.label ?? groupIndex}>
            {groupIndex > 0 ? <DropdownMenuSeparator /> : null}
            {group.label ? (
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                {group.label}
              </DropdownMenuLabel>
            ) : null}
            {group.items.map((item) => (
              <DropdownMenuItem
                key={item.id}
                variant={item.destructive ? "destructive" : "default"}
                disabled={item.disabled}
                onSelect={item.onSelect}
                className="min-h-10 gap-2 text-sm lg:min-h-8"
              >
                {item.icon}
                <span className="min-w-0 truncate">{item.label}</span>
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
