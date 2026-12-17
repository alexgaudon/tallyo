import { useEffect, useState } from "react";

/**
 * Whether the page is scrolled far enough to collapse the sticky page
 * header. Hysteresis keeps the value from flickering while the scroll
 * position idles between the two offsets.
 *
 * The listener is passive and the state only flips when an offset is
 * crossed, so this is cheap enough to drive class toggles directly.
 */
export function useScrolled(
  /** Attach the scroll listener only when true (desktop-only feature). */
  enabled: boolean,
  /** Scroll offset (px) past which the value flips to true. */
  collapse = 24,
  /** Scroll offset (px) below which it flips back to false. */
  expand = 8,
): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setScrolled(false);
      return;
    }

    const sync = () => {
      const y = window.scrollY;
      setScrolled((prev) => {
        if (prev) return y > expand ? prev : false;
        return y > collapse ? true : prev;
      });
    };

    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, [enabled, collapse, expand]);

  return scrolled;
}
