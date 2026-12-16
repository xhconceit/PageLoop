import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

import { openDesktop } from "./desktop-storage";

test.use({
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
  viewport: { width: 800, height: 600 },
  reducedMotion: "reduce",
});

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

test("macOS 桌面端滚动时窗口内容保持固定，放大 PDF 后仍能横滚原页", async ({ page }) => {
  const viewport = { width: 1512, height: 889 };
  await page.setViewportSize(viewport);
  await openDesktop(page);
  await page.getByRole("button", { name: "导入学习资料" }).click();
  await page
    .getByLabel("同时选择教材和题库")
    .setInputFiles([
      fileURLToPath(new URL("../../../examples/路由选择入门.pdf", import.meta.url)),
      fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url)),
    ]);
  await page.getByRole("button", { name: "开始学习" }).click();
  const reader = page.getByRole("region", { name: "教材正文" });
  await expect(reader.getByRole("figure").locator("canvas")).toBeVisible();
  // Chromium 无法模拟 WKWebView 的弹性位移，直接核对视口实际采用的滚动策略。
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-x", "none");
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "none");
  await page.getByRole("region", { name: "练习内容" }).hover();
  await page.mouse.wheel(200, 0);
  await page.mouse.wheel(0, 200);
  await page.getByRole("button", { name: "PDF 缩放" }).click();
  await page.getByRole("button", { name: "200%" }).click();
  await expect
    .poll(() => reader.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeGreaterThan(0);
  await reader.hover();
  await page.mouse.wheel(200, 0);
  await expect.poll(() => reader.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  const pager = page.getByRole("navigation", { name: "教材页码" });
  await expect(pager.getByRole("status")).toHaveText("1 / 2 页");
  expect(await page.getByRole("banner").boundingBox()).toMatchObject({ x: 0, y: 0 });
  const rail = page.getByRole("navigation", { name: "学习工具" });
  expect(await rail.evaluate((el) => el.getBoundingClientRect().right)).toBe(viewport.width);
});

test("macOS 浏览器中的遮罩仍覆盖整个页面", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-x", "auto");
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "auto");
  const remove = await openRemoval(page);
  const overlay = page.locator('[data-slot="dialog-overlay"]');
  await expect(overlay).toHaveCSS("top", "0px");
  await overlay.click({ position: { x: 400, y: 22 } });
  await expect(overlay).toBeHidden();
  await expect(remove).toBeFocused();
});
