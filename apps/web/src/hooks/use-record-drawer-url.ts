import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import {
  readRecordParam,
  type RecordDrawerSearch,
  withRecordParam,
} from "@/lib/record-drawer-url";

export interface UseRecordDrawerUrlOptions {
  /** The search parameter that stores the selected record id. */
  param: string;
  /**
   * Optional custom parser for routes that encode the id differently. Return
   * null when the parameter should be treated as closed.
   */
  parse?: (value: unknown) => string | null;
}

export interface UseRecordDrawerUrlResult {
  open: boolean;
  recordId: string | null;
  /**
   * Show a record by pushing a history entry (or replacing it). The current
   * search — filters, sort, page, other UI params — is preserved.
   */
  openRecord: (recordId: string, options?: { replace?: boolean }) => void;
  /**
   * Dismiss the drawer by removing only its parameter. Defaults to replace so
   * clicking Close does not leave a shadow history entry that reopens it on
   * Back; browser Back still closes a drawer that was opened from a row.
   *
   * Pass `ignoreBlocker` only for an authorized post-save dismiss (the draft
   * was just committed); normal Cancel/Escape paths must leave the dirty
   * navigation blocker armed.
   */
  closeRecord: (options?: {
    replace?: boolean;
    ignoreBlocker?: boolean;
  }) => void;
  /**
   * Adapter for `RecordDrawer`'s controlled `onOpenChange`. Opening is always
   * driven by `openRecord` because a drawer needs a selected record.
   */
  onOpenChange: (open: boolean) => void;
}

/**
 * URL-owned open/close for a record drawer. The search parameter is the only
 * source of truth, so deep links, Back/Forward, and reopening a record preserve
 * the surrounding ledger context.
 */
export function useRecordDrawerUrl({
  param,
  parse,
}: UseRecordDrawerUrlOptions): UseRecordDrawerUrlResult {
  const navigate = useNavigate();
  const location = useLocation();
  const search = useSearch({ strict: false }) as RecordDrawerSearch;

  const recordId = useMemo(
    () => (parse ? parse(search[param]) : readRecordParam(search, param)),
    [parse, param, search],
  );

  const update = useCallback(
    (
      nextId: string | null,
      options: { replace?: boolean; ignoreBlocker?: boolean },
    ) => {
      void navigate({
        to: location.pathname,
        search: (prev: RecordDrawerSearch) =>
          withRecordParam(prev, param, nextId),
        replace: options.replace ?? false,
        resetScroll: false,
        ...(options.ignoreBlocker ? { ignoreBlocker: true } : {}),
      } as never);
    },
    [location.pathname, navigate, param],
  );

  const openRecord = useCallback(
    (nextId: string, options?: { replace?: boolean }) => {
      update(nextId, { replace: options?.replace ?? false });
    },
    [update],
  );

  const closeRecord = useCallback(
    (options?: { replace?: boolean; ignoreBlocker?: boolean }) => {
      update(null, {
        replace: options?.replace ?? true,
        ignoreBlocker: options?.ignoreBlocker,
      });
    },
    [update],
  );

  const onOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) closeRecord();
    },
    [closeRecord],
  );

  return {
    open: recordId !== null,
    recordId,
    openRecord,
    closeRecord,
    onOpenChange,
  };
}
