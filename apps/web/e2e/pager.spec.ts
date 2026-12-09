import { expect, test } from "@playwright/test";

test("分页表直接展示五种初始位置的默认与自定义文案", async ({ page }) => {
  await page.goto("/#pager-title");
  const table = page.getByRole("table", { name: "分页示例" });
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["page", "total", "labels"]);
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["default", "custom"]);
  await expect(table.getByRole("navigation")).toHaveCount(1);
  const cases = [
    { headers: ["3", "5"], normal: "3 / 5 页", custom: "第 3 / 5 项", previousDisabled: false, nextDisabled: false },
    { headers: ["1"], normal: "1 / 5 页", custom: "第 1 / 5 项", previousDisabled: true, nextDisabled: false },
    { headers: ["5"], normal: "5 / 5 页", custom: "第 5 / 5 项", previousDisabled: false, nextDisabled: true },
    { headers: ["1", "1"], normal: "1 / 1 页", custom: "第 1 / 1 项", previousDisabled: true, nextDisabled: true },
    { headers: ["0", "0"], normal: "暂无页码", custom: "暂无条目", previousDisabled: true, nextDisabled: true },
  ];
  const rows = table.locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(cases.length);
  await expect(rows.first().getByRole("rowheader", { name: "5", exact: true })).toHaveJSProperty("rowSpan", 3);
  for (const [rowIndex, example] of cases.entries()) {
    const row = rows.nth(rowIndex);
    await expect(row.getByRole("rowheader")).toHaveText(example.headers);
    const samples = row.locator('[data-slot="pager"]');
    await expect(samples).toHaveCount(2);
    for (const [index, text] of [example.normal, example.custom].entries()) {
      const sample = samples.nth(index);
      await expect(sample.locator('[role="status"]')).toHaveText(text);
      const [previous, next] = index === 0 ? ["上一页", "下一页"] : ["上一项", "下一项"];
      await expect(sample.locator(`button[aria-label="${previous}"]`)).toBeEnabled({ enabled: !example.previousDisabled });
      await expect(sample.locator(`button[aria-label="${next}"]`)).toBeEnabled({ enabled: !example.nextDisabled });
    }
  }
});

test("键盘和鼠标可在同一示例中翻页，首尾禁用对应方向", async ({ page }) => {
  await page.goto("/#pager-title");
  const table = page.getByRole("table", { name: "分页示例" });
  const pager = table.getByRole("navigation", { name: "分页" });
  const previous = pager.getByRole("button", { name: "上一页" });
  const next = pager.getByRole("button", { name: "下一页" });
  const status = pager.getByRole("status");
  await previous.press("Space");
  await expect(status).toHaveText("2 / 5 页");
  const interactiveRow = table.getByRole("row").filter({ has: page.getByRole("navigation", { name: "分页" }) });
  await expect(interactiveRow.getByRole("rowheader")).toHaveText(["2", "5"]);
  await expect(interactiveRow.getByRole("img")).toHaveAccessibleName("第 2 / 5 项");
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("3 / 5 页");
  await previous.click();
  await previous.click();
  await expect(status).toHaveText("1 / 5 页");
  await expect(previous).toBeDisabled();
  const firstPagePreviewRow = table.locator("tbody tr").nth(1);
  const pageCell = interactiveRow.getByRole("rowheader").first();
  await expect(pageCell).toHaveJSProperty("rowSpan", 2);
  await expect(firstPagePreviewRow.getByRole("rowheader")).toHaveCount(0);
  await next.press("Enter");
  await expect(next).toBeFocused();
  await expect(pageCell).toHaveText("2");
  await expect(pageCell).toHaveJSProperty("rowSpan", 1);
  await expect(firstPagePreviewRow.getByRole("rowheader")).toHaveText(["1"]);
  for (let click = 0; click < 3; click++) await next.click();
  await expect(status).toHaveText("5 / 5 页");
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(next).toBeEnabled();
});
