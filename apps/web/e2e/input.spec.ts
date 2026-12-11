import { expect, test } from "@playwright/test";

test("输入框展示普通文本与搜索两种类型，支持编辑、搜索图标点击聚焦、只读与禁用", async ({
  page,
}) => {
  await page.goto("/components#input-title");
  const section = page.getByRole("region", { name: "Input 输入框", exact: true });
  const table = section.getByRole("table", { name: "Input 输入框", exact: true });
  await expect(table.getByRole("columnheader")).toHaveText([
    "type",
    "default",
    "readOnly",
    "disabled",
  ]);

  const quantityReadOnly = table.getByRole("textbox", { name: "数量（只读）", exact: true });
  await expect(quantityReadOnly).toBeEnabled();
  await expect(quantityReadOnly).not.toBeEditable();
  await expect(quantityReadOnly).toHaveValue("1");
  await expect(table.getByRole("textbox", { name: "数量（禁用）", exact: true })).toBeDisabled();

  const search = table.getByRole("searchbox", { name: "搜索关键词", exact: true });
  const searchWrapper = table.locator('[data-slot="input"]', {
    has: page.getByRole("searchbox", { name: "搜索关键词", exact: true }),
  });
  // 点击左侧搜索图标所在区域（位于内部 input 左侧），应将焦点转发至搜索框。
  await searchWrapper.click({ position: { x: 12, y: 16 } });
  await expect(search).toBeFocused();
  await search.fill("最长前缀匹配");
  await expect(search).toHaveValue("最长前缀匹配");

  const searchReadOnly = table.getByRole("searchbox", { name: "关键词（只读）", exact: true });
  await expect(searchReadOnly).toBeEnabled();
  await expect(searchReadOnly).not.toBeEditable();
  await expect(searchReadOnly).toHaveValue("蓝色");
  await expect(table.getByRole("searchbox", { name: "搜索（禁用）", exact: true })).toBeDisabled();
  await expect(section.getByRole("table", { name: "Input Props", exact: true })).toBeVisible();
});

test("数量校验在桌面和窄屏下动态关联错误提示，且显隐切换时下方内容位置不变", async ({ page }) => {
  await page.goto("/components#input-title");
  const section = page.getByRole("region", { name: "Input 输入框", exact: true });
  const quantity = section.getByRole("textbox", { name: "数量（0–32）", exact: true });
  const error = section.getByText("请输入 0 到 32 之间的整数。", { exact: true });
  const search = section.getByRole("searchbox", { name: "搜索关键词", exact: true });
  const propsTable = section.getByRole("table", { name: "Input Props", exact: true });

  const pageTop = (locator: typeof search) =>
    locator.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 375, height: 812 },
  ]) {
    await page.setViewportSize(viewport);
    await quantity.fill("1");
    await expect(quantity).toHaveAttribute("aria-invalid", "false");
    await expect(quantity).not.toHaveAttribute("aria-describedby");
    await expect(error).toBeHidden();

    const baselineSearchTop = await pageTop(search);
    const baselinePropsTop = await pageTop(propsTable);

    // 触发错误
    await quantity.fill("64");
    await expect(quantity).toHaveAttribute("aria-invalid", "true");
    await expect(quantity).toHaveAttribute("aria-describedby", "input-quantity-error");
    await expect(error).toBeVisible();
    expect(await pageTop(search)).toBeCloseTo(baselineSearchTop, 1);
    expect(await pageTop(propsTable)).toBeCloseTo(baselinePropsTop, 1);

    // 修正输入
    await quantity.fill("16");
    await expect(quantity).toHaveAttribute("aria-invalid", "false");
    await expect(quantity).not.toHaveAttribute("aria-describedby");
    await expect(error).toBeHidden();
    expect(await pageTop(search)).toBeCloseTo(baselineSearchTop, 1);
    expect(await pageTop(propsTable)).toBeCloseTo(baselinePropsTop, 1);

    // 再次触发错误
    await quantity.fill("");
    await expect(quantity).toHaveAttribute("aria-invalid", "true");
    await expect(quantity).toHaveAttribute("aria-describedby", "input-quantity-error");
    await expect(error).toBeVisible();
    expect(await pageTop(search)).toBeCloseTo(baselineSearchTop, 1);
    expect(await pageTop(propsTable)).toBeCloseTo(baselinePropsTop, 1);
  }
});
