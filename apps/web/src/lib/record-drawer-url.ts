/**
 * Pure URL-search helpers for a record drawer whose open state is owned by a
 * single search parameter (for example `?transaction=<id>`).
 *
 * Keeping these helpers free of React/router imports makes the preservation
 * rules easy to test: opening a record only adds its parameter, and closing it
 * only removes that parameter. Every other filter, page, and sort survives.
 */

export type RecordDrawerSearch = Record<string, unknown>;

/** Read the selected record id, treating empty/absent values as closed. */
export function readRecordParam(
  search: RecordDrawerSearch,
  param: string,
): string | null {
  const value = search[param];
  if (typeof value === "string" && value.trim().length > 0) return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

/**
 * Return a copy of `search` with `param` set to `recordId`, or removed when
 * `recordId` is null/empty. The input object is never mutated.
 */
export function withRecordParam<T extends RecordDrawerSearch>(
  search: T,
  param: string,
  recordId: string | null | undefined,
): T {
  const next: RecordDrawerSearch = { ...search };
  if (typeof recordId === "string" && recordId.trim().length > 0) {
    next[param] = recordId;
  } else {
    delete next[param];
  }
  return next as T;
}
