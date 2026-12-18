import { useCallback, useMemo, useState } from "react";
import {
  reconcileSelection,
  removeSelectedIds,
  toggleAllVisibleSelection,
  toggleSelectedId,
} from "@/lib/ledger-bulk";

const EMPTY_IDS: string[] = [];

interface UseLedgerSelectionOptions {
  /** Stable key for the current server view (filter, page, size, scope). */
  scopeKey: string;
  /** IDs currently rendered on the page. */
  visibleIds: readonly string[];
}

/**
 * Checkbox selection for the visible ledger page. It is deliberately separate
 * from the keyboard-roving active row, and it is reset whenever the view scope
 * changes or a selection action makes rows invisible.
 */
export function useLedgerSelection({
  scopeKey,
  visibleIds,
}: UseLedgerSelectionOptions) {
  const [state, setState] = useState<{ scopeKey: string; ids: string[] }>({
    scopeKey,
    ids: [],
  });

  const scopedIds = state.scopeKey === scopeKey ? state.ids : EMPTY_IDS;
  const selectedIds = useMemo(
    () => reconcileSelection(scopedIds, visibleIds),
    [scopedIds, visibleIds],
  );

  // Reset on view changes and prune rows that disappeared after a refresh.
  // Adjusting state during render avoids a frame with stale selection.
  if (state.scopeKey !== scopeKey || selectedIds.length !== state.ids.length) {
    setState({
      scopeKey,
      ids: state.scopeKey === scopeKey ? selectedIds : [],
    });
  }

  const toggleId = useCallback(
    (id: string) => {
      setState((previous) => {
        const current =
          previous.scopeKey === scopeKey
            ? reconcileSelection(previous.ids, visibleIds)
            : [];
        return { scopeKey, ids: toggleSelectedId(current, id) };
      });
    },
    [scopeKey, visibleIds],
  );

  const toggleAllVisible = useCallback(() => {
    setState((previous) => {
      const current =
        previous.scopeKey === scopeKey
          ? reconcileSelection(previous.ids, visibleIds)
          : [];
      return {
        scopeKey,
        ids: toggleAllVisibleSelection(current, visibleIds),
      };
    });
  }, [scopeKey, visibleIds]);

  const clearSelection = useCallback(() => {
    setState({ scopeKey, ids: [] });
  }, [scopeKey]);

  const removeIds = useCallback(
    (idsToRemove: readonly string[]) => {
      setState((previous) => {
        const current =
          previous.scopeKey === scopeKey
            ? reconcileSelection(previous.ids, visibleIds)
            : [];
        return {
          scopeKey,
          ids: removeSelectedIds(current, idsToRemove),
        };
      });
    },
    [scopeKey, visibleIds],
  );

  return {
    selectedIds,
    selectedSet: useMemo(() => new Set(selectedIds), [selectedIds]),
    toggleId,
    toggleAllVisible,
    clearSelection,
    removeIds,
  };
}
