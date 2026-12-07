import { expect, test } from "@playwright/test";

test("题库菜单只列出其他范围，并可选回原来的范围", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("combobox", { name: "题库范围" });
  const menu = page.getByRole("listbox");
  await trigger.click();
  await expect(menu.getByRole("option")).toHaveText(["当前章节", "我的错题"]);
  await menu.getByRole("option", { name: "当前章节" }).click();
  await expect(trigger).toHaveText("当前章节");
  await trigger.click();
  await expect(menu.getByRole("option")).toHaveText(["全部题库（共 18 题）", "我的错题"]);
  await menu.getByRole("option", { name: "全部题库（共 18 题）" }).click();
  await expect(trigger).toHaveText("全部题库（共 18 题）");
});

test("Select 在页面浮层中选择，并在取消时返回触发器", async ({ page }) => {
  await page.goto("/");
  const chapter = page.getByRole("combobox", { name: "练习章节（必选）" });
  await chapter.click();
  const menu = page.getByRole("listbox");
  await menu.getByRole("option", { name: "路由选择" }).click();
  await expect(menu).toHaveCount(0);
  await expect(chapter).toHaveText("路由选择");
  await expect(chapter).toHaveAttribute("aria-invalid", "false");
  await expect(chapter).toBeFocused();

  await chapter.press("ArrowDown");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(chapter).toBeFocused();
  await expect(chapter).toHaveText("路由选择");
  await expect(page.getByRole("combobox", { name: "关联教材（禁用）" })).toBeDisabled();
});
