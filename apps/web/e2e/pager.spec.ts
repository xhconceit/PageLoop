import { expect, test } from "@playwright/test";

test("分页表直接展示五种初始位置的默认与自定义文案，每个分页器都可操作", async ({ page }) => {
  await page.goto("/#pager-title");
  const table = page.getByRole("table", { name: "分页示例" });
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["page", "total", "labels"]);
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["default", "custom"]);
  await expect(table.getByRole("navigation")).toHaveCount(10);
  await expect(table.getByRole("img")).toHaveCount(0);
  await expect(table.locator("[inert]")).toHaveCount(0);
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
      const sample = row.getByRole("navigation", { name: `${index === 0 ? "默认文案" : "自定义文案"} 第 ${rowIndex + 1} 行`, exact: true });
      await expect(sample).toHaveAttribute("data-slot", "pager");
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
  const pager = table.getByRole("navigation", { name: "默认文案 第 1 行", exact: true });
  const previous = pager.getByRole("button", { name: "上一页" });
  const next = pager.getByRole("button", { name: "下一页" });
  const status = pager.getByRole("status");
  await previous.press("Space");
  await expect(status).toHaveText("2 / 5 页");
  const interactiveRow = table.locator("tbody tr").first();
  await expect(interactiveRow.getByRole("rowheader")).toHaveText(["2", "5"]);
  await expect(interactiveRow.getByRole("navigation", { name: "自定义文案 第 1 行" }).getByRole("status")).toHaveText("第 2 / 5 项");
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

test("自定义文案列的分页器翻页后，同行两个分页器和 page 列一起更新", async ({ page }) => {
  await page.goto("/#pager-title");
  const table = page.getByRole("table", { name: "分页示例" });
  const row = table.locator("tbody tr").nth(2);
  const custom = row.getByRole("navigation", { name: "自定义文案 第 3 行", exact: true });
  const normal = row.getByRole("navigation", { name: "默认文案 第 3 行", exact: true });
  await expect(custom.getByRole("button", { name: "下一项" })).toBeDisabled();
  await custom.getByRole("button", { name: "上一项" }).click();
  await expect(custom.getByRole("status")).toHaveText("第 4 / 5 项");
  await expect(normal.getByRole("status")).toHaveText("4 / 5 页");
  await expect(row.getByRole("rowheader")).toHaveText(["4"]);
  await expect(custom.getByRole("button", { name: "下一项" })).toBeEnabled();
});
