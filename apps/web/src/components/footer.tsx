import { Link } from "@tanstack/react-router";
import { pageContentWidth } from "@/components/layout/page-header";
import { cn } from "@/lib/utils";

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      data-slot="footer"
      className="border-t border-border/60 bg-background"
    >
      <div
        className={cn(
          pageContentWidth,
          "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-xs text-muted-foreground sm:py-4",
        )}
      >
        <span className="inline-flex min-h-11 items-center font-medium text-foreground sm:min-h-0">
          © {currentYear} Tallyo
        </span>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-4">
          <Link
            to="/terms"
            className="inline-flex min-h-11 items-center rounded-md transition-soft hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-8"
          >
            Terms
          </Link>
          <Link
            to="/privacy"
            className="inline-flex min-h-11 items-center rounded-md transition-soft hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-8"
          >
            Privacy Policy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
