import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import type { ReactNode } from "react";
import ReactDOM from "react-dom/client";
import { toast } from "sonner";
import { AppRouteError } from "./components/app-route-error";
import Loader from "./components/loader";
import {
  recordPreloadError,
  removeBuildReloadParameter,
} from "./lib/build-recovery";
import { routeTree } from "./routeTree.gen";
import { orpc, queryClient } from "./utils/orpc";
import { registerSW } from "virtual:pwa-register";

const entryUrl = new URL(window.location.href);
const recoveringBuild = removeBuildReloadParameter(entryUrl);
if (recoveringBuild)
  window.history.replaceState(window.history.state, "", entryUrl);

window.addEventListener("vite:preloadError", (event) => {
  // A failed hover preload should only show recovery if the route later fails
  // to render. Leave Vite's rejection intact for the router error boundary.
  recordPreloadError(event.payload);
});

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultPendingComponent: () => <Loader />,
  defaultErrorComponent: AppRouteError,
  context: { orpc, queryClient, auth: null, isAuthenticated: false },
  Wrap: function WrapComponent({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// Service worker registration. `registerType: "prompt"` means a waiting
// worker surfaces through `onNeedRefresh` instead of auto-reloading.
let recoveryDeadline = recoveringBuild ? Date.now() + 15_000 : 0;
let activatingRecoveredBuild = false;
let updateSW: ((reload?: boolean) => Promise<void>) | undefined;
updateSW = registerSW({
  onNeedReload() {
    if (!activatingRecoveredBuild) window.location.reload();
    activatingRecoveredBuild = false;
  },
  onNeedRefresh() {
    activatingRecoveredBuild = Date.now() < recoveryDeadline;
    recoveryDeadline = 0;
    if (activatingRecoveredBuild) {
      // This document already loaded the latest build because the user chose
      // Reload Tallyo. Activate its worker without reloading a second time.
      void updateSW?.();
      return;
    }
    toast.message("A new version is available", {
      description: "Reload to pick up the latest Tallyo build.",
      action: {
        label: "Reload",
        onClick: () => void updateSW?.(true),
      },
    });
  },
  onOfflineReady() {
    // The app shell is cached; no announcement needed for a draft.
  },
});

const rootElement = document.getElementById("app");

if (!rootElement) {
  throw new Error("Root element not found");
}

if (!rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(<RouterProvider router={router} />);
}
