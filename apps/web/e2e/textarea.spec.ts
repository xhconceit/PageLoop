import { expect, test } from "@playwright/test";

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
