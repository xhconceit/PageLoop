import { expect, test } from "@playwright/test";

test("在弹窗中循环切换焦点，用键盘保存并返回触发按钮", async ({ page }) => {
  await page.goto("/components#dialog-title");
  const trigger = page.getByRole("button", { name: "重命名" });
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "重命名" });
  const input = dialog.getByRole("textbox", { name: "名称" });
  await expect(input).toBeFocused();
  await expect(dialog).toHaveCSS("width", "448px");
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "保存" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(input).toBeFocused();
  await input.fill("章节摘要");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Space");
  await expect(input).toHaveValue("章节摘要");
  await input.fill("未保存");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(input).toHaveValue("章节摘要");
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(trigger).toBeFocused();
});

test("重命名关联空白名称错误，纠正后解除提示且保存按钮保持原位", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/components#dialog-title");
  const trigger = page.getByRole("button", { name: "重命名" });
  const dialog = page.getByRole("dialog", { name: "重命名" });
  const input = dialog.getByRole("textbox", { name: "名称" });
  const save = dialog.getByRole("button", { name: "保存" });
  for (const width of [1024, 320]) {
    await page.setViewportSize({ width, height: 640 });
    await trigger.press("Enter");
    await expect(input).toHaveValue("阅读笔记");
    await expect(input).toBeFocused();
    const position = await save.boundingBox();
    await input.fill("  ");
    await input.press("Enter");
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAccessibleDescription("请至少输入一个非空白字符。");
    expect(await save.boundingBox()).toEqual(position);
    await input.fill("新名称");
    await expect(input).not.toHaveAttribute("aria-invalid", "true");
    await expect(input).not.toHaveAttribute("aria-describedby");
    expect(await save.boundingBox()).toEqual(position);
    await input.clear();
    await save.click();
    await expect(input).toBeFocused();
    await expect(input).toHaveAccessibleDescription("请至少输入一个非空白字符。");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test("默认弹窗支持遮罩关闭，关闭后回焦到触发按钮", async ({ page }) => {
  await page.goto("/components#dialog-title");
  const trigger = page.getByRole("button", { name: "打开弹窗" });
  await expect(
    page.getByRole("region", { name: "Dialog 弹窗" }).getByRole("button", { name: "已禁用" }),
  ).toBeDisabled();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "使用提示" });
  await expect(dialog).toHaveCSS("width", "512px");
  await expect(dialog.getByRole("button", { name: "知道了" })).toBeFocused();
  await expect(dialog).toHaveCSS("opacity", "1");
  await page.mouse.click(8, 8);
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("窄屏深色模式下表单可滚动，减少动态效果时禁用动画", async ({ page }) => {
  await page.goto("/components");
  await page.getByRole("button", { name: "深色模式" }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 180 });
  const trigger = page.getByRole("button", { name: "重命名" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "重命名" });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(dialog).toHaveCSS("animation-name", "none");
  await expect(dialog).toHaveCSS("background-color", "rgb(20, 24, 31)");
  expect(
    await dialog.evaluate(
      (el) => el.scrollHeight > el.clientHeight && el.scrollWidth === el.clientWidth,
    ),
  ).toBe(true);
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(trigger).toBeFocused();
});
