import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { EntityPicker } from "@/components/ui/entity-picker";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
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
import {
  CADENCE_PRESETS,
  cadenceValue,
  type RecurringRule,
} from "@/lib/recurring";
import { cn } from "@/lib/utils";
import { orpc, queryClient } from "@/utils/orpc";

const formSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  amount: z
    .string()
    .min(1, "Amount is required")
    .refine((val) => {
      const num = Number.parseFloat(val);
      return !Number.isNaN(num) && num > 0;
    }, "Amount must be a positive number"),
  isIncome: z.boolean(),
  cadence: z.string().min(1, "Choose how often it repeats"),
  anchorDate: z.string().min(1, "Pick a known occurrence date"),
  merchantId: z.string().optional(),
  categoryId: z.string().optional(),
  isAmountEstimated: z.boolean(),
  isActive: z.boolean(),
});

type FormValues = z.infer<typeof formSchema>;

export interface RuleFormPrefill {
  name?: string;
  /** Dollars, unsigned; the side comes from `isIncome`. */
  amount?: string;
  isIncome?: boolean;
  cadence?: string;
  anchorDate?: string;
  merchantId?: string;
  categoryId?: string;
}

function toFormValues(prefill?: RuleFormPrefill): FormValues {
  return {
    name: prefill?.name ?? "",
    amount: prefill?.amount ?? "",
    isIncome: prefill?.isIncome ?? false,
    cadence: prefill?.cadence ?? "monthly:1",
    anchorDate: prefill?.anchorDate ?? format(new Date(), "yyyy-MM-dd"),
    merchantId: prefill?.merchantId || undefined,
    categoryId: prefill?.categoryId || undefined,
    isAmountEstimated: false,
    isActive: true,
  };
}

function ruleToFormValues(rule: RecurringRule): FormValues {
  return {
    name: rule.name,
    amount: String(Math.abs(rule.amount) / 100),
    isIncome: rule.amount > 0,
    cadence: cadenceValue(rule.unit, rule.interval),
    anchorDate: rule.anchorDate,
    merchantId: rule.merchantId ?? undefined,
    categoryId: rule.categoryId ?? undefined,
    isAmountEstimated: rule.isAmountEstimated,
    isActive: rule.isActive,
  };
}

function invalidateRecurring() {
  queryClient.invalidateQueries({
    queryKey: orpc.recurring.list.queryOptions().queryKey,
  });
  queryClient.invalidateQueries({
    queryKey: orpc.recurring.upcoming.queryOptions().queryKey,
  });
  queryClient.invalidateQueries({
    queryKey: orpc.recurring.overview.queryOptions().queryKey,
  });
  queryClient.invalidateQueries({
    queryKey: orpc.dashboard.getCanvasOverview.queryOptions().queryKey,
  });
}

/**
 * Create/update form for recurring rules. One component for both modes so the
 * fields never drift; `mode` picks the mutation and button copy.
 */
