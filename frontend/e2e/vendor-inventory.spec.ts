import { expect, test } from "@playwright/test";

for (const mobile of [false, true]) {
  test(`buyers find an unmatched item and inspect vendor fields on ${mobile ? "mobile" : "desktop"}`, async ({ page }) => {
    await page.setViewportSize(mobile ? { width: 375, height: 812 } : { width: 1366, height: 900 });
    await page.addInitScript(() => localStorage.setItem("prms.token", "test-credential"));
    await page.route("**/api/v1/**", async route => {
      const url = new URL(route.request().url());
      const path = url.pathname.replace("/api/v1", "");
      const offer = {
        id: "offer", vendor_name: "Sample vendor", vendor_code: "SV", description: "Fragrance 2.5 oz",
        upc: "00012345", item_code: "0019", catalog_item_number: null, unit_cost: "51", currency: "USD",
        price_basis: "each", quantity: null, reported_quantity: "12+", quantity_unit: "each", availability: "AVAILABLE",
        needs_review: false, received_at: "2026-11-20T15:00:00Z", source: "Warehouse A", filename: "stock.xlsx",
        row_number: 2, job_id: "job",
      };
      if (path === "/auth/config") return route.fulfill({ json: { mode: "dev" } });
      if (path === "/auth/me") return route.fulfill({ json: {
        user_id: "user", organization_id: "org", email: "viewer@example.test", display_name: "Viewer", roles: ["VIEWER"],
      } });
      if (path === "/health") return route.fulfill({ json: { status: "ok", dependencies: [] } });
      if (path === "/vendors") return route.fulfill({ json: { items: [{ id: "sv", name: "Sample vendor" }], total: 1 } });
      if (path === "/vendor-inventory/offer/source") return route.fulfill({ json: { columns: [
        { name: "Vendor note", value: "Original source value" },
      ] } });
      const missing = url.searchParams.get("q") === "missing";
      return route.fulfill({ json: { items: missing ? [] : [offer], total: missing ? 0 : 1, page: 1, page_size: 25 } });
    });
    await page.goto("/vendor-inventory");
    if (mobile) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await expect(page.getByRole("link", { name: "Vendor inventory", exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeFocused();
    }
    const input = page.getByRole("searchbox", { name: "Find an item" });
    await input.fill("0019");
    await page.getByLabel("Vendor", { exact: true }).selectOption("sv");
    await input.press("Enter");
    await expect(page).toHaveURL(/q=0019&vendor=sv/);
    await expect(page.getByText(/USD\s*51\.00/)).toBeVisible();
    await expect(page.getByText("12+ units", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Fragrance 2.5 oz" }).click();
    await expect(page.getByText("Original source value")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await input.fill("missing");
    await input.press("Enter");
    await expect(page.getByText("No matching items")).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(input).toHaveValue("");
    await expect(page.getByRole("button", { name: "Fragrance 2.5 oz" })).toBeVisible();
  });
}
