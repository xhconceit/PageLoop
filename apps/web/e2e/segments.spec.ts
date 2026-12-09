import { expect, test } from "@playwright/test";

test("分段选择和表格中 18 种外观、方向与禁用组合都可以直接切换", async ({ page }) => {
  await page.goto("/#segments-title");
  const section = page.getByRole("region", { name: "Segments 分段控件" });
  await expect(section.getByRole("heading", { level: 2 })).toHaveAttribute("id", "segments-title");
  const choices = section.getByRole("group", { name: "时间单位" });
  await expect(choices).toHaveAttribute("data-slot", "segments");
  await expect(choices.locator('button[data-slot="segment"]')).toHaveCount(3);
  await expect(choices.getByRole("button", { name: "日" })).toHaveAttribute("aria-pressed", "true");
  const week = choices.getByRole("button", { name: "周" });
  await week.click();
  await expect(week).toHaveAttribute("aria-pressed", "true");
  await week.press("Tab");
  const month = choices.getByRole("button", { name: "月" });
  await expect(month).toBeFocused();
  await page.keyboard.press("Space");
  await expect(choices.getByRole("button", { pressed: true })).toHaveAccessibleName("月");

  const table = section.getByRole("table", { name: "Segments 分段控件" });
  const states = ["可用", "部分禁用", "全部禁用"];
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows).toHaveCount(2);
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["Segments.variant", "Segments.orientation", "Segment.disabled"]);
  await expect(table.getByRole("columnheader", { name: "Segment.disabled", exact: true })).toHaveAttribute("colspan", "3");
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["none", "some", "all"]);
  await expect(table.locator("tbody")).toHaveCount(3);
  await expect(table.getByRole("img")).toHaveCount(0);
  await expect(table.locator("[inert]")).toHaveCount(0);
  await expect(table.getByRole("group")).toHaveCount(18);

  for (const variant of ["pill", "rail", "toolbar"]) {
    const body = table.locator("tbody").filter({ has: page.getByText(variant, { exact: true }) });
    await expect(body.getByRole("row")).toHaveCount(2);
    for (const [direction, orientation] of [["横排", "horizontal"], ["竖排", "vertical"]]) {
      const row = body.getByRole("row").filter({ has: page.getByRole("rowheader", { name: orientation, exact: true }) });
      for (const [index, state] of states.entries()) {
        const group = row.getByRole("cell").nth(index).getByRole("group", { name: `${variant} ${direction} ${state}`, exact: true });
        await expect(group).toHaveAttribute("data-variant", variant);
        await expect(group).toHaveAttribute("data-orientation", orientation);
        const buttons = group.getByRole("button");
        const labels = await buttons.allTextContents();
        const disabled = state === "全部禁用" ? labels : state === "部分禁用" ? [labels[1]] : [];
        await expect(group.locator("button:disabled")).toHaveText(disabled);
        await expect(group.locator('[aria-pressed="true"]')).toHaveText(state === "全部禁用" ? [] : [labels[0]]);
        if (state === "全部禁用") continue;

        // 可用项可以用鼠标切换，禁用项保持不可点。
        const target = buttons.nth(state === "部分禁用" ? 2 : 1);
        await target.click();
        await expect(target).toHaveAttribute("aria-pressed", "true");
        await expect(group.locator('[aria-pressed="true"]')).toHaveCount(1);
        if (state === "部分禁用") {
          await expect(buttons.nth(1)).toBeDisabled();
          await expect(buttons.nth(1)).toHaveAttribute("aria-pressed", "false");
        }
      }
    }
  }

  // 用键盘切换表格里的一组。
  const keyboardGroup = table.getByRole("group", { name: "rail 竖排 可用", exact: true });
  await keyboardGroup.getByRole("button", { name: "布局" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(keyboardGroup.getByRole("button", { name: "字体" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(keyboardGroup.getByRole("button", { pressed: true })).toHaveAccessibleName("字体");
});
