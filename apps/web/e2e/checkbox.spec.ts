import { expect, test } from "@playwright/test";

test("多选题可以同时作答，取消最后一项后恢复整组提示", async ({ page }) => {
  await page.goto("/");
  const question = page.getByRole("group", { name: /CIDR 有哪些特点/ });
  const aggregate = question.getByRole("checkbox", { name: /支持超网路由聚合/ });
  const prefix = question.getByRole("checkbox", { name: /用前缀长度表示网络范围/ });

  await expect(question).toHaveAccessibleDescription("请至少选择一项。");
  await question.getByText("支持超网路由聚合").click();
  await prefix.press("Space");
  await expect(aggregate).toBeChecked();
  await expect(prefix).toBeChecked();
  await expect(prefix).toHaveCSS("outline-style", "solid");
  await prefix.click();
  await expect(prefix).not.toBeChecked();
  await expect(prefix).toBeFocused();
  await expect(prefix).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Space");
  await expect(prefix).toBeChecked();
  await expect(prefix).toHaveCSS("outline-style", "solid");
  await aggregate.uncheck();
  await expect(question).toHaveAccessibleDescription("");
  await prefix.press("Space");
  await expect(question).toHaveAccessibleDescription("请至少选择一项。");
});

test("全选根据可用资料切换部分选中、全选和全不选", async ({ page }) => {
  await page.goto("/");
  const sources = page.getByRole("group", { name: "复习资料范围" });
  const all = sources.getByRole("checkbox", { name: "全选可用资料" });
  const notes = sources.getByRole("checkbox", { name: "学习笔记" });
  const locked = sources.getByRole("checkbox", { name: /错题集/ });

  await expect(all).toBeChecked({ indeterminate: true });
  await all.press("Space");
  await expect(all).toBeChecked();
  await expect(notes).toBeChecked();
  await notes.uncheck();
  await expect(all).toBeChecked({ indeterminate: true });
  await all.click();
  await all.click();
  await expect(sources.locator("input:checked")).toHaveCount(0);
  await expect(all).toHaveJSProperty("indeterminate", false);
  await expect(locked).toBeDisabled();
});
