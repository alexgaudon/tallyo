import { describe, expect, it } from "vite-plus/test";
import {
  buildReloadNavigation,
  isBuildLoadError,
  latestBuildUrl,
  recordPreloadError,
  removeBuildReloadParameter,
} from "./build-recovery";

describe("build recovery", () => {
  it("bypasses the cached shell without losing the current view or anchor", () => {
    const current = "https://tallyo.example/reports?q=coffee&page=3#totals";
    const reload = latestBuildUrl(current, 42);

    expect(buildReloadNavigation.test(reload.pathname + reload.search)).toBe(
      true,
    );
    expect(removeBuildReloadParameter(reload)).toBe(true);
    expect(reload.href).toBe(current);
    expect(buildReloadNavigation.test(reload.pathname + reload.search)).toBe(
      false,
    );
    expect(removeBuildReloadParameter(reload)).toBe(false);
  });

  it("treats Vite preload errors as recoverable without swallowing other errors", () => {
    const preload = new Error("Unable to preload CSS");
    const other = new Error("Could not load transactions");
    recordPreloadError(preload);

    expect(isBuildLoadError(preload)).toBe(true);
    expect(isBuildLoadError(other)).toBe(false);
    expect(isBuildLoadError(null)).toBe(false);
  });

  it.each([
    "Failed to fetch dynamically imported module: /assets/reports.js",
    "error loading dynamically imported module: /assets/reports.js",
    "Importing a module script failed.",
  ])("recognizes direct browser failures: %s", (message) => {
    expect(isBuildLoadError(new TypeError(message))).toBe(true);
  });
});
