import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import {
  ManagementTable,
  ManagementTableBody,
  ManagementTableFrame,
  ManagementTableHead,
  ManagementTableHeaderCell,
  ManagementTableCell,
  ManagementTableRow,
  ManagementTableState,
} from "@/components/ui/management-table";

function renderTable() {
  return renderToStaticMarkup(
    createElement(
      ManagementTableFrame,
      { "aria-label": "Sample records" } as never,
      createElement(
        ManagementTable,
        null,
        createElement(
          ManagementTableHead,
          null,
          createElement(
            "tr",
            null,
            createElement(ManagementTableHeaderCell, null, "Date"),
            createElement(ManagementTableHeaderCell, null, "Merchant"),
          ),
        ),
        createElement(
          ManagementTableBody,
          null,
          createElement(
            ManagementTableRow,
            { accent: true },
            createElement(
              ManagementTableCell,
              { label: "Date" },
              "Mar 4, 2026",
            ),
            createElement(
              ManagementTableCell,
              { label: "Merchant" },
              "Blue Bottle Coffee",
            ),
          ),
        ),
      ),
    ),
  );
}

describe("management table", () => {
  it("uses its scroll wrapper as the container query root", () => {
    const markup = renderTable();
    const scroll = markup.match(
      /data-slot="management-table-scroll"[^>]*class="([^"]*)"/,
    )?.[1];

    expect(scroll).toContain("@container");
    expect(scroll).toContain("min-w-0");
  });

  it("switches the semantic table layout at the container threshold", () => {
    const markup = renderTable();

    expect(markup).toMatch(
      /data-slot="management-table"[^>]*class="[^"]*@min-\[60rem\]:table\b/,
    );
    expect(markup).toMatch(
      /data-slot="management-table"[^>]*class="[^"]*@min-\[60rem\]:table-fixed\b/,
    );
    expect(markup).toMatch(
      /data-slot="management-table-head"[^>]*class="[^"]*@min-\[60rem\]:table-header-group\b/,
    );
    expect(markup).toMatch(
      /data-slot="management-table-body"[^>]*class="[^"]*@min-\[60rem\]:table-row-group\b/,
    );
    expect(markup).toMatch(
      /data-slot="management-table-row"[^>]*class="[^"]*@min-\[60rem\]:table-row\b/,
    );
    expect(markup).toMatch(
      /data-slot="management-table-cell"[^>]*class="[^"]*@min-\[60rem\]:table-cell\b/,
    );
    expect(markup).toContain("@min-[60rem]:hidden");
  });

  it("moves the accent rail from the record edge to the first cell in table layout", () => {
    const markup = renderTable();

    expect(markup).toMatch(
      /data-slot="management-table-row"[^>]*class="[^"]*border-l-2 border-l-accent\b/,
    );
    expect(markup).toMatch(
      /data-slot="management-table-row"[^>]*class="[^"]*@min-\[60rem\]:\[&amp;&gt;td:first-child\]:border-l-accent\b/,
    );
  });

  it("does not switch layout from viewport breakpoints", () => {
    const markup = renderTable();

    expect(markup).not.toMatch(
      /\blg:(?:table|table-fixed|table-header-group|table-row-group|table-row|table-cell|hidden)\b/,
    );
    expect(markup).not.toMatch(/\blg:border-l-/);
  });
});

describe("management table loading state", () => {
  it("uses neutral skeleton bars shaped for compact records and wide tables", () => {
    const markup = renderToStaticMarkup(
      createElement(ManagementTableState, {
        state: "loading",
        loadingLabel: "Loading records",
        loadingRows: 2,
      }),
    );

    expect(markup).toContain("@container");
    expect(markup).toContain("@min-[60rem]:flex");
    expect(markup).toContain("grid-cols-2");
    expect(markup).not.toContain("bg-accent");
    expect(markup.match(/bg-muted/g)).toHaveLength(16);
  });
});
