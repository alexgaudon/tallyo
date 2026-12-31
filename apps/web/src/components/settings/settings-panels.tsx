import { format } from "date-fns";
import { X } from "lucide-react";
import { toast } from "sonner";
import { BuildIdentifier } from "@/components/build-identifier";
import DatePicker from "@/components/date-picker/date-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel } from "@/components/ui/panel";
import { Switch } from "@/components/ui/switch";
import type { getPayCycle } from "@/lib/pay-cycle";

type PayCycle = ReturnType<typeof getPayCycle>;

export function DisplayNamePanel({
  displayName,
  placeholder,
  isPending,
  isUnchanged,
  onDisplayNameChange,
  onSave,
}: {
  displayName: string;
  placeholder: string;
  isPending: boolean;
  isUnchanged: boolean;
  onDisplayNameChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <Panel
      title="Display name"
      description="Choose the name shown across the app. Leave it empty to use your Discord name."
    >
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Input
            type="text"
            value={displayName}
            onChange={(e) => onDisplayNameChange(e.target.value)}
            placeholder={placeholder}
            maxLength={50}
          />
        </div>
        <Button onClick={onSave} size="sm" disabled={isPending || isUnchanged}>
          Save
        </Button>
      </div>
    </Panel>
  );
}

export function PaySchedulePanel({
  payDayId,
  payAnchorDate,
  payCycle,
  isPending,
  onPayAnchorChange,
}: {
  payDayId: string;
  payAnchorDate: string | null;
  payCycle: PayCycle;
  isPending: boolean;
  onPayAnchorChange: (value: string | null) => void;
}) {
  return (
    <Panel
      title="Pay schedule"
      description="Set any pay day, past or future. Tallyo repeats it every two weeks and counts down to the next one on the dashboard."
    >
      <div className="space-y-3">
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor={payDayId} className="text-xs">
              A pay day
            </Label>
            <DatePicker
              id={payDayId}
              value={payAnchorDate}
              disabled={isPending}
              onChange={onPayAnchorChange}
              placeholder="Pick a pay day"
            />
          </div>
          {payAnchorDate ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Clear pay day"
              title="Clear pay day"
              disabled={isPending}
              className="h-10 w-10 shrink-0"
              onClick={() => onPayAnchorChange(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
        {payCycle ? (
          <p className="text-xs text-muted-foreground">
            Next pay day:{" "}
            <span className="font-medium text-foreground">
              {format(payCycle.date, "EEEE, MMM d, y")}
            </span>{" "}
            · {payCycle.countdown}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            No pay day set. Pick one to show the countdown on the dashboard.
          </p>
        )}
      </div>
    </Panel>
  );
}

export function ApiTokenPanel({
  authToken,
  onRegenerate,
  onDelete,
}: {
  authToken: string | null;
  onRegenerate: () => void;
  onDelete: () => Promise<void>;
}) {
  return (
    <Panel
      title="API token"
      description="Your API token for programmatic access. Keep it secure and never share it publicly."
    >
      <div className="space-y-3">
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end">
          <div className="relative flex-1">
            <Input
              type={authToken ? "text" : "password"}
              value={authToken || "•".repeat(79)}
              readOnly
              placeholder="No token generated"
              className="pr-24 font-mono"
            />
            {authToken && (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(authToken);
                  toast.success("API token copied to clipboard");
                }}
                className="absolute right-2 top-1/2 h-8 -translate-y-1/2 text-xs"
              >
                Copy
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              onClick={onRegenerate}
              size="sm"
              variant="destructive"
              className="h-8 text-xs"
            >
              Regenerate
            </Button>
            <Button
              onClick={() => void onDelete()}
              variant="outline"
              size="sm"
              className="h-8 text-xs"
            >
              Delete
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Use in Authorization header:{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
            Bearer YOUR_TOKEN_HERE
          </code>
        </p>
      </div>
    </Panel>
  );
}

export function McpServerPanel({
  mcpEndpointId,
  mcpEndpoint,
  mcpCommand,
}: {
  mcpEndpointId: string;
  mcpEndpoint: string;
  mcpCommand: string;
}) {
  return (
    <Panel
      title="MCP server"
      description="Connect an AI client (Claude Code, Claude Desktop, or any MCP-compatible agent) to your ledger. It uses the same API token as above."
    >
      <div className="space-y-3">
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Label htmlFor={mcpEndpointId} className="text-xs">
              Endpoint
            </Label>
            <Input
              id={mcpEndpointId}
              type="text"
              value={mcpEndpoint}
              readOnly
              className="font-mono"
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(mcpEndpoint);
              toast.success("MCP endpoint copied to clipboard");
            }}
            className="h-8 text-xs"
          >
            Copy endpoint
          </Button>
        </div>
        <div className="relative">
          <pre className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-3 pr-20 font-mono text-xs">
            {`claude mcp add --transport http tallyo ${mcpEndpoint} \\
  --header "Authorization: Bearer <api-token>"`}
          </pre>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(mcpCommand);
              toast.success("MCP command copied to clipboard");
            }}
            className="absolute right-2 top-2 h-8 text-xs"
          >
            Copy
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The MCP server exposes read tools (transactions, categories,
          merchants, dashboard and period comparisons) and write tools (import,
          update, split, delete, and taxonomy management). Every call is scoped
          to your account.
        </p>
      </div>
    </Panel>
  );
}

