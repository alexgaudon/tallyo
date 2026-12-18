const NON_EDITABLE_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Whether keyboard input currently belongs to a text-entry or selection field. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined") return false;
  const element =
    target instanceof Element
      ? target
      : typeof document !== "undefined"
        ? document.activeElement
        : null;
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable) return true;
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLSelectElement) return true;
  if (element instanceof HTMLInputElement) {
    return !NON_EDITABLE_INPUT_TYPES.has(element.type);
  }
  const role = element.getAttribute("role");
  return role === "textbox" || role === "searchbox" || role === "combobox";
}

function isVisibleOverlay(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  if (element.getAttribute("data-state") === "closed") return false;
  if (element.getAttribute("aria-hidden") === "true") return false;
  if (element.hidden) return false;
  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return element.getClientRects().length > 0;
}

const OVERLAY_SELECTOR = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[data-slot="popover-content"]',
  '[data-slot="drawer-content"]',
].join(", ");

/**
 * Detect an open modal/menu/picker. The transactions lens is a container for
 * the ledger, not a child overlay, so it doesn't block its own shortcuts. For
 * drawer shortcuts, the record drawer itself and its ancestor lens are allowed
 * while nested dialogs, menus, pickers and confirmations still block.
 */
export function hasOpenOverlay(
  options: { allowRecordDrawer?: boolean } = {},
): boolean {
  if (typeof document === "undefined") return false;
  const recordDrawer = options.allowRecordDrawer
    ? document.querySelector<HTMLElement>('[data-slot="record-drawer-content"]')
    : null;
  const overlays = document.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR);
  for (const overlay of overlays) {
    if (!isVisibleOverlay(overlay)) continue;
    if (overlay.matches('[data-slot="transactions-lens"]')) continue;
    if (
      recordDrawer &&
      (overlay === recordDrawer || overlay.contains(recordDrawer))
    ) {
      continue;
    }
    return true;
  }
  return false;
}

interface ScopedShortcutEvent {
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
}

/** Shared guard for ledger/page keyboard affordances. */
export function canUseScopedShortcut(
  event: ScopedShortcutEvent,
  options: { allowRecordDrawer?: boolean } = {},
): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  if (isEditableTarget(event.target ?? null)) return false;
  if (hasOpenOverlay(options)) return false;
  return true;
}

/** Next row index without wrapping; selecting from nowhere starts at the edge. */
export function getNextRowIndex(
  currentIndex: number,
  rowCount: number,
  direction: 1 | -1,
): number | null {
  if (rowCount <= 0) return null;
  if (currentIndex < 0 || currentIndex >= rowCount) {
    return direction === 1 ? 0 : rowCount - 1;
  }
  const next = currentIndex + direction;
  return next >= 0 && next < rowCount ? next : null;
}
