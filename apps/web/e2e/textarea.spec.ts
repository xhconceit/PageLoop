import { expect, test } from "@playwright/test";

test("文本域展示默认缩放与自适应高度两种模式，并支持编辑、只读与禁用", async ({ page }) => {
  await page.goto("/components#textarea-title");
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
  await expect(defaultField).toHaveCSS("resize", "vertical");
  await defaultField.fill("已编辑");
  await expect(defaultField).toHaveValue("已编辑");
  for (const name of ["默认备注（只读）", "自适应 · 3–6 行备注（只读）"]) {
    const readOnly = table.getByRole("textbox", { name, exact: true });
    await expect(readOnly).toBeEnabled();
    await expect(readOnly).not.toBeEditable();
  }
  await expect(table.getByRole("textbox", { name: "备注（禁用）", exact: true })).toBeDisabled();
});

test("必填留言从三行增高到六行，继续输入时在框内滚动，且桌面与窄屏下错误显隐不改变下方位置", async ({
  page,
}) => {
  await page.goto("/components#textarea-title");
  const section = page.getByRole("region", { name: "Textarea 多行文本域", exact: true });
  const comment = section.getByRole("textbox", { name: "留言（必填）", exact: true });
  const error = section.getByText("请填写留言。", { exact: true });
  const propsTable = section.getByRole("table", { name: "Textarea Props", exact: true });
  const height = () => comment.evaluate((field) => field.clientHeight);
  const overflows = () => comment.evaluate((field) => field.scrollHeight > field.clientHeight);
  const propsTop = () =>
    propsTable.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  const fillLines = (count: number) => comment.fill(Array(count).fill("留言").join("\n"));

  await expect(comment).toHaveAttribute("aria-invalid", "true");
  await expect(comment).toHaveAttribute("aria-describedby", "textarea-range-comment-error");
  await expect(error).toBeVisible();
  const desktopBaselineTop = await propsTop();

  await fillLines(1);
  await expect(comment).toHaveAttribute("aria-invalid", "false");
  await expect(comment).not.toHaveAttribute("aria-describedby");
  await expect(error).toBeHidden();
  expect(await propsTop()).toBeCloseTo(desktopBaselineTop, 1);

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
  await comment.evaluate((field) => {
    field.scrollTop = 0;
  });
  await comment.hover();
  await page.mouse.wheel(0, 100);
  await expect.poll(() => comment.evaluate((field) => field.scrollTop)).toBeGreaterThan(0);
  await comment.fill("");
  await expect(comment).toHaveAttribute("aria-invalid", "true");
  await expect(comment).toHaveAttribute("aria-describedby", "textarea-range-comment-error");
  await expect(error).toBeVisible();
  expect(await height()).toBe(minimum);
  expect(await propsTop()).toBeCloseTo(desktopBaselineTop, 1);

  await page.setViewportSize({ width: 375, height: 812 });
  const narrowBaselineTop = await propsTop();
  await fillLines(1);
  await expect(error).toBeHidden();
  expect(await propsTop()).toBeCloseTo(narrowBaselineTop, 1);
  await comment.fill("");
  await expect(error).toBeVisible();
  expect(await propsTop()).toBeCloseTo(narrowBaselineTop, 1);
});
