import { describe, expect, it, vi } from "vite-plus/test";
import {
  findFirstUnreviewed,
  findNextUnreviewedAfter,
  getReviewDestinationPage,
  resolveNextUnreviewedTarget,
} from "@/lib/transaction-review";

const row = (id: string, reviewed: boolean) => ({ id, reviewed });

describe("findNextUnreviewedAfter", () => {
  it("finds the next unreviewed row in server order", () => {
    const rows = [row("a", true), row("b", false), row("c", false)];

    expect(findNextUnreviewedAfter(rows, "a")).toEqual(rows[1]);
    expect(findNextUnreviewedAfter(rows, "b")).toEqual(rows[2]);
    expect(findNextUnreviewedAfter(rows, "c")).toBeNull();
  });

  it("skips reviewed rows and never wraps or skips past a missing current id", () => {
    const rows = [row("a", false), row("b", true), row("c", false)];

    expect(findNextUnreviewedAfter(rows, "a")).toEqual(rows[2]);
    expect(findNextUnreviewedAfter(rows, "b")).toEqual(rows[2]);
    expect(findNextUnreviewedAfter(rows, "missing")).toBeNull();
    expect(findNextUnreviewedAfter(rows, null)).toEqual(rows[0]);
  });
});

describe("findFirstUnreviewed", () => {
  it("returns the first unreviewed row or null", () => {
    expect(findFirstUnreviewed([row("a", true), row("b", false)])).toEqual(
      row("b", false),
    );
    expect(findFirstUnreviewed([row("a", true)])).toBeNull();
    expect(findFirstUnreviewed([])).toBeNull();
  });
});

describe("resolveNextUnreviewedTarget", () => {
  it("stays on the current page when the next unreviewed row is loaded", async () => {
    const loadPage = vi.fn();
    const target = await resolveNextUnreviewedTarget({
      rows: [row("a", false), row("b", false)],
      currentId: "a",
      page: 2,
      totalPages: 4,
      loadPage,
    });

    expect(target).toEqual({ transactionId: "b", page: 2 });
    expect(loadPage).not.toHaveBeenCalled();
  });

  it("loads the next page and picks its first unreviewed row at a page boundary", async () => {
    const loadPage = vi.fn(async (page: number) =>
      page === 2
        ? [row("c", true), row("d", false), row("e", false)]
        : [row("f", false)],
    );
    const target = await resolveNextUnreviewedTarget({
      rows: [row("a", false), row("b", true)],
      currentId: "b",
      page: 1,
      totalPages: 3,
      loadPage,
    });

    expect(target).toEqual({ transactionId: "d", page: 2 });
    expect(loadPage).toHaveBeenCalledTimes(1);
    expect(loadPage).toHaveBeenCalledWith(2);
  });

  it("returns null after scanning all remaining pages", async () => {
    const loadPage = vi.fn(async () => [row("z", true)]);
    const target = await resolveNextUnreviewedTarget({
      rows: [row("a", false)],
      currentId: "a",
      page: 1,
      totalPages: 3,
      loadPage,
    });

    expect(target).toBeNull();
    expect(loadPage).toHaveBeenCalledTimes(2);
  });
});

describe("getReviewDestinationPage", () => {
  it("keeps the current page after removal from the unreviewed view", () => {
    expect(
      getReviewDestinationPage({
        currentPage: 2,
        targetPage: 3,
        currentRemoved: true,
        reviewState: "unreviewed",
      }),
    ).toBe(2);
  });

  it("preserves the target page when the current row remains in the view", () => {
    expect(
      getReviewDestinationPage({
        currentPage: 1,
        targetPage: 3,
        currentRemoved: false,
        reviewState: "all",
      }),
    ).toBe(3);
    expect(
      getReviewDestinationPage({
        currentPage: 2,
        targetPage: 3,
        currentRemoved: false,
        reviewState: "unreviewed",
      }),
    ).toBe(3);
  });
});
