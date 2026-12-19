import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({ privacy: false }));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({
    data: { settings: { isPrivacyMode: state.privacy } },
  }),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => {},
}));

import { TransactionStats } from "@/components/dashboard/transaction-stats";

const rows = [
  {
    id: "rent-1",
    amount: -150000,
    date: "2026-12-01",
    transactionDetails: "Rent Payment",
    notes: null,
    merchantName: "Landlord",
    categoryName: "Housing",
    splitGroupId: null,
  },
  {
    id: "rent-2",
    amount: -150000,
    date: "2026-12-01",
    transactionDetails: "Rent Payment",
    notes: null,
    merchantName: "Landlord",
    categoryName: "Housing",
    splitGroupId: null,
  },
] as never;

function stripTags(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("TransactionStats", () => {
  beforeEach(() => {
    state.privacy = false;
  });

  it("formats date-only values without shifting the calendar day", () => {
    const markup = renderToStaticMarkup(
      createElement(TransactionStats, { data: rows }),
    );
    const text = stripTags(markup);
    expect(text).toContain("Dec 1, 2026");
    expect(text).not.toContain("Nov 30, 2026");
  });

  it("keeps legitimately repeated rent rows rather than deduplicating them", () => {
    const markup = renderToStaticMarkup(
      createElement(TransactionStats, { data: rows }),
    );
    const occurrences = stripTags(markup).match(/Rent Payment/g) ?? [];
    expect(occurrences).toHaveLength(2);
    expect(markup).toContain("View all transactions");
  });

  it("masks amounts in privacy mode", () => {
    state.privacy = true;
    const markup = renderToStaticMarkup(
      createElement(TransactionStats, { data: rows }),
    );
    const text = stripTags(markup);
    expect(text).not.toContain("1,500");
    expect(text).toContain("•");
  });
});
