import { expect, test } from "@playwright/test";

test("分段选择只有一组可操作按钮，表格展示 18 种外观、方向和禁用组合", async ({ page }) => {
  await page.goto("/#segments-title");
  const section = page.getByRole("region", { name: "Segments 分段控件" });
  await expect(section.getByRole("heading", { level: 2 })).toHaveAttribute("id", "segments-title");
  const choices = section.getByRole("group", { name: "文件视图" });
  await expect(choices).toHaveAttribute("data-slot", "segments");
  await expect(section.getByRole("button")).toHaveCount(3);
  await expect(choices.locator('button[data-slot="segment"]')).toHaveCount(3);
  await expect(choices.getByRole("button", { name: "全部文件" })).toHaveAttribute("aria-pressed", "true");
  const favorites = choices.getByRole("button", { name: "已收藏" });
  await favorites.click();
  await expect(favorites).toHaveAttribute("aria-pressed", "true");
  await favorites.press("Tab");
  const recent = choices.getByRole("button", { name: "最近" });
  await expect(recent).toBeFocused();
  await page.keyboard.press("Space");
  await expect(choices.getByRole("button", { pressed: true })).toHaveAccessibleName("最近");

  const table = section.getByRole("table");
  const states = ["可用", "部分禁用", "全部禁用"];
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows).toHaveCount(2);
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["Segments.variant", "Segments.orientation", "Segment.disabled"]);
  await expect(table.getByRole("columnheader", { name: "Segment.disabled", exact: true })).toHaveAttribute("colspan", "3");
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["none", "some", "all"]);
  await expect(table.locator("tbody")).toHaveCount(3);
  await expect(table.getByRole("img")).toHaveCount(18);
  await expect(table.getByRole("button")).toHaveCount(0);

  for (const variant of ["pill", "rail", "toolbar"]) {
    const body = table.locator("tbody").filter({ has: page.getByText(variant, { exact: true }) });
    await expect(body.getByRole("row")).toHaveCount(2);
    for (const [direction, orientation] of [["横排", "horizontal"], ["竖排", "vertical"]]) {
      const row = body.getByRole("row").filter({ has: page.getByRole("rowheader", { name: orientation, exact: true }) });
      for (const [index, state] of states.entries()) {
        const preview = row.getByRole("cell").nth(index).getByRole("img");
        const group = preview.locator('[data-slot="segments"][inert]');
        await expect(group).toHaveAttribute("data-variant", variant);
        await expect(group).toHaveAttribute("data-orientation", orientation);
        const labels = await group.locator("button").allTextContents();
        const disabled = state === "全部禁用" ? labels : state === "部分禁用" ? [labels[1]] : [];
        await expect(group.locator("button:disabled")).toHaveText(disabled);
        await expect(group.locator('[aria-pressed="true"]')).toHaveText(state === "全部禁用" ? [] : [labels[0]]);
        await expect(preview).toHaveAccessibleName(new RegExp(`${variant} ${direction} ${state}`));
        if (disabled.length) await expect(preview).toHaveAccessibleName(new RegExp(`已禁用：${disabled.join("、")}`));
      }
    }
  }
});