export function WebhookUrlsPanel({
  webhookUrls,
  newWebhookUrl,
  isPending,
  onNewWebhookUrlChange,
  onAddUrl,
  onRemoveUrl,
}: {
  webhookUrls: string[];
  newWebhookUrl: string;
  isPending: boolean;
  onNewWebhookUrlChange: (value: string) => void;
  onAddUrl: (url: string) => void;
  onRemoveUrl: (url: string) => void;
}) {
  const addUrl = () => onAddUrl(newWebhookUrl);
  return (
    <Panel
      title="Auto-import webhook URLs"
      description="Configure webhook URLs to receive notifications when new transactions are imported."
    >
      <div className="space-y-4">
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              type="url"
              value={newWebhookUrl}
              onChange={(e) => onNewWebhookUrlChange(e.target.value)}
              placeholder="https://example.com/webhook"
              className="font-mono"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addUrl();
                }
              }}
            />
          </div>
          <Button
            onClick={addUrl}
            size="sm"
            disabled={isPending || !newWebhookUrl.trim()}
          >
            Add URL
          </Button>
        </div>
        {webhookUrls.length > 0 && (
          <div className="space-y-2">
            {webhookUrls.map((url: string) => (
              <div
                key={url}
                className="flex items-center gap-2 rounded-lg border border-border p-2"
              >
                <code className="flex-1 break-all text-sm font-mono">
                  {url}
                </code>
                <Button
                  onClick={() => onRemoveUrl(url)}
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 shrink-0 p-0"
                  disabled={isPending}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
        {webhookUrls.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">
            No webhook URLs configured. Add a URL above to get started.
          </p>
        )}
      </div>
    </Panel>
  );
}

export function SettingsTogglePanel({
  title,
  description,
  label,
  htmlFor,
  checked,
  disabled,
  onToggle,
}: {
  title: string;
  description: string;
  label: string;
  htmlFor: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <Panel title={title} description={description}>
      <div className="flex items-center justify-between py-1">
        <Label htmlFor={htmlFor} className="cursor-pointer font-medium">
          {label}
        </Label>
        <Switch
          id={htmlFor}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onToggle}
        />
      </div>
    </Panel>
  );
}

export function BuildInfoPanel() {
  return (
    <Panel
      title="Build information"
      description="Technical details to share with support when reporting an issue."
    >
      <BuildIdentifier />
    </Panel>
  );
}
