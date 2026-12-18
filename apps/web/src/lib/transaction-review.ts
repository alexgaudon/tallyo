export type ReviewState = "all" | "reviewed" | "unreviewed";

export interface ReviewNavigationTarget {
  transactionId: string;
  page: number;
}

export function findFirstUnreviewed<T extends { reviewed: boolean }>(
  transactions: readonly T[],
): T | null {
  return transactions.find((transaction) => !transaction.reviewed) ?? null;
}

/**
 * Find the next unreviewed row after the current one in the ledger's existing
 * server order. Returns null when the current row isn't on this page or when
 * there is nothing unreviewed after it, so callers never wrap or skip forward.
 */
export function findNextUnreviewedAfter<
  T extends { id: string; reviewed: boolean },
>(transactions: readonly T[], currentId: string | null): T | null {
  if (!currentId) return findFirstUnreviewed(transactions);
  const currentIndex = transactions.findIndex(
    (transaction) => transaction.id === currentId,
  );
  if (currentIndex === -1) return null;
  return findFirstUnreviewed(transactions.slice(currentIndex + 1));
}

/**
 * Resolve the next unreviewed target across page boundaries using the existing
 * paginated query. Loading pages before the review mutation avoids skipping the
 * first row of the next page when an optimistic removal shifts offsets.
 */
export async function resolveNextUnreviewedTarget<
  T extends { id: string; reviewed: boolean },
>({
  rows,
  currentId,
  page,
  totalPages,
  loadPage,
}: {
  rows: readonly T[];
  currentId: string;
  page: number;
  totalPages: number;
  loadPage: (page: number) => Promise<readonly T[]>;
}): Promise<ReviewNavigationTarget | null> {
  const samePage = findNextUnreviewedAfter(rows, currentId);
  if (samePage) {
    return { transactionId: samePage.id, page };
  }

  for (let nextPage = page + 1; nextPage <= totalPages; nextPage++) {
    const nextRows = await loadPage(nextPage);
    const found = findFirstUnreviewed(nextRows);
    if (found) {
      return { transactionId: found.id, page: nextPage };
    }
  }

  return null;
}

/**
 * Where the target lives after the current row is reviewed. In the unreviewed
 * view the reviewed row disappears, shifting the next page's first row onto
 * the current page, so the target page stays put. In mixed views the current
 * row remains and the target keeps its page.
 */
export function getReviewDestinationPage({
  currentPage,
  targetPage,
  currentRemoved,
  reviewState,
}: {
  currentPage: number;
  targetPage: number;
  currentRemoved: boolean;
  reviewState: ReviewState;
}): number {
  if (currentRemoved && reviewState === "unreviewed") return currentPage;
  return targetPage;
}
