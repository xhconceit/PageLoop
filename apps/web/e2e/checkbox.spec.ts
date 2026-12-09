import { expect, test } from "@playwright/test";

test("逐项选择与全选联动，取消最后一项后恢复提示", async ({ page }) => {
  await page.goto("/");
  const columns = page.getByRole("group", { name: "显示列（至少选一项）" });
  const name = columns.getByRole("checkbox", { name: "名称" });
  const modified = columns.getByRole("checkbox", { name: "修改时间" });
  const all = columns.getByRole("checkbox", { name: "全选可用列" });

  await expect(all).toBeChecked({ indeterminate: true });
  await all.press("Space");
  await expect(modified).toBeChecked();
  await expect(all).toBeChecked();
  await expect(all).toHaveCSS("outline-style", "solid");
  await columns.getByText("修改时间").click();
  await expect(modified).not.toBeChecked();
  await expect(modified).toBeFocused();
  await expect(modified).toHaveCSS("outline-style", "none");
  await expect(all).toBeChecked({ indeterminate: true });
  await name.press("Space");
  await expect(all).not.toBeChecked();
  await expect(all).toHaveJSProperty("indeterminate", false);
  await expect(columns).toHaveAccessibleDescription("请至少选择一列。");
  await expect(modified).toHaveAttribute("aria-invalid", "true");
  const hint = columns.getByText("请至少选择一列。");
  const hintHeight = () => hint.evaluate((el) => el.getBoundingClientRect().height);
  const shownHeight = await hintHeight();
  expect(shownHeight).toBeGreaterThan(0);
  await modified.press("Space");
  await expect(columns).toHaveAccessibleDescription("");
  await expect(modified).toHaveAttribute("aria-invalid", "false");
  await expect(hint).toBeHidden();
  expect(await hintHeight()).toBe(shownHeight);
});

test("直接展示可用、部分禁用和整组禁用的勾选状态", async ({ page }) => {
  await page.goto("/#checkbox-title");
  const table = page.getByRole("table", { name: "Checkbox 多选框" });
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["Checkbox.disabled", "fieldset.disabled"]);
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["none (preview)", "some"]);
  const [preview, partial, disabled] = await table.getByRole("cell").all();
  await expect(preview.locator("input:disabled")).toHaveCount(0);
  await expect(preview.locator("input:checked")).toHaveCount(1);
  await expect(preview.locator("input:indeterminate")).toHaveCount(1);
  await expect(partial.getByRole("checkbox", { disabled: true })).toHaveCount(1);
  await expect(partial.getByRole("checkbox", { name: "大小" })).toBeDisabled();
  await expect(disabled.getByRole("checkbox", { disabled: true })).toHaveCount(4);
  await expect(disabled.getByRole("checkbox", { name: "全选可用列" })).toBeChecked({ indeterminate: true });
  await expect(disabled.getByRole("checkbox", { name: "名称" })).toBeChecked();
  await expect(disabled.getByRole("checkbox", { name: "修改时间" })).not.toBeChecked();
});