export function RuleForm({
  mode,
  rule,
  prefill,
  callback,
  formId,
  hideSubmit = false,
  onDirtyChange,
  onPendingChange,
}: {
  mode: "create" | "edit";
  rule?: RecurringRule;
  prefill?: RuleFormPrefill;
  callback?: () => void;
  /** Optional id so a shared drawer footer can submit the form. */
  formId?: string;
  /** Hide the inline submit button when the drawer owns the footer actions. */
  hideSubmit?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const form = useForm<FormValues>({
    defaultValues:
      mode === "edit" && rule ? ruleToFormValues(rule) : toFormValues(prefill),
    resolver: zodResolver(formSchema),
  });

  const { mutateAsync: createRule, isPending: isCreating } = useMutation(
    orpc.recurring.create.mutationOptions({}),
  );
  const { mutateAsync: updateRule, isPending: isUpdating } = useMutation(
    orpc.recurring.update.mutationOptions({}),
  );
  const isPending = isCreating || isUpdating;
  const isDirty = form.formState.isDirty;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    onPendingChange?.(isPending);
  }, [isPending, onPendingChange]);

  const isIncome = form.watch("isIncome");
  const cadence = form.watch("cadence");

  async function onSubmit(values: FormValues) {
    const [unit, intervalRaw] = cadence.split(":");
    const interval = Number.parseInt(intervalRaw, 10) || 1;
    // Dollars → signed cents, matching the transaction convention.
    const amountInCents = Math.round(Number.parseFloat(values.amount) * 100);
    const amount = values.isIncome ? amountInCents : -amountInCents;

    try {
      if (mode === "edit" && rule) {
        await updateRule({
          id: rule.id,
          name: values.name,
          amount,
          merchantId: values.merchantId ?? null,
          categoryId: values.categoryId ?? null,
          unit: unit as RecurringRule["unit"],
          interval,
          anchorDate: values.anchorDate,
          isAmountEstimated: values.isAmountEstimated,
          isActive: values.isActive,
        });
        toast.success("Recurring rule updated");
      } else {
        await createRule({
          name: values.name,
          amount,
          merchantId: values.merchantId ?? null,
          categoryId: values.categoryId ?? null,
          unit: unit as RecurringRule["unit"],
          interval,
          anchorDate: values.anchorDate,
          isAmountEstimated: values.isAmountEstimated,
          isActive: values.isActive,
        });
        toast.success("Recurring rule created");
      }
      invalidateRecurring();
      callback?.();
    } catch (error) {
      console.error("Failed to save recurring rule:", error);
      toast.error("Failed to save the recurring rule");
    }
  }

  return (
    <Form {...form}>
      <form
        id={formId}
        onSubmit={form.handleSubmit(onSubmit)}
        className="w-full space-y-4"
      >
        {/* Expense/Income picker */}
        <div className="flex mb-2">
          <button
            type="button"
            className={cn(
              "flex-1 rounded-full border py-2 font-medium transition-colors",
              !isIncome
                ? "border-primary bg-muted"
                : "border-transparent bg-transparent hover:bg-muted",
            )}
            onClick={() =>
              form.setValue("isIncome", false, { shouldDirty: true })
            }
            tabIndex={0}
            aria-pressed={!isIncome}
          >
            Expense
          </button>
          <button
            type="button"
            className={cn(
              "ml-2 flex-1 rounded-full border py-2 font-medium transition-colors",
              isIncome
                ? "border-primary bg-muted"
                : "border-transparent bg-transparent hover:bg-muted",
            )}
            onClick={() =>
              form.setValue("isIncome", true, { shouldDirty: true })
            }
            tabIndex={0}
            aria-pressed={isIncome}
          >
            Income
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Name</FormLabel>
                <FormControl>
                  <Input placeholder="Rent" {...field} className="w-full" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="amount"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{isIncome ? "Income" : "Expense"} amount</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="1400.00"
                    {...field}
                    className="w-full"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="cadence"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Repeats</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose a cadence" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {CADENCE_PRESETS.map((preset) => (
                      <SelectItem key={preset.value} value={preset.value}>
                        {preset.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="anchorDate"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Last known date</FormLabel>
                <FormControl>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className="w-full justify-between font-normal"
                      >
                        {field.value
                          ? format(parseISO(field.value), "PPP")
                          : "Select date"}
                        <CalendarIcon className="h-4 w-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={
                          field.value ? parseISO(field.value) : undefined
                        }
                        onSelect={(date) => {
                          field.onChange(
                            date ? format(date, "yyyy-MM-dd") : "",
                          );
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="merchantId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Merchant (optional)</FormLabel>
                <FormControl>
                  <EntityPickerWrapper
                    kind="merchant"
                    value={field.value}
                    onChange={field.onChange}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="categoryId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Category (optional)</FormLabel>
                <FormControl>
                  <EntityPickerWrapper
                    kind="category"
                    value={field.value}
                    onChange={field.onChange}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="isAmountEstimated"
          render={({ field }) => (
            <FormItem>
              <label className="flex cursor-pointer items-center gap-2 text-sm font-normal">
                <input
                  type="checkbox"
                  checked={field.value}
                  onChange={field.onChange}
                  className="size-4 accent-primary"
                />
                Amount varies (show as an estimate)
              </label>
              <FormMessage />
            </FormItem>
          )}
        />

        {mode === "edit" ? (
          <FormField
            control={form.control}
            name="isActive"
            render={({ field }) => (
              <FormItem>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-normal">
                  <input
                    type="checkbox"
                    checked={field.value}
                    onChange={field.onChange}
                    className="size-4 accent-primary"
                  />
                  Active (paused rules are hidden from forecasts)
                </label>
                <FormMessage />
              </FormItem>
            )}
          />
        ) : null}

        {hideSubmit ? null : (
          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending
              ? "Saving..."
              : mode === "edit"
                ? "Save changes"
                : "Create rule"}
          </Button>
        )}
      </form>
    </Form>
  );
}

/**
 * EntityPicker inside react-hook-form: converts the picker's `null` clears to
 * the form's `undefined` so optional ids stay absent rather than null-ish.
 */
function EntityPickerWrapper({
  kind,
  value,
  onChange,
}: {
  kind: "merchant" | "category";
  value?: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <EntityPicker
      kind={kind}
      value={value ?? null}
      onChange={(next) => onChange((next as string | null) ?? undefined)}
      placeholder={
        kind === "merchant" ? "Select merchant..." : "Select category..."
      }
      className="w-full"
      allowClear
    />
  );
}
