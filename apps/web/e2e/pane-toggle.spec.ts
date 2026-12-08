import { expect, test } from "@playwright/test";

test("分栏开关能收起并恢复两侧内容，始终保留一栏", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const toggle = page.getByRole("group", { name: "分栏开关" });
  const readerButton = toggle.getByRole("button", { name: /原文$/ });
  const sidebarButton = toggle.getByRole("button", { name: /右侧栏$/ });
  const reader = page.locator(`[id="${await readerButton.getAttribute("aria-controls")}"]`);
  const sidebar = page.locator(`[id="${await sidebarButton.getAttribute("aria-controls")}"]`);

  await expect(readerButton).toHaveAccessibleName("隐藏原文");
  await expect(sidebarButton).toHaveAccessibleName("隐藏右侧栏");
  await expect(reader.getByRole("heading")).toBeVisible();
  await expect(sidebar.getByRole("heading")).toBeVisible();

  await readerButton.click();
  await expect(readerButton).toHaveAccessibleName("显示原文");
  await expect(readerButton).toHaveAttribute("aria-expanded", "false");
  await expect(reader.getByRole("heading")).toBeHidden();
  await expect(sidebarButton).toBeDisabled();
  await expect(sidebar.getByRole("heading")).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(readerButton).toBeFocused();
  await expect(readerButton).toHaveAttribute("aria-expanded", "true");
  await expect(reader.getByRole("heading")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(sidebarButton).toBeFocused();
  await expect(sidebarButton).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Space");
  await expect(sidebarButton).toHaveAccessibleName("显示右侧栏");
  await expect(sidebarButton).toHaveAttribute("aria-expanded", "false");
  await expect(sidebar.getByRole("heading")).toBeHidden();
  await expect(readerButton).toBeDisabled();

  await sidebarButton.click();
  await expect(sidebarButton).toHaveAttribute("aria-expanded", "true");
  await expect(sidebarButton).toHaveCSS("outline-style", "none");
  await expect(sidebar.getByRole("heading")).toBeVisible();
  await expect(readerButton).toBeEnabled();
});

test("窄屏默认展示原文，可以展开练习后再次收起", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const toggle = page.getByRole("group", { name: "分栏开关" });
  await expect(toggle.getByRole("button", { name: "隐藏原文" })).toBeDisabled();
  await toggle.getByRole("button", { name: "显示右侧栏" }).click();
  const hideSidebar = toggle.getByRole("button", { name: "隐藏右侧栏" });
  await expect(hideSidebar).toBeEnabled();
  await expect(toggle).toBeInViewport();
  await hideSidebar.click();
  await expect(toggle.getByRole("button", { name: "显示右侧栏" })).toHaveAttribute("aria-expanded", "false");
});
