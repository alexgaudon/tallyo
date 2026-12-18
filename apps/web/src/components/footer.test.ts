import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({
      to,
      children,
      ...props
    }: {
      to: string;
      children?: React.ReactNode;
      [key: string]: unknown;
    }) =>
      React.createElement(
        "a",
        { href: to, ...(props as Record<string, unknown>) },
        children,
      ),
  };
});

import Footer from "@/components/footer";

describe("shared footer", () => {
  it("keeps legal links reachable at every breakpoint without build metadata", () => {
    const markup = renderToStaticMarkup(createElement(Footer));

    expect(markup).toContain('data-slot="footer"');
    expect(markup).toContain('aria-label="Legal"');
    expect(markup).toContain('href="/terms"');
    expect(markup).toContain('href="/privacy"');
    expect(markup).toContain("Terms");
    expect(markup).toContain("Privacy Policy");
    expect(markup).not.toContain("Built on");
    expect(markup).not.toMatch(/data-slot="footer"[^>]*class="[^"]*\bhidden\b/);
    expect(markup).not.toMatch(
      /data-slot="footer"[^>]*class="[^"]*\bmd:block\b/,
    );
  });
});
