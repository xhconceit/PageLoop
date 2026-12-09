import { expect, test } from "@playwright/test";

test("各高度参数分别合并连续相同的值", async ({ page }) => {
  await page.goto("/#textarea-title");
  const table = page.getByRole("table", { name: "Textarea 多行文本域" });
  await expect(table.getByRole("columnheader")).toHaveText(["rows", "minRows", "maxRows", "default", "readOnly", "disabled"]);
  const rows = table.locator("tbody tr");
  const valueCells = await rows.evaluateAll((elements) => elements.map((row) =>
    Array.from(row.querySelectorAll("th"), (cell) => [cell.textContent, cell.rowSpan])));
  expect(valueCells).toEqual([
    [["undefined", 1], ["undefined", 2], ["undefined", 3]],
    [["3", 1]],
    [["undefined", 3], ["3", 1]],
    [["undefined", 1], ["6", 2]],
    [["3", 1]],
  ]);
});

test("default 列的文本域都可以直接编辑，自适应高度随内容变化", async ({ page }) => {
  await page.goto("/#textarea-title");
  const table = page.getByRole("table", { name: "Textarea 多行文本域" });
  await expect(table.getByRole("img")).toHaveCount(0);
  await expect(table.locator("[inert]")).toHaveCount(0);
  for (const label of ["默认", "固定初始 3 行", "自适应 · 至少 3 行", "自适应 · 最多 6 行"]) {
    const field = table.getByRole("textbox", { name: `${label}备注`, exact: true });
    await expect(field).toBeEditable();
    await field.fill("已编辑");
    await expect(field).toHaveValue("已编辑");
  }
  const growing = table.getByRole("textbox", { name: "自适应 · 至少 3 行备注", exact: true });
  const initial = await growing.evaluate((field) => field.clientHeight);
  await growing.fill(Array(5).fill("一行").join("\n"));
  await expect.poll(() => growing.evaluate((field) => field.clientHeight)).toBeGreaterThan(initial);
});

test("必填留言从三行增高到六行，继续输入时在框内滚动", async ({ page }) => {
  await page.goto("/");
  const comment = page.getByRole("textbox", { name: "留言（必填）", exact: true });
  const height = () => comment.evaluate((field) => field.clientHeight);
  const overflows = () => comment.evaluate((field) => field.scrollHeight > field.clientHeight);
  const fillLines = (count: number) => comment.fill(Array(count).fill("留言").join("\n"));

  await fillLines(1);
  await expect(comment).toHaveAttribute("aria-invalid", "false");
  const minimum = await height();
  await fillLines(3);
  expect(await height()).toBe(minimum);
  await fillLines(4);
  const middle = await height();
  expect(middle).toBeGreaterThan(minimum);
  await fillLines(6);
  const maximum = await height();
  expect(maximum).toBeGreaterThan(middle);
  expect(await overflows()).toBe(false);
  await fillLines(7);
  expect(await height()).toBe(maximum);
  expect(await overflows()).toBe(true);
  await comment.fill("");
  await expect(comment).toHaveAttribute("aria-invalid", "true");
  expect(await height()).toBe(minimum);
});
