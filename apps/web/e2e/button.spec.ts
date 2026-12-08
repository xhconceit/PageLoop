import { expect, test } from "@playwright/test";

test("键盘聚焦按钮后点击会收起描边，再用键盘激活会恢复描边", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "深色模式" });
  await expect(toggle).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "solid");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "none");

  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(toggle).toHaveCSS("outline-style", "solid");
});
