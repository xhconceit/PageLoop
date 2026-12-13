import { expect, type Page, test } from "@playwright/test";

test.use({
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
  viewport: { width: 800, height: 600 },
  reducedMotion: "reduce",
});

async function openDesktop(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "isTauri", { value: true });
  });
  await page.goto("/");
}

async function openReader(page: Page) {
  await openDesktop(page);
  await page.getByRole("button", { name: "导入学习资料" }).click();
  await page.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "路由.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("1.1 默认路由\n没有更具体的匹配时才使用默认路由。"),
  });
  await page.getByRole("button", { name: "开始学习" }).click();
  await expect(page.getByRole("article")).toBeVisible();
}

test("macOS 桌面端的遮罩从标题栏下方开始，点击遮罩仍可关闭帮助", async ({ page }) => {
  await openDesktop(page);
  const help = page.getByRole("button", { name: "使用帮助" });
  const bottom = await page.getByRole("banner").evaluate((el) => el.getBoundingClientRect().bottom);
  await help.click();
  const overlay = page.locator('[data-slot="dialog-overlay"]');
  await expect(overlay).toHaveCSS("top", `${bottom}px`);
  await overlay.click({ position: { x: 8, y: 8 } });
  await expect(help).toBeFocused();
});

test("macOS 桌面端拖动和双击标题栏时保留笔记草稿与输入焦点", async ({ page }) => {
  await openReader(page);
  const add = page.getByRole("button", { name: "记笔记", exact: true });
  await add.click();
  const input = page.getByRole("textbox", { name: "笔记内容" });
  await input.fill("未保存的想法");

  await page.mouse.move(400, 22);
  await page.mouse.down();
  await page.mouse.move(460, 70, { steps: 5 });
  await page.mouse.up();
  await page.mouse.dblclick(400, 22);
  await expect(input).toHaveValue("未保存的想法");
  await expect(input).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
});

test("macOS 桌面端的学习抽屉紧贴标题栏下沿并铺满剩余高度", async ({ page }) => {
  await openReader(page);
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await expect(drawer).toBeVisible();
  const box = await drawer.boundingBox();
  expect(box).toMatchObject({ y: 44, height: 556 });
});

test("macOS 浏览器中的遮罩仍覆盖整个页面", async ({ page }) => {
  await page.goto("/");
  const help = page.getByRole("button", { name: "使用帮助" });
  await help.click();
  const overlay = page.locator('[data-slot="dialog-overlay"]');
  await expect(overlay).toHaveCSS("top", "0px");
  await overlay.click({ position: { x: 400, y: 22 } });
  await expect(overlay).toBeHidden();
  await expect(help).toBeFocused();
});
