import { expect, test } from "@playwright/test";

test("必选颜色菜单排除当前项，支持禁用选项、清空校验与键盘操作", async ({ page }) => {
  await page.goto("/components#select-title");
  const section = page.getByRole("region", { name: "Select 下拉选择器" });
  await expect(section.getByRole("listbox")).toHaveCount(0);
  await expect(section.getByRole("combobox")).toHaveCount(2);

  const color = section.getByRole("combobox", { name: "颜色（必选）" });
  const disabledSelect = section.getByRole("combobox", { name: "禁用" });
  const propsTable = section.getByRole("table", { name: "Select Props", exact: true });
  const error = section.getByText("请选择颜色。", { exact: true });
  const menu = page.locator('[role="listbox"]');
  const pageTop = (locator: typeof propsTable) =>
    locator.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);

  await expect(color).toHaveAttribute("aria-invalid", "false");
  await expect(color).not.toHaveAttribute("aria-describedby");
  await expect(error).toBeHidden();
  const desktopPropsTop = await pageTop(propsTable);

  await color.click();
  await expect(menu.getByRole("option")).toHaveText(["选择颜色", "绿色", "蓝色", "灰色（禁用）"]);
  await expect(menu.getByRole("option", { name: "灰色（禁用）" })).toHaveAttribute(
    "data-disabled",
    "",
  );
  await menu.getByRole("option", { name: "选择颜色" }).click();
  await expect(color).toHaveAttribute("aria-invalid", "true");
  await expect(color).toHaveAttribute("aria-describedby", "select-color-error");
  await expect(error).toBeVisible();
  expect(await pageTop(propsTable)).toBeCloseTo(desktopPropsTop, 1);

  await color.click();
  await expect(menu.getByRole("option")).toHaveText(["红色", "绿色", "蓝色", "灰色（禁用）"]);
  await menu.getByRole("option", { name: "红色" }).click();
  await expect(color).toHaveText("红色");
  await expect(color).toHaveAttribute("aria-invalid", "false");
  await expect(color).not.toHaveAttribute("aria-describedby");
  await expect(error).toBeHidden();
  expect(await pageTop(propsTable)).toBeCloseTo(desktopPropsTop, 1);
  await expect(color).toBeFocused();
  await color.press("ArrowDown");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(color).toBeFocused();
  await expect(color).toHaveText("红色");

  await color.press("ArrowDown");
  await expect(menu.getByRole("option", { name: "选择颜色" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("option", { name: "绿色" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(color).toHaveText("绿色");
  await expect(color).toBeFocused();

  await expect(disabledSelect).toBeDisabled();

  // 窄屏下依次触发错误、修正并再次触发错误，下方换行控件与表格位置保持不变。
  await page.setViewportSize({ width: 375, height: 812 });
  const narrowDisabledTop = await pageTop(disabledSelect);
  const narrowPropsTop = await pageTop(propsTable);

  await color.click();
  await menu.getByRole("option", { name: "选择颜色" }).click();
  await expect(error).toBeVisible();
  expect(await pageTop(disabledSelect)).toBeCloseTo(narrowDisabledTop, 1);
  expect(await pageTop(propsTable)).toBeCloseTo(narrowPropsTop, 1);

  await color.click();
  await menu.getByRole("option", { name: "绿色" }).click();
  await expect(error).toBeHidden();
  expect(await pageTop(disabledSelect)).toBeCloseTo(narrowDisabledTop, 1);
  expect(await pageTop(propsTable)).toBeCloseTo(narrowPropsTop, 1);

  await color.click();
  await menu.getByRole("option", { name: "选择颜色" }).click();
  await expect(error).toBeVisible();
  expect(await pageTop(disabledSelect)).toBeCloseTo(narrowDisabledTop, 1);
  expect(await pageTop(propsTable)).toBeCloseTo(narrowPropsTop, 1);
});
