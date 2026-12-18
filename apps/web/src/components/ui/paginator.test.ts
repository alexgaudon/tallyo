import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { Paginator } from "@/components/ui/paginator";

describe("Paginator", () => {
  it("labels page navigation and page-size controls", () => {
    const markup = renderToStaticMarkup(
      createElement(Paginator, {
        pagination: { total: 120, page: 2, pageSize: 50, totalPages: 3 },
        onPageChange: () => {},
        onPageSizeChange: () => {},
      }),
    );

    expect(markup).toContain('aria-label="Previous page"');
    expect(markup).toContain('aria-label="Next page"');
    expect(markup.match(/aria-label="Page size"/g)).toHaveLength(2);
    expect(markup).toContain("120 total items");
  });
});
