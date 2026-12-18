import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({
  session: null as { settings?: { isPrivacyMode?: boolean } } | null,
  overviewData: null as unknown,
  upcomingData: null as unknown,
}));

vi.mock("@/utils/orpc", () => ({
  orpc: {
    recurring: {
      overview: {
        queryOptions: () => ({ queryKey: ["recurring", "overview"] }),
      },
      upcoming: {
        queryOptions: ({ input }: { input?: { days?: number } } = {}) => ({
          queryKey: ["recurring", "upcoming", input?.days],
        }),
      },
    },
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: unknown[] }) => ({
    data:
      options.queryKey?.[1] === "overview"
        ? state.overviewData
        : state.upcomingData,
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: (props: { to?: string; search?: unknown; children?: any }) =>
      React.createElement(
        "a",
        {
          "data-to": props.to,
          "data-search": JSON.stringify(props.search ?? null),
          href: "#",
        },
        props.children,
      ),
  };
});

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: state.session }),
}));

import { RecurringMonthlyOverview } from "@/components/recurring/recurring-forecast";

function overviewData(overrides: Record<string, unknown> = {}) {
  return {
    activeRuleCount: 3,
    windowMonths: 12,
    monthlyEquivalent: {
      income: 123456,
      outgoing: 50000,
      net: 73456,
      estimated: true,
    },
    ...overrides,
  };
}

beforeEach(() => {
  state.session = null;
  state.overviewData = overviewData();
});

describe("RecurringMonthlyOverview", () => {
  it("shows active rule count and monthly equivalents separately from the selected-date forecast", () => {
    const markup = renderToStaticMarkup(
      createElement(RecurringMonthlyOverview),
    );

    expect(markup).toContain("3 active rules");
    expect(markup).toContain("$1,234.56");
    expect(markup).toContain("$500.00");
    expect(markup).toContain("$734.56");
    expect(markup).toContain("Includes estimates");
    expect(markup).toContain("next 12 months");
    expect(markup).toContain("26/12");
    expect(markup).toContain("paused and ended rules");
  });

  it("omits the estimate flag when no contributing rule is estimated", () => {
    state.overviewData = overviewData({
      monthlyEquivalent: {
        income: 1000,
        outgoing: 0,
        net: 1000,
        estimated: false,
      },
    });

    const markup = renderToStaticMarkup(
      createElement(RecurringMonthlyOverview),
    );

    expect(markup).not.toContain("Includes estimates");
    expect(markup).not.toContain("≈");
  });

  it("masks monthly-equivalent totals in privacy mode", () => {
    state.session = { settings: { isPrivacyMode: true } };

    const markup = renderToStaticMarkup(
      createElement(RecurringMonthlyOverview),
    );

    expect(markup).toContain("$•,•••.••");
    expect(markup).not.toContain("1,234.56");
    expect(markup).not.toContain("734.56");
    expect(markup).not.toContain("500.00");
  });
});
