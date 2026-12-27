import {
  ErrorComponent,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { isBuildLoadError, latestBuildUrl } from "@/lib/build-recovery";

export function AppRouteError({ error }: ErrorComponentProps) {
  if (!isBuildLoadError(error)) return <ErrorComponent error={error} />;

  return (
    <main className="grid min-h-64 place-items-center px-4 py-12">
      <section
        role="alert"
        className="glass-surface max-w-sm space-y-4 rounded-xl p-6 text-foreground"
      >
        <h1 className="text-lg font-semibold">Couldn’t load this page</h1>
        <p className="text-sm text-muted-foreground">
          Tallyo may have been updated, or your connection may have dropped.
          Reload to try again with the latest version.
        </p>
        <Button
          type="button"
          onClick={() =>
            window.location.replace(latestBuildUrl(window.location.href))
          }
        >
          Reload Tallyo
        </Button>
      </section>
    </main>
  );
}
