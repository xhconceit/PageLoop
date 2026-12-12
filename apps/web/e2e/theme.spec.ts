import { expect, test } from "@playwright/test";

test("用键盘切换主题，刷新后保留深色和浅色选择", async ({ page }) => {
  await page.goto("/reader");
  const toggle = page.getByRole("button", { name: "深色模式" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");

  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");

  await toggle.press("Space");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
});

test("本地存储不可用时仍能切换主题", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("禁止访问本地存储", "SecurityError");
      },
    });
  });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "深色模式" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
});
