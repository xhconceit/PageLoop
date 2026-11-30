import { expect, test } from "@playwright/test";

test("应用骨架可以加载", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("PageLoop");
  await expect(page.locator("#root")).toBeAttached();
});
