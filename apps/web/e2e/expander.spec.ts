import { expect, test } from "@playwright/test";

test("分栏显隐控件能收起并恢复两侧内容，始终保留一栏", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const controls = page.getByRole("group", { name: "分栏显隐控件" });
  const firstButton = controls.getByRole("button", { name: /第一栏$/ });
  const secondButton = controls.getByRole("button", { name: /第二栏$/ });
  const firstPanel = page.locator(`[id="${await firstButton.getAttribute("aria-controls")}"]`);
  const secondPanel = page.locator(`[id="${await secondButton.getAttribute("aria-controls")}"]`);

  await expect(firstPanel.getByRole("heading")).toHaveText("第一栏");
  await expect(secondPanel.getByRole("heading")).toHaveText("第二栏");
  await expect(firstButton).toHaveAccessibleName("隐藏第一栏");
  await expect(secondButton).toHaveAccessibleName("隐藏第二栏");
  await expect(firstPanel.getByRole("heading")).toBeVisible();
  await expect(secondPanel.getByRole("heading")).toBeVisible();

  await firstButton.click();
  await expect(firstButton).toHaveAccessibleName("显示第一栏");
  await expect(firstButton).toHaveAttribute("aria-expanded", "false");
  await expect(firstPanel.getByRole("heading")).toBeHidden();
  await expect(secondButton).toBeDisabled();
  await expect(secondPanel.getByRole("heading")).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(firstButton).toBeFocused();
  await expect(firstButton).toHaveAttribute("aria-expanded", "true");
  await expect(firstPanel.getByRole("heading")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(secondButton).toBeFocused();
  await expect(secondButton).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Space");
  await expect(secondButton).toHaveAccessibleName("显示第二栏");
  await expect(secondButton).toHaveAttribute("aria-expanded", "false");
  await expect(secondPanel.getByRole("heading")).toBeHidden();
  await expect(firstButton).toBeDisabled();

  await secondButton.click();
  await expect(secondButton).toHaveAttribute("aria-expanded", "true");
  await expect(secondButton).toHaveCSS("outline-style", "none");
  await expect(secondPanel.getByRole("heading")).toBeVisible();
  await expect(firstButton).toBeEnabled();
});

test("窄屏默认展示第一栏，可以展开第二栏后再次收起", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const controls = page.getByRole("group", { name: "分栏显隐控件" });
  await expect(controls.getByRole("button", { name: "隐藏第一栏" })).toBeDisabled();
  await controls.getByRole("button", { name: "显示第二栏" }).click();
  const hideSecond = controls.getByRole("button", { name: "隐藏第二栏" });
  await expect(hideSecond).toBeEnabled();
  await expect(controls).toBeInViewport();
  await hideSecond.click();
  await expect(controls.getByRole("button", { name: "显示第二栏" })).toHaveAttribute("aria-expanded", "false");
});

test("表格直接呈现三种初始视图，仅一组分栏可操作", async ({ page }) => {
  await page.goto("/#expander-title");
  const section = page.getByRole("region", { name: "Expander 分栏显隐控件" });
  await expect(section.getByRole("heading", { level: 2 })).toHaveAttribute("id", "expander-title");
  const table = section.getByRole("table", { name: "分栏视图状态" });
  await expect(table.getByRole("columnheader")).toHaveText(["初始视图", "分栏"]);
  await expect(table.getByRole("rowheader")).toHaveText(["both", "first", "second"]);
  await expect(table.getByRole("group", { name: "分栏显隐控件" })).toHaveCount(1);
  for (const view of ["both", "first", "second"]) {
    const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: view }) });
    const controls = row.getByRole("group", { includeHidden: true });
    await expect(controls).toHaveAttribute("data-slot", "expander");
    const buttons = controls.getByRole("button", { includeHidden: true });
    const first = buttons.first();
    const second = buttons.last();
    await expect(first).toHaveAttribute("aria-expanded", String(view !== "second"));
    await expect(second).toHaveAttribute("aria-expanded", String(view !== "first"));
    await expect(first).toBeEnabled({ enabled: view !== "first" });
    await expect(second).toBeEnabled({ enabled: view !== "second" });
  }
});
