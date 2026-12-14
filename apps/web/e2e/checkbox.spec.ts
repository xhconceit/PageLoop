import { expect, test } from "@playwright/test";

test("全选框随子项勾选自动切换 indeterminate 与全选，支持键盘和禁用态", async ({ page }) => {
  await page.goto("/components#checkbox-title");
  const section = page.getByRole("region", { name: "Checkbox 多选框" });
  const selectAll = section.getByRole("checkbox", { name: "全选" });
  const textbook = section.getByRole("checkbox", { name: "教材" });
  const practice = section.getByRole("checkbox", { name: "练习" });
  const notes = section.getByRole("checkbox", { name: "笔记" });

  // 初始仅勾选“教材”，全选框为部分选中。
  await expect(textbook).toBeChecked();
  await expect(selectAll).not.toBeChecked();
  await expect(selectAll).toHaveJSProperty("indeterminate", true);

  // 用空格激活全选框，所有子项变为已选且清除 indeterminate。
  await selectAll.press("Space");
  await expect(selectAll).toBeChecked();
  await expect(selectAll).toHaveJSProperty("indeterminate", false);
  await expect(selectAll).toHaveCSS("outline-style", "solid");
  await expect(practice).toBeChecked();
  await expect(notes).toBeChecked();

  // 取消单个子项后，全选框重新变为部分选中。
  await practice.click();
  await expect(practice).not.toBeChecked();
  await expect(practice).toHaveCSS("outline-style", "none");
  await expect(selectAll).not.toBeChecked();
  await expect(selectAll).toHaveJSProperty("indeterminate", true);

  // 在同一个多选框上切换键盘和鼠标，焦点保留，描边跟随操作方式。
  await page.keyboard.press("Space");
  await expect(practice).toBeChecked();
  await expect(practice).toHaveCSS("outline-style", "solid");
  await practice.click();
  await expect(practice).toBeFocused();
  await expect(practice).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Space");
  await expect(practice).toHaveCSS("outline-style", "solid");

  // 禁用示例保持不可操作。
  const disabledUnchecked = section.getByRole("checkbox", { name: "未选（禁用）" });
  const disabledChecked = section.getByRole("checkbox", { name: "已选（禁用）" });
  await expect(disabledUnchecked).toBeDisabled();
  await expect(disabledUnchecked).not.toBeChecked();
  await expect(disabledChecked).toBeDisabled();
  await expect(disabledChecked).toBeChecked();
});
