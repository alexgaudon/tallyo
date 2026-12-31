import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { PageHeader, pageContentWidth } from "@/components/layout/page-header";
import { ConfirmPassword } from "@/components/settings/confirm-password";
import {
  ApiTokenPanel,
  BuildInfoPanel,
  DisplayNamePanel,
  McpServerPanel,
  PaySchedulePanel,
  SettingsTogglePanel,
  WebhookUrlsPanel,
} from "@/components/settings/settings-panels";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useUpdateSettings } from "@/hooks/use-update-settings";
import { useSession } from "@/lib/auth-client";
import { getPayCycle } from "@/lib/pay-cycle";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_app/settings")({
  component: RouteComponent,
  beforeLoad: async ({ context }) => {
    await context.queryClient.ensureQueryData(
      orpc.settings.getUserSettings.queryOptions(),
    );
  },
  validateSearch: z.object({
    op: z.string().optional(),
  }),
});

interface SettingsSnapshot {
  displayName?: string | null;
  isDevMode?: boolean;
  isPrivacyMode?: boolean;
}

function notifySettingsUpdated(
  newSettings: SettingsSnapshot,
  oldSettings: SettingsSnapshot | undefined,
) {
  const changedSettings: Array<{ name: string; enabled?: boolean }> = [];
  if (newSettings.isDevMode !== oldSettings?.isDevMode) {
    changedSettings.push({
      name: "Developer mode",
      enabled: newSettings.isDevMode,
    });
  }
  if (newSettings.isPrivacyMode !== oldSettings?.isPrivacyMode) {
    changedSettings.push({
      name: "Privacy mode",
      enabled: newSettings.isPrivacyMode,
    });
  }
  if (
    (newSettings.displayName ?? null) !== (oldSettings?.displayName ?? null)
  ) {
    toast.success("Display name updated");
  }
  if (changedSettings.length === 0) return;
  const descriptions = changedSettings.map(
    (setting) =>
      `${setting.name} has been ${setting.enabled ? "enabled" : "disabled"}`,
  );
  toast.success("Settings updated", {
    description: descriptions.join(". "),
    duration: 4000,
  });
}

function RouteComponent() {
  const { data: session } = useSession();

  const devModeId = useId();
  const privacyModeId = useId();
  const mcpEndpointId = useId();
  const payDayId = useId();

  const { data: settingsData } = useQuery(
    orpc.settings.getUserSettings.queryOptions(),
  );
  const savedDisplayName = settingsData?.settings?.displayName ?? "";
  const webhookUrls: string[] = settingsData?.settings?.webhookUrls ?? [];

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [newWebhookUrl, setNewWebhookUrl] = useState("");
  const [displayName, setDisplayName] = useState(savedDisplayName);
  const [payAnchorDate, setPayAnchorDate] = useState<string | null>(
    settingsData?.settings?.payAnchorDate ?? null,
  );
  const [isConfirmPasswordOpen, setIsConfirmPasswordOpen] = useState(false);
  const payCycle = getPayCycle(payAnchorDate ?? "");

  const mcpEndpoint =
    typeof window === "undefined" ? "/mcp" : `${window.location.origin}/mcp`;
  const mcpCommand = `claude mcp add --transport http tallyo ${mcpEndpoint} \\\n  --header "Authorization: Bearer ${authToken ?? "<api-token>"}"`;

  const { mutate: updateSettings, isPending } = useUpdateSettings({
    showRetry: true,
    onSuccess: (newSettings) => {
      notifySettingsUpdated(newSettings, session?.settings);
    },
  });

  const handleAddWebhook = (rawUrl: string) => {
    if (!rawUrl.trim()) return;
    const url = rawUrl.trim();
    try {
      new URL(url);
      if (webhookUrls.includes(url)) {
        toast.error("This URL is already added");
        return;
      }
      updateSettings({ webhookUrls: [...webhookUrls, url] });
      setNewWebhookUrl("");
      toast.success("Webhook URL added");
    } catch {
      toast.error("Please enter a valid URL");
    }
  };

  const handlePayAnchorChange = (value: string | null) => {
    setPayAnchorDate(value);
    updateSettings(
      { payAnchorDate: value },
      {
        onSuccess: () =>
          toast.success(value ? "Pay schedule saved" : "Pay schedule cleared"),
      },
    );
  };

  const handleDeleteToken = async () => {
    try {
      await orpc.settings.deleteAuthToken.call();
      setAuthToken(null);
      toast.success("API token deleted successfully");
    } catch {
      toast.error("Failed to delete API token");
    }
  };

  return (
    <div className="min-h-full">
      <Dialog open={isConfirmPasswordOpen}>
        <DialogContent className="max-w-sm">
          <ConfirmPassword
            onCancel={() => setIsConfirmPasswordOpen(false)}
            onConfirm={(apiKey: string) => {
              setIsConfirmPasswordOpen(false);
              setAuthToken(apiKey);
            }}
          />
        </DialogContent>
      </Dialog>

      <PageHeader title="Settings" />

      <div
        className={cn(pageContentWidth, "space-y-4 py-5 sm:space-y-6 sm:py-6")}
      >
        <DisplayNamePanel
          displayName={displayName}
          placeholder={session?.user?.name ?? "Your name"}
          isPending={isPending}
          isUnchanged={displayName.trim() === savedDisplayName}
          onDisplayNameChange={setDisplayName}
          onSave={() => updateSettings({ displayName: displayName.trim() })}
        />

        <PaySchedulePanel
          payDayId={payDayId}
          payAnchorDate={payAnchorDate}
          payCycle={payCycle}
          isPending={isPending}
          onPayAnchorChange={handlePayAnchorChange}
        />

        <ApiTokenPanel
          authToken={authToken}
          onRegenerate={() => setIsConfirmPasswordOpen(true)}
          onDelete={handleDeleteToken}
        />

        <McpServerPanel
          mcpEndpointId={mcpEndpointId}
          mcpEndpoint={mcpEndpoint}
          mcpCommand={mcpCommand}
        />

        <WebhookUrlsPanel
          webhookUrls={webhookUrls}
          newWebhookUrl={newWebhookUrl}
          isPending={isPending}
          onNewWebhookUrlChange={setNewWebhookUrl}
          onAddUrl={handleAddWebhook}
          onRemoveUrl={(url) => {
            updateSettings({
              webhookUrls: webhookUrls.filter((item) => item !== url),
            });
            toast.success("Webhook URL removed");
          }}
        />

        <SettingsTogglePanel
          title="Developer mode"
          description="Enable additional developer tools and debugging options."
          label="Enable developer mode"
          htmlFor={devModeId}
          checked={session?.settings?.isDevMode ?? false}
          disabled={isPending}
          onToggle={() =>
            updateSettings({
              isDevMode: !(session?.settings?.isDevMode ?? false),
            })
          }
        />

        <SettingsTogglePanel
          title="Privacy mode"
          description="Hide sensitive information and transaction details from view."
          label="Enable privacy mode"
          htmlFor={privacyModeId}
          checked={session?.settings?.isPrivacyMode ?? false}
          disabled={isPending}
          onToggle={() =>
            updateSettings({
              isPrivacyMode: !(session?.settings?.isPrivacyMode ?? false),
            })
          }
        />

        <BuildInfoPanel />
      </div>
    </div>
  );
}
