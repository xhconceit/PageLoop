import { expect, test } from "@playwright/test";

test("每格一个多选框，展示 checked、indeterminate 和 disabled 的全部组合", async ({ page }) => {
  await page.goto("/#checkbox-title");
  const table = page.getByRole("table", { name: "Checkbox 多选框" });
  const headers = table.locator("thead").getByRole("row");
  await expect(headers.first().getByRole("columnheader")).toHaveText(["checked", "indeterminate", "disabled"]);
  await expect(headers.last().getByRole("columnheader")).toHaveText(["false", "true"]);

  const rows = table.locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(4);
  for (const [index, row] of (await rows.all()).entries()) {
    const checked = index >= 2;
    const indeterminate = index % 2 === 1;
    const headers = row.getByRole("rowheader");
    await expect(headers).toHaveText(indeterminate ? ["true"] : [String(checked), "false"]);
    if (!indeterminate) await expect(headers.first()).toHaveJSProperty("rowSpan", 2);

    const cells = row.getByRole("cell");
    await expect(cells).toHaveCount(2);
    for (const [column, cell] of (await cells.all()).entries()) {
      const checkbox = cell.getByRole("checkbox");
      await expect(checkbox).toHaveCount(1);
      await expect(checkbox).toHaveAccessibleName(/\S/);
      await expect(checkbox).toHaveJSProperty("checked", checked);
      await expect(checkbox).toHaveJSProperty("indeterminate", indeterminate);
      await expect(checkbox).toBeEnabled({ enabled: column === 0 });
    }
  }
});

test("空格和点击切换当前行的勾选状态，其他行保持原值", async ({ page }) => {
  await page.goto("/#checkbox-title");
  const table = page.getByRole("table", { name: "Checkbox 多选框" });
  const rows = table.locator("tbody").getByRole("row");
  const row = rows.nth(1);
  const checkbox = row.getByRole("checkbox", { disabled: false });
  const disabled = row.getByRole("checkbox", { disabled: true });

  await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await expect(checkbox).toBeFocused();
  await expect(checkbox).toHaveCSS("outline-style", "solid");
  await expect(checkbox).toHaveJSProperty("indeterminate", false);
  await expect(disabled).toBeChecked();
  await expect(disabled).toHaveJSProperty("indeterminate", false);
  await expect(row.getByRole("rowheader")).toHaveText(["true"]);
  await expect(row.getByRole("rowheader")).toHaveJSProperty("rowSpan", 3);

  await checkbox.click();
  await expect(checkbox).not.toBeChecked();
  await expect(checkbox).toHaveCSS("outline-style", "none");
  await expect(disabled).not.toBeChecked();
  await expect(rows.first().getByRole("checkbox", { disabled: false })).not.toBeChecked();
  await expect(rows.last().getByRole("checkbox", { disabled: false })).toHaveJSProperty("indeterminate", true);
});
