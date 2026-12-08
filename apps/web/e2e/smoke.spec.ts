import { expect, test } from "@playwright/test";

test("应用骨架可以加载", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("PageLoop");
  await expect(page.locator("#root")).toBeAttached();
});

test("默认窗口首屏可见分栏开关，直达链接在首次加载后定位到标题", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/");
  await expect(page.getByRole("group", { name: "分栏开关" })).toBeInViewport({ ratio: 1 });

  await page.goto("about:blank");
  await page.goto("/#pager-title");
  await expect.poll(() => page.locator("#pager-title").evaluate((heading) =>
    Math.abs(heading.getBoundingClientRect().top))).toBeLessThanOrEqual(1);
});
