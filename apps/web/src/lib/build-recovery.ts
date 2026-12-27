const reloadParameter = "_tallyo_reload";
const preloadErrors = new WeakSet<object>();

// Workbox checks the path and query together when matching navigations.
export const buildReloadNavigation = new RegExp(`[?&]${reloadParameter}=`);

export function latestBuildUrl(href: string, timestamp = Date.now()) {
  const url = new URL(href);
  url.searchParams.set(reloadParameter, String(timestamp));
  return url;
}

export function removeBuildReloadParameter(url: URL): boolean {
  if (!url.searchParams.has(reloadParameter)) return false;
  url.searchParams.delete(reloadParameter);
  return true;
}

export function recordPreloadError(error: unknown) {
  if (typeof error === "object" && error !== null) preloadErrors.add(error);
}

export function isBuildLoadError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if (preloadErrors.has(error)) return true;
  // Some browsers report the import failure directly, without a Vite event.
  return (
    "message" in error &&
    typeof error.message === "string" &&
    /^(Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed)/i.test(
      error.message,
    )
  );
}
