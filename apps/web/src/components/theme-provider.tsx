import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type Theme = "dark" | "light" | "system";

type ThemeProviderProps = {
  children: ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};

type ThemeProviderState = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
};

const initialState: ThemeProviderState = {
  theme: "system",
  setTheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

// Mirrors the two media-scoped theme-color metas in index.html. The browser
// chrome (iOS status bar tint in installed web apps, Android address bar)
// reads them, so a forced theme must rewrite both.
const THEME_COLORS: Record<"dark" | "light", string> = {
  dark: "#0b0a0c",
  light: "#f4f2ef",
};

function applyThemeColor(theme: Theme) {
  const forced = theme === "dark" || theme === "light" ? theme : null;

  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((meta) => {
      const mode =
        forced ??
        (/dark/.test(meta.getAttribute("media") ?? "") ? "dark" : "light");
      meta.setAttribute("content", THEME_COLORS[mode]);
    });
}

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "vite-ui-theme",
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(() => {
    // Check if theme is already set in localStorage
    const stored = localStorage.getItem(storageKey) as Theme;
    return stored || defaultTheme;
  });

  useEffect(() => {
    const root = window.document.documentElement;

    // The class may already match (the FOUC script in index.html resolved it
    // before first paint), but the theme-color metas start from static HTML,
    // so the chrome sync runs unconditionally.
    applyThemeColor(theme);

    // Only update if the theme has actually changed
    const currentTheme = root.classList.contains("dark")
      ? "dark"
      : root.classList.contains("light")
        ? "light"
        : "system";

    if (currentTheme === theme) return;

    root.classList.remove("light", "dark");

    if (theme === "system") {
      const systemTheme = window.matchMedia("(prefers-color-scheme: dark)")
        .matches
        ? "dark"
        : "light";

      root.classList.add(systemTheme);
      return;
    }

    root.classList.add(theme);
  }, [theme]);

  const setThemeValue = useCallback(
    (theme: Theme) => {
      localStorage.setItem(storageKey, theme);
      setTheme(theme);
    },
    [storageKey],
  );

  const value = useMemo(
    () => ({ theme, setTheme: setThemeValue }),
    [theme, setThemeValue],
  );

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined)
    throw new Error("useTheme must be used within a ThemeProvider");

  return context;
};
