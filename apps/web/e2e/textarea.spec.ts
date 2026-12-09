import { expect, test } from "@playwright/test";

test("文本域展示默认缩放与自适应高度两种模式，并支持编辑、只读与禁用", async ({ page }) => {
  await page.goto("/#textarea-title");
  const table = page.getByRole("table", { name: "Textarea 多行文本域" });
  await expect(table.getByRole("columnheader")).toHaveText([
    "minRows",
    "maxRows",
    "default",
    "readOnly",
    "disabled",
  ]);
  await expect(table.locator("tbody tr")).toHaveCount(2);

  const defaultField = table.getByRole("textbox", { name: "默认备注", exact: true });
  await expect(defaultField).toBeEditable();
  await defaultField.fill("已编辑");
  await expect(defaultField).toHaveValue("已编辑");
  await expect(table.getByRole("textbox", { name: "备注（禁用）", exact: true })).toBeDisabled();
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
