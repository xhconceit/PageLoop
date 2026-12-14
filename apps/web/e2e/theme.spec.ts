import { expect, test } from "@playwright/test";

test("资料库只在顶栏中央标注页面，窄屏仍可通过主题图标切换", async ({ page }) => {
  await page.goto("/");
  const banner = page.getByRole("banner");
  await expect(banner.getByText("PageLoop · 资料库", { exact: true })).toBeVisible();
  await expect(banner.getByText("资料库", { exact: true })).toBeHidden();
  await page.setViewportSize({ width: 320, height: 660 });
  const toggle = banner.getByRole("button", { name: "深色模式" });
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await expect(toggle.locator("svg")).toBeVisible();
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const importing = page.getByText("PageLoop · 导入学习资料", { exact: true });
  await expect(importing).toBeVisible();
  expect(await importing.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test("用键盘切换主题，刷新后保留深色和浅色选择", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "深色模式" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");

  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveCSS("background-color", "rgb(28, 31, 37)");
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
