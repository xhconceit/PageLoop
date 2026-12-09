import { expect, test } from "@playwright/test";

test("双箭头响应点击和键盘操作，并保持当前按钮的焦点", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const controls = page.getByRole("group", { name: "分栏显隐控件" });
  const firstButton = controls.getByRole("button", { name: /第一栏$/ });
  const secondButton = controls.getByRole("button", { name: /第二栏$/ });
  await expect(firstButton).toHaveAccessibleName("隐藏第一栏");
  await expect(secondButton).toHaveAccessibleName("隐藏第二栏");

  await firstButton.click();
  await expect(firstButton).toHaveAccessibleName("显示第一栏");
  await expect(firstButton).toHaveAttribute("aria-expanded", "false");
  await expect(secondButton).toBeDisabled();

  await page.keyboard.press("Enter");
  await expect(firstButton).toBeFocused();
  await expect(firstButton).toHaveAttribute("aria-expanded", "true");
  await expect(secondButton).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(secondButton).toBeFocused();
  await expect(secondButton).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Space");
  await expect(secondButton).toHaveAccessibleName("显示第二栏");
  await expect(secondButton).toHaveAttribute("aria-expanded", "false");
  await expect(firstButton).toBeDisabled();

  await secondButton.click();
  await expect(secondButton).toHaveAttribute("aria-expanded", "true");
  await expect(secondButton).toHaveCSS("outline-style", "none");
  await expect(firstButton).toBeEnabled();
});

test("窄屏也从 both 状态开始，两个箭头均可操作", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const controls = page.getByRole("group", { name: "分栏显隐控件" });
  await expect(controls.getByRole("button", { name: "隐藏第一栏" })).toBeEnabled();
  const hideSecond = controls.getByRole("button", { name: "隐藏第二栏" });
  await expect(hideSecond).toBeEnabled();
  await expect(controls).toBeInViewport();
  await hideSecond.click();
  const showSecond = controls.getByRole("button", { name: "显示第二栏" });
  await expect(showSecond).toHaveAttribute("aria-expanded", "false");
  await showSecond.click();
  await expect(hideSecond).toHaveAttribute("aria-expanded", "true");
});

test("三个示例只展示双箭头，both 示例可操作", async ({ page }) => {
  await page.goto("/#expander-title");
  const section = page.getByRole("region", { name: "Expander 分栏显隐控件" });
  await expect(section.getByRole("heading", { level: 2 })).toHaveAttribute("id", "expander-title");
  const table = section.getByRole("table", { name: "分栏视图状态" });
  await expect(table.getByRole("columnheader")).toHaveText(["view", "示例"]);
  await expect(table.getByRole("rowheader")).toHaveText(["both", "first", "second"]);
  await expect(table.getByRole("group", { name: "分栏显隐控件" })).toHaveCount(1);
  for (const view of ["both", "first", "second"]) {
    const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: view }) });
    const controls = row.getByRole("group", { includeHidden: true });
    const cell = row.getByRole("cell");
    await expect(cell).toHaveText("");
    await expect(cell.locator("section, video")).toHaveCount(0);
    await expect(row.getByRole("button")).toHaveCount(view === "both" ? 2 : 0);
    await expect(controls).toHaveAttribute("data-slot", "expander");
    const buttons = controls.getByRole("button", { includeHidden: true });
    await expect(buttons).toHaveCount(2);
    await expect(controls.locator("button[aria-controls]")).toHaveCount(0);
    const first = buttons.first();
    const second = buttons.last();
    await expect(first).toHaveAttribute("aria-expanded", String(view !== "second"));
    await expect(second).toHaveAttribute("aria-expanded", String(view !== "first"));
    await expect(first).toBeEnabled({ enabled: view !== "first" });
    await expect(second).toBeEnabled({ enabled: view !== "second" });
  }
});
