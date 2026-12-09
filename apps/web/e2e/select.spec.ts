import { expect, test } from "@playwright/test";

test("必选颜色菜单排除当前项，清空后显示校验并能重新选择", async ({ page }) => {
  await page.goto("/");
  const color = page.getByRole("combobox", { name: "颜色（必选）" });
  const menu = page.locator('[role="listbox"]');
  await color.click();
  await expect(menu.getByRole("option")).toHaveText(["选择颜色", "绿色", "蓝色"]);
  await menu.getByRole("option", { name: "选择颜色" }).click();
  await expect(color).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("请选择颜色。", { exact: true })).toBeVisible();

  await color.click();
  await expect(menu.getByRole("option")).toHaveText(["红色", "绿色", "蓝色"]);
  await menu.getByRole("option", { name: "红色" }).click();
  await expect(color).toHaveText("红色");
  await expect(color).toHaveAttribute("aria-invalid", "false");
  await expect(color).toBeFocused();
  await color.press("ArrowDown");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(color).toBeFocused();
});

test("三种显示方式直接对照选项状态和控件禁用", async ({ page }) => {
  await page.goto("/#select-title");
  const section = page.getByRole("region", { name: "Select 下拉选择器" });
  const table = section.getByRole("table", { name: "Select 下拉选择器" });
  const states = ["全部可选", "部分选项禁用", "全部选项禁用", "控件禁用"];
  await expect(section.getByRole("radio")).toHaveCount(0);
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["multiple", "size", "option.disabled", "Select.disabled"]);
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["none", "some", "all"]);
  const modeRows = table.locator("tbody").getByRole("row");
  await expect(modeRows.nth(0).getByRole("rowheader")).toHaveText(["false", "1"]);
  await expect(modeRows.nth(0).getByRole("rowheader", { name: "false" })).toHaveAttribute("rowspan", "2");
  await expect(modeRows.nth(1).getByRole("rowheader")).toHaveText(["3"]);
  await expect(modeRows.nth(1).getByRole("rowheader")).toHaveAttribute("rowspan", "2");
  await expect(modeRows.nth(2).getByRole("rowheader")).toHaveText(["true"]);

  const menu = page.locator('[role="listbox"]');
  for (const state of ["部分选项禁用", "全部选项禁用"]) {
    const dropdown = table.getByRole("combobox", { name: `下拉单选颜色（${state}）` });
    await dropdown.press("Enter");
    await expect(menu.getByRole("option", { disabled: true })).toHaveText(
      state === "全部选项禁用" ? ["绿色", "蓝色"] : ["蓝色"]);
    await page.keyboard.press("Escape");
  }
  await expect(table.getByRole("combobox", { name: "下拉单选颜色（控件禁用）" })).toBeDisabled();

  for (const mode of ["可见单选列表", "可见多选列表"]) {
    for (const state of states) {
      const list = table.getByRole("listbox", { name: `${mode}颜色（${state}）` });
      if (state === "控件禁用") {
        await expect(list).toBeDisabled();
      } else {
        await expect(list).toBeEnabled();
        const disabled = state === "全部选项禁用" ? ["红色", "绿色", "蓝色"] : state === "部分选项禁用" ? ["蓝色"] : [];
        await expect(list.getByRole("option", { disabled: true })).toHaveText(disabled);
      }
    }
  }
});
