import { describe, expect, it } from "vite-plus/test";
import { categoryIcons, getCategoryIcon } from "./category-icons";

describe("getCategoryIcon", () => {
  it("resolves all picker values as saved", () => {
    for (const [name, Icon] of Object.entries(categoryIcons)) {
      expect(getCategoryIcon(name)).toEqual({ name, Icon });
    }
  });

  it("supports legacy values without changing the stored name", () => {
    expect(getCategoryIcon("shopping-cart")?.Icon).toBe(
      categoryIcons.ShoppingCart,
    );
    expect(getCategoryIcon("ShoppingCartIcon")?.Icon).toBe(
      categoryIcons.ShoppingCart,
    );
    expect(getCategoryIcon("gamepad-2")?.Icon).toBe(categoryIcons.Gamepad);
    expect(getCategoryIcon("shopping-bag")?.name).toBe("ShoppingBag");
    expect(getCategoryIcon("utensils")?.name).toBe("Utensils");
    expect(getCategoryIcon("zap")?.name).toBe("Zap");
  });

  it("uses the caller's fallback for missing or unknown names", () => {
    expect(getCategoryIcon(null)).toBeUndefined();
    expect(getCategoryIcon("no-such-icon")).toBeUndefined();
  });
});
