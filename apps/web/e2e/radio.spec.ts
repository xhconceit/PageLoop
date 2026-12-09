import { expect, test } from "@playwright/test";

test("每个单元格展示一个单选框，鼠标和方向键切换后同步显示 checked 状态", async ({ page }) => {
  await page.goto("/#radio-title");
  const table = page.getByRole("table", { name: "Radio 单选框", exact: true });
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["checked", "disabled"]);
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["false", "true"]);
  const rows = table.locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(2);

  async function expectSelected(selectedRow: number) {
    for (const index of [0, 1]) {
      const row = rows.nth(index);
      const checked = index === selectedRow;
      await expect(row.getByRole("rowheader")).toHaveText(String(checked));
      const cells = row.getByRole("cell");
      await expect(cells).toHaveCount(2);
      for (const column of [0, 1]) {
        const cell = cells.nth(column);
        await expect(cell).toHaveText("");
        const radio = cell.getByRole("radio");
        await expect(radio).toHaveCount(1);
        await expect(radio).toHaveAccessibleName(/\S/);
        await expect(radio).toBeChecked({ checked });
        await expect(radio).toBeEnabled({ enabled: column === 0 });
      }
    }
  }

  const first = rows.first().getByRole("radio", { disabled: false });
  const second = rows.last().getByRole("radio", { disabled: false });
  await expectSelected(1);
  await first.click();
  await expectSelected(0);
  await expect(first).toHaveCSS("outline-style", "none");
  await first.press("ArrowDown");
  await expectSelected(1);
  await expect(second).toBeFocused();
  await expect(second).toHaveCSS("outline-style", "solid");
});
