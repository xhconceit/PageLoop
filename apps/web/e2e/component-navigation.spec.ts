import { expect, test } from "@playwright/test";

test("组件目录直达末项和滚回首项时，高亮链接始终可见", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/components#button-title");
  const directory = page.getByRole("navigation", { name: "组件目录" });
  const last = directory.getByRole("link", { name: "Button 按钮", exact: true });
  await expect(last).toHaveAttribute("aria-current", "location");
  await expect(last).toBeInViewport({ ratio: 1 });
  const heading = page.getByRole("heading", { name: "Button 按钮" });
  expect(
    Math.abs(await heading.evaluate((el) => el.getBoundingClientRect().top)),
  ).toBeLessThanOrEqual(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  const first = directory.getByRole("link", { name: "Expander 分栏显隐控件" });
  await expect(first).toHaveAttribute("aria-current", "location");
  await expect(first).toBeInViewport({ ratio: 1 });
});

test("窄屏直达 Dialog 后展开目录即可看到当前项", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.goto("/components#dialog-title");
  const directory = page.getByRole("navigation", { name: "组件目录" });
  const toggle = directory.getByRole("button", { name: "组件目录" });
  await toggle.press("Enter");
  const link = directory.getByRole("link", { name: "Dialog 弹窗" });
  await expect(link).toHaveAttribute("aria-current", "location");
  await expect(link).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(page.getByRole("heading", { name: "Dialog 弹窗" })).toBeInViewport({ ratio: 1 });
});

test("窄屏用键盘跳转示例后，焦点移到所选标题，Tab 进入该示例", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.goto("/components");
  const directory = page.getByRole("navigation", { name: "组件目录" });
  await directory.getByRole("button", { name: "组件目录" }).press("Enter");
  await directory.getByRole("link", { name: "Input 输入框" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Input 输入框" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "数量（0–32）" })).toBeFocused();
});

test("目录链接和展开按钮随窗口宽度交接键盘焦点", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 620 });
  await page.goto("/components#input-title");
  const directory = page.getByRole("navigation", { name: "组件目录" });
  const link = directory.getByRole("link", { name: "Input 输入框" });
  await expect(link).toHaveAttribute("aria-current", "location");
  await link.focus();
  await page.setViewportSize({ width: 375, height: 620 });
  const toggle = directory.getByRole("button", { name: "组件目录" });
  await expect(toggle).toBeFocused();
  await page.setViewportSize({ width: 800, height: 620 });
  await expect(link).toBeFocused();
});

test("调整窗口时优先保留键盘正在浏览的目录项，不把焦点滚出视野", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 650 });
  await page.goto("/components#button-title");
  const directory = page.getByRole("navigation", { name: "组件目录" });
  const toggle = directory.getByRole("button", { name: "组件目录" });
  await toggle.press("Enter");
  const last = directory.getByRole("link", { name: "Button 按钮", exact: true });
  await expect(last).toHaveAttribute("aria-current", "location");
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Tab");
  const first = directory.getByRole("link", { name: "Expander 分栏显隐控件" });
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 800, height: 400 });
  await expect(toggle).toBeHidden();
  const heading = page.getByRole("heading", { name: "Button 按钮" });
  await expect
    .poll(() => heading.evaluate((el) => Math.abs(el.getBoundingClientRect().top)))
    .toBeLessThanOrEqual(1);
  await expect(last).toHaveAttribute("aria-current", "location");
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 1 });
});

test("组件标题跨过目录断点后仍完整露出并对应当前链接", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 600 });
  await page.goto("/components#input-title");
  const directory = page.getByRole("navigation", { name: "组件目录" });
  const link = directory.getByRole("link", { name: "Input 输入框" });
  const heading = page.getByRole("heading", { name: "Input 输入框" });
  const top = () => heading.evaluate((el) => el.getBoundingClientRect().top);
  await expect(link).toHaveAttribute("aria-current", "location");
  await page.setViewportSize({ width: 767, height: 600 });
  const bottom = await directory.evaluate((el) => el.getBoundingClientRect().bottom);
  await expect.poll(top).toBeGreaterThanOrEqual(bottom);
  await expect(heading).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 768, height: 600 });
  await expect.poll(async () => Math.abs(await top())).toBeLessThanOrEqual(1);
  await expect(link).toHaveAttribute("aria-current", "location");
});
