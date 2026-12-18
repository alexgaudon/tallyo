import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: null }),
}));

import DateRangePicker from "@/components/date-picker/date-range-picker";

describe("DateRangePicker", () => {
  it("labels month navigation and range popover controls", () => {
    const markup = renderToStaticMarkup(
      createElement(DateRangePicker, {
        value: {
          from: new Date(2026, 11, 1),
          to: new Date(2026, 11, 18),
        },
        onRangeChange: () => {},
      }),
    );

    expect(markup).toContain('aria-label="Previous month"');
    expect(markup).toContain('aria-label="Next month"');
    expect(markup).toContain("Dec 01, 2026 - Dec 18, 2026");
  });
});
