import { expect, test } from "@playwright/test";

test("教材和练习分别翻页，教材分页支持鼠标和键盘", async ({ page }) => {
  await page.goto("/");
  const reader = page.getByRole("navigation", { name: "教材分页" });
  const quiz = page.getByRole("navigation", { name: "练习分页" });
  const readerPage = reader.getByRole("status");
  const question = quiz.getByRole("status");
  await expect(readerPage).toHaveText("142 / 318 页");
  await expect(question).toHaveText("第 3 / 18 题");

  await reader.getByRole("button", { name: "上一页" }).click();
  await expect(readerPage).toHaveText("141 / 318 页");
  await page.keyboard.press("Tab");
  await expect(reader.getByRole("button", { name: "下一页" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(readerPage).toHaveText("142 / 318 页");
  await page.keyboard.press("Space");
  await expect(readerPage).toHaveText("143 / 318 页");
  await expect(question).toHaveText("第 3 / 18 题");

  await quiz.getByRole("button", { name: "下一题" }).click();
  await expect(question).toHaveText("第 4 / 18 题");
  await expect(readerPage).toHaveText("143 / 318 页");
});

test("练习分页到达首尾后禁用对应按钮，可以反向翻回", async ({ page }) => {
  await page.goto("/");
  const quiz = page.getByRole("navigation", { name: "练习分页" });
  const question = quiz.getByRole("status");
  const previous = quiz.getByRole("button", { name: "上一题" });
  const next = quiz.getByRole("button", { name: "下一题" });

  await previous.click();
  await page.keyboard.press("Space");
  await expect(previous).toBeDisabled();
  await previous.click({ force: true });
  await expect(question).toHaveText("第 1 / 18 题");

  await next.click();
  for (let current = 2; current < 18; current++) await page.keyboard.press("Enter");
  await expect(next).toBeDisabled();
  await next.click({ force: true });
  await expect(question).toHaveText("第 18 / 18 题");

  await previous.click();
  await expect(question).toHaveText("第 17 / 18 题");
  await expect(next).toBeEnabled();
});
