import { expect, test } from "@playwright/test";

test("分页表直接展示五种初始位置的默认与自定义文案", async ({ page }) => {
  await page.goto("/#pager-title");
  const table = page.getByRole("table", { name: "分页示例" });
  await expect(table.getByRole("columnheader")).toHaveText(["初始位置", "默认文案", "自定义文案"]);
  await expect(table.getByRole("navigation")).toHaveCount(1);
  await expect(table.getByRole("rowheader")).toHaveText(["中间页", "首页", "末页", "仅一项", "空数据"]);
  const cases = [
    { label: "中间页", normal: "3 / 5 页", custom: "第 3 / 5 项", previousDisabled: false, nextDisabled: false },
    { label: "首页", normal: "1 / 5 页", custom: "第 1 / 5 项", previousDisabled: true, nextDisabled: false },
    { label: "末页", normal: "5 / 5 页", custom: "第 5 / 5 项", previousDisabled: false, nextDisabled: true },
    { label: "仅一项", normal: "1 / 1 页", custom: "第 1 / 1 项", previousDisabled: true, nextDisabled: true },
    { label: "空数据", normal: "暂无页码", custom: "暂无条目", previousDisabled: true, nextDisabled: true },
  ];
  for (const example of cases) {
    const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: example.label }) });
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
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("3 / 5 页");
  await previous.click();
  await previous.click();
  await expect(status).toHaveText("1 / 5 页");
  await expect(previous).toBeDisabled();
  for (let click = 0; click < 4; click++) await next.click();
  await expect(status).toHaveText("5 / 5 页");
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(next).toBeEnabled();
});
