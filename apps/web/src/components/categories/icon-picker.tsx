import { Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { categoryIcons, getCategoryIcon } from "./category-icons";

interface IconPickerProps {
  value?: string | null;
  onValueChange?: (value: string | null) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export function IconPicker({
  value,
  onValueChange = () => {},
  placeholder = "Select an icon",
  className,
  disabled = false,
}: IconPickerProps) {
  const [open, setOpen] = useState(false);

  const selectedIcon = getCategoryIcon(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          aria-expanded={open}
          className={cn("justify-between", className)}
          disabled={disabled}
        >
          {selectedIcon ? (
            <div className="flex items-center gap-2">
              <selectedIcon.Icon className="h-4 w-4" />
              <span>{selectedIcon.name}</span>
            </div>
          ) : (
            placeholder
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0">
        <Command className="overflow-visible">
          <CommandInput placeholder="Search icons..." />
          <div
            className="max-h-[400px] overflow-y-auto"
            onWheel={(e) => {
              e.stopPropagation();
            }}
          >
            <CommandList className="scroll-py-0">
              <CommandEmpty>No icon found.</CommandEmpty>
              <CommandGroup className="!overflow-visible !p-1">
                {Object.entries(categoryIcons).map(([name, Icon]) => (
                  <CommandItem
                    key={name}
                    value={name}
                    onSelect={() => {
                      onValueChange(name);
                      setOpen(false);
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4" />
                      <span>{name}</span>
                    </div>
                    <Check
                      className={cn(
                        "ml-auto h-4 w-4",
                        selectedIcon?.Icon === Icon
                          ? "opacity-100"
                          : "opacity-0",
                      )}
                    />
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
