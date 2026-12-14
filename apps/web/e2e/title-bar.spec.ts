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

async function importBook(page: Page) {
  await page.getByRole("button", { name: "导入学习资料" }).click();
  await page.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "路由.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("1.1 默认路由\n没有更具体的匹配时才使用默认路由。"),
  });
  await page.getByRole("button", { name: "开始学习" }).click();
  await expect(page.getByRole("article")).toBeVisible();
}

async function openRemoval(page: Page) {
  await importBook(page);
  await page.getByRole("link", { name: "首页" }).click();
  const remove = page.getByRole("button", { name: "移除教材" });
  await remove.click();
  await expect(page.getByRole("dialog", { name: "确认移除教材？" })).toBeVisible();
  return remove;
}

test("macOS 桌面端用空格切换深色模式，按钮名称不变并显示按下状态", async ({ page }) => {
  await openDesktop(page);
  const toggle = page.getByRole("button", { name: "深色模式", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveText("深色模式");
});

test("macOS 桌面端的遮罩从标题栏下方开始，点击遮罩取消移除教材", async ({ page }) => {
  await openDesktop(page);
  const bottom = await page.getByRole("banner").evaluate((el) => el.getBoundingClientRect().bottom);
  const remove = await openRemoval(page);
  const overlay = page.locator('[data-slot="dialog-overlay"]');
  await expect(overlay).toHaveCSS("top", `${bottom}px`);
  await overlay.click({ position: { x: 8, y: 8 } });
  await expect(remove).toBeFocused();
});

test("macOS 桌面端拖动和双击标题栏时保留笔记草稿与输入焦点", async ({ page }) => {
  await openDesktop(page);
  await importBook(page);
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
  await openDesktop(page);
  await importBook(page);
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await expect(drawer).toBeVisible();
  const box = await drawer.boundingBox();
  expect(box).toMatchObject({ y: 44, height: 556 });
});

test("macOS 浏览器中的遮罩仍覆盖整个页面", async ({ page }) => {
  await page.goto("/");
  const remove = await openRemoval(page);
  const overlay = page.locator('[data-slot="dialog-overlay"]');
  await expect(overlay).toHaveCSS("top", "0px");
  await overlay.click({ position: { x: 400, y: 22 } });
  await expect(overlay).toBeHidden();
  await expect(remove).toBeFocused();
});
