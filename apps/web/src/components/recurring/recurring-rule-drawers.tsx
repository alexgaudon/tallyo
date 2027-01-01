import { Button } from "@/components/ui/button";
import { RecordDrawer } from "@/components/ui/record-drawer";
import {
  RuleForm,
  type RuleFormPrefill,
  useRuleForm,
} from "@/components/recurring/rule-form";
import type { RecurringRule } from "@/lib/recurring";

export function CreateRecurringRuleDrawer({
  open,
  prefill,
  contentKey,
  onClose,
  onSaved,
}: {
  open: boolean;
  prefill?: RuleFormPrefill;
  contentKey?: string | number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = "recurring-rule-create-form";
  const { form, isPending, isDirty, submit, reset } = useRuleForm({
    mode: "create",
    prefill,
    onSaved,
  });

  return (
    <RecordDrawer
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="New recurring rule"
      description="A forecast template. Rules forecast future occurrences and never create transactions — nothing is added to your transactions."
      size="md"
      dirty={isDirty}
      dirtyTitle="Discard new recurring rule?"
      dirtyDescription="Your unsaved rule draft will be lost. Forecast rules never create transactions."
      discardLabel="Discard draft"
      keepEditingLabel="Keep editing"
      onDiscard={reset}
      contentKey={contentKey}
      footer={(requestClose) => (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={requestClose}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={isPending}
            className="w-full sm:w-auto"
          >
            {isPending ? "Creating..." : "Create rule"}
          </Button>
        </>
      )}
    >
      <RuleForm
        form={form}
        mode="create"
        formId={formId}
        hideSubmit
        isPending={isPending}
        onSubmit={submit}
      />
    </RecordDrawer>
  );
}

export function EditRecurringRuleDrawer({
  open,
  rule,
  contentKey,
  onClose,
  onSaved,
}: {
  open: boolean;
  rule: RecurringRule | null;
  contentKey?: string | number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = `recurring-rule-edit-form-${rule?.id ?? "new"}`;
  const { form, isPending, isDirty, submit, reset } = useRuleForm({
    mode: "edit",
    rule: rule ?? undefined,
    onSaved,
  });

  return (
    <RecordDrawer
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={`Edit ${rule?.name ?? "recurring rule"}`}
      description="Update this forecast template. Changes apply to future occurrences; rules never create transactions."
      size="md"
      dirty={isDirty}
      dirtyTitle="Discard rule changes?"
      dirtyDescription="Your unsaved edits will be lost. Forecast rules never create transactions."
      discardLabel="Discard edits"
      keepEditingLabel="Keep editing"
      onDiscard={reset}
      contentKey={contentKey}
      footer={(requestClose) => (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={requestClose}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={isPending}
            className="w-full sm:w-auto"
          >
            {isPending ? "Saving..." : "Save changes"}
          </Button>
        </>
      )}
    >
      {rule ? (
        <RuleForm
          form={form}
          mode="edit"
          formId={formId}
          hideSubmit
          isPending={isPending}
          onSubmit={submit}
        />
      ) : null}
    </RecordDrawer>
  );
}
