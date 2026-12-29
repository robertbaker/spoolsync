import { expect, test } from "@playwright/test";

test("website workshop accepts exact weights and custom filament prices", async ({ page }) => {
  await page.goto("/");

  const gross = page.getByRole("spinbutton", { name: "Exact scale reading in grams" });
  await gross.fill("812");
  await expect(page.locator("#net-filament")).toHaveText("562");
  await expect(page.getByRole("slider", { name: /scale reading/i })).toHaveValue("812");
  await gross.fill("100");
  await expect(page.locator("#formula-text")).toContainText("below");
  await gross.blur();
  await page.getByRole("spinbutton", { name: "Measured empty-spool weight (g)" }).fill("175");
  await expect(page.getByRole("radio", { name: "Custom" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#formula-text")).toContainText("175g empty-spool");

  const price = page.getByRole("spinbutton", { name: /filament price per kg/i });
  await price.fill("30");
  await expect(page.locator("#out-print-cost")).toHaveText("2.85");
  await page.getByRole("radio", { name: /PETG/ }).click();
  await expect(price).toHaveValue("21.99");
  await price.fill("0");
  await expect(page.locator("#out-print-cost")).toHaveText("0.00");
});
