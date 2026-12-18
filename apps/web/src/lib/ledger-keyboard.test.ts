import { describe, expect, it } from "vite-plus/test";
import {
  canUseScopedShortcut,
  getNextRowIndex,
  hasOpenOverlay,
  isEditableTarget,
} from "@/lib/ledger-keyboard";

describe("getNextRowIndex", () => {
  it("moves without wrapping and starts at the appropriate edge", () => {
    expect(getNextRowIndex(-1, 3, 1)).toBe(0);
    expect(getNextRowIndex(-1, 3, -1)).toBe(2);
    expect(getNextRowIndex(0, 3, 1)).toBe(1);
    expect(getNextRowIndex(2, 3, 1)).toBeNull();
    expect(getNextRowIndex(0, 3, -1)).toBeNull();
    expect(getNextRowIndex(0, 0, 1)).toBeNull();
  });
});

describe("scoped shortcut guards", () => {
  it("rejects modified events without touching the DOM", () => {
    expect(canUseScopedShortcut({ metaKey: true, target: null })).toBe(false);
    expect(canUseScopedShortcut({ ctrlKey: true, target: null })).toBe(false);
    expect(canUseScopedShortcut({ altKey: true, target: null })).toBe(false);
    expect(canUseScopedShortcut({ target: null })).toBe(true);
  });

  it("has safe node-environment fallbacks for DOM checks", () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(hasOpenOverlay()).toBe(false);
  });
});
