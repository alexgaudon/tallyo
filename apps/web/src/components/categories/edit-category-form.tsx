import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getEditableParentOptions } from "@/lib/taxonomy";
import { orpc, queryClient } from "@/utils/orpc";
import type { Category } from "../../../../server/src/routers";
import { Switch } from "../ui/switch";
import { IconPicker } from "./icon-picker";

const formSchema = z.object({
  name: z.string().min(1, "Name is required"),
  parentCategoryId: z.string().optional(),
  icon: z.string().optional(),
  treatAsIncome: z.boolean().optional(),
  hideFromInsights: z.boolean().optional(),
});

type FormValues = z.infer<typeof formSchema>;

interface EditCategoryFormProps {
  category: Category;
  callback?: () => void;
}

export function EditCategoryForm({
  category,
  callback,
}: EditCategoryFormProps) {
  const { data } = useQuery(orpc.categories.getUserCategories.queryOptions());

  const form = useForm<FormValues>({
    defaultValues: {
      name: category.name,
      parentCategoryId: category.parentCategory?.id ?? "none",
      icon: category.icon ?? undefined,
      treatAsIncome: category.treatAsIncome,
      hideFromInsights: category.hideFromInsights,
    },
    resolver: zodResolver(formSchema),
  });

  const { mutateAsync: updateCategory } = useMutation(
    orpc.categories.updateCategory.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: orpc.categories.getUserCategories.queryOptions().queryKey,
        });
      },
    }),
  );

  async function onSubmit(values: FormValues) {
    try {
      await updateCategory({
        id: category.id,
        name: values.name,
        ...(values.parentCategoryId &&
          values.parentCategoryId !== "none" && {
            parentCategoryId: values.parentCategoryId,
          }),
        ...(values.parentCategoryId === "none" && {
          parentCategoryId: null,
        }),
        ...(values.icon && { icon: values.icon }),
        ...(values.treatAsIncome !== undefined && {
          treatAsIncome: values.treatAsIncome,
        }),
        ...(values.hideFromInsights !== undefined && {
          hideFromInsights: values.hideFromInsights,
        }),
      });

      toast.success("Category updated");
      callback?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Failed to update category: ${message}`);
      if (/parent|descendant|ancestor|cycle/i.test(message)) {
        form.setError("parentCategoryId", { message });
      }
      console.error("Failed to update category:", error);
    }
  }

  const parentOptions = useMemo(
    () => (data ? getEditableParentOptions(data.categories, category.id) : []),
    [data, category.id],
  );

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-4 space-y-4">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Category name</FormLabel>
              <FormControl>
                <Input
                  placeholder="Enter category name"
                  {...field}
                  autoComplete="off"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="icon"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Icon (optional)</FormLabel>
              <FormControl>
                <IconPicker
                  value={field.value}
                  onValueChange={field.onChange}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="space-y-4">
          <FormField
            control={form.control}
            name="parentCategoryId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Parent category (optional)</FormLabel>
                <Select
                  onValueChange={field.onChange}
                  value={field.value ?? "none"}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a parent category" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {parentOptions.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="treatAsIncome"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Treat as income</FormLabel>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="hideFromInsights"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">
                      Hide from insights
                    </FormLabel>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>
        </div>

        <Button type="submit" className="w-full">
          Update category
        </Button>
      </form>
    </Form>
  );
}
