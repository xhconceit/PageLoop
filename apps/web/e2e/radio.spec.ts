import { expect, test } from "@playwright/test";

test("答题单选框支持整行点选和方向键切换，练习顺序独立保存", async ({ page }) => {
  await page.goto("/");
  const question = page.getByRole("group", { name: /多条路由匹配/ });
  const shortest = question.getByRole("radio", { name: /选择跳数最少的路由/ });
  const broadcast = question.getByRole("radio", { name: /优先匹配广播地址/ });
  const order = page.getByRole("group", { name: "练习顺序" });
  const chapter = order.getByRole("radio", { name: "章节顺序" });
  const shuffle = order.getByRole("radio", { name: "随机顺序" });

  await expect(shortest).toHaveAccessibleDescription("请选择一个答案。");
  await question.getByText("选择跳数最少的路由").click();
  await expect(shortest).toBeChecked();
  await expect(shortest).toHaveAccessibleDescription("");
  await shortest.press("ArrowDown");
  await expect(broadcast).toBeChecked();
  await expect(shortest).not.toBeChecked();
  await expect(chapter).toBeChecked();

  await chapter.press("ArrowDown");
  await expect(shuffle).toBeChecked();
  await expect(shuffle).toHaveCSS("outline-style", "solid");
  await shuffle.click();
  await expect(shuffle).toBeChecked();
  await expect(shuffle).toBeFocused();
  await expect(shuffle).toHaveCSS("outline-style", "none");
  await page.keyboard.press("ArrowDown");
  await expect(chapter).toBeChecked();
  await expect(chapter).toHaveCSS("outline-style", "solid");
  await expect(order.getByRole("radio", { name: /错题优先/ })).toBeDisabled();
  await expect(broadcast).toBeChecked();
});
