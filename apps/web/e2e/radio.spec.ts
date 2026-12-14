import { expect, test } from "@playwright/test";

test("单选组支持鼠标和方向键切换，单项与整组禁用不可选", async ({ page }) => {
  await page.goto("/components#radio-title");
  const section = page.getByRole("region", { name: "Radio 单选框", exact: true });
  const optionA = section.getByRole("radio", { name: "选项 A" });
  const optionB = section.getByRole("radio", { name: "选项 B" });
  const optionC = section.getByRole("radio", { name: "选项 C（禁用）" });

  await expect(optionB).toBeChecked();
  await expect(optionC).toBeDisabled();

  await optionA.click();
  await expect(optionA).toBeChecked();
  await expect(optionB).not.toBeChecked();
  await expect(optionA).toHaveCSS("outline-style", "none");

  await optionA.press("ArrowDown");
  await expect(optionB).toBeChecked();
  await expect(optionB).toBeFocused();
  await expect(optionB).toHaveCSS("outline-style", "solid");

  await optionB.click();
  await expect(optionB).toBeFocused();
  await expect(optionB).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Space");
  await expect(optionB).toHaveCSS("outline-style", "solid");

  await expect(section.getByRole("radio", { name: "未选（禁用）" })).toBeDisabled();
  const disabledChecked = section.getByRole("radio", { name: "已选（禁用）" });
  await expect(disabledChecked).toBeDisabled();
  await expect(disabledChecked).toBeChecked();
});
