import { expect, test } from "@playwright/test";

test("必选颜色菜单排除当前项，支持禁用选项、清空校验与键盘操作", async ({ page }) => {
  await page.goto("/#select-title");
  const section = page.getByRole("region", { name: "Select 下拉选择器" });
  await expect(section.getByRole("listbox")).toHaveCount(0);
  await expect(section.getByRole("combobox")).toHaveCount(2);

  const color = section.getByRole("combobox", { name: "颜色（必选）" });
  const menu = page.locator('[role="listbox"]');
  await color.click();
  await expect(menu.getByRole("option")).toHaveText(["选择颜色", "绿色", "蓝色", "灰色（禁用）"]);
  await expect(menu.getByRole("option", { name: "灰色（禁用）" })).toHaveAttribute(
    "data-disabled",
    "",
  );
  await menu.getByRole("option", { name: "选择颜色" }).click();
  await expect(color).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("请选择颜色。", { exact: true })).toBeVisible();

  await color.click();
  await expect(menu.getByRole("option")).toHaveText(["红色", "绿色", "蓝色", "灰色（禁用）"]);
  await menu.getByRole("option", { name: "红色" }).click();
  await expect(color).toHaveText("红色");
  await expect(color).toHaveAttribute("aria-invalid", "false");
  await expect(color).toBeFocused();
  await color.press("ArrowDown");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(color).toBeFocused();

  await expect(section.getByRole("combobox", { name: "禁用" })).toBeDisabled();
});
