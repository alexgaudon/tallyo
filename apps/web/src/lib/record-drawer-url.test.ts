import { describe, expect, it } from "vite-plus/test";
import { readRecordParam, withRecordParam } from "@/lib/record-drawer-url";

describe("readRecordParam", () => {
  it("returns null when the parameter is absent, empty, or unusable", () => {
    expect(readRecordParam({}, "transaction")).toBeNull();
    expect(readRecordParam({ transaction: "" }, "transaction")).toBeNull();
    expect(readRecordParam({ transaction: "  " }, "transaction")).toBeNull();
    expect(readRecordParam({ transaction: null }, "transaction")).toBeNull();
    expect(readRecordParam({ transaction: ["a"] }, "transaction")).toBeNull();
    expect(
      readRecordParam({ transaction: Number.NaN }, "transaction"),
    ).toBeNull();
  });

  it("reads string and finite numeric ids", () => {
    expect(readRecordParam({ transaction: "tx_123" }, "transaction")).toBe(
      "tx_123",
    );
    expect(readRecordParam({ transaction: 42 }, "transaction")).toBe("42");
  });
});

describe("withRecordParam", () => {
  it("adds the record without touching existing filters, sort, or pagination", () => {
    const search = {
      review: "unreviewed",
      categories: ["food", "rent"],
      page: 2,
      q: "grocer",
    };
    const next = withRecordParam(search, "transaction", "tx_123");

    expect(next).toEqual({ ...search, transaction: "tx_123" });
    expect(search).not.toHaveProperty("transaction");
  });

  it("closing removes only the record parameter", () => {
    const search = {
      transaction: "tx_123",
      merchants: ["m_1"],
      side: "expense",
      page: 3,
    };
    const next = withRecordParam(search, "transaction", null);

    expect(next).toEqual({ merchants: ["m_1"], side: "expense", page: 3 });
    expect(search.transaction).toBe("tx_123");
  });

  it("treats blank ids as closing", () => {
    const search = { transaction: "tx_123", review: "all" };

    expect(withRecordParam(search, "transaction", "  ")).toEqual({
      review: "all",
    });
    expect(withRecordParam(search, "transaction", "")).toEqual({
      review: "all",
    });
  });
});
