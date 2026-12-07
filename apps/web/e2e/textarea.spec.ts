import { expect, test } from "@playwright/test";

test("学习笔记从三行增高到六行，继续输入时在框内滚动", async ({ page }) => {
  await page.goto("/");
  const note = page.getByRole("textbox", { name: /学习笔记/ });
  const height = () => note.evaluate((field) => field.clientHeight);
  const overflows = () => note.evaluate((field) => field.scrollHeight > field.clientHeight);
  const fillLines = (count: number) => note.fill(Array(count).fill("笔记").join("\n"));

  await fillLines(1);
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
  await note.fill("");
  expect(await height()).toBe(minimum);
});
