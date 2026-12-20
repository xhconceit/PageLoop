import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { scannedPdf } from "./scanned-pdf";

async function openScan(page: Page, scan?: Buffer) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "扫描教材.pdf",
    mimeType: "application/pdf",
    buffer: scan ?? (await scannedPdf(page)),
  });
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const sheet = page.getByRole("figure", { name: "PDF 原版第 1 页" });
  await expect(sheet.locator("canvas")).toBeVisible();
  const start = page.getByRole("button", { name: "框选", exact: true });
  const surface = page.getByRole("button", { name: "框选 PDF 区域" });
  const editor = page.getByRole("dialog", { name: "图片摘录" });
  const input = editor.getByRole("textbox", { name: "笔记内容" });
  return { sheet, start, surface, editor, input };
}

test("误关图片摘录后跨页继续草稿，保存到原页且保留当前页", async ({ page }) => {
  const { start, surface, editor, input } = await openScan(page);
  await start.press("Enter");
  await surface.press("ArrowRight");
  await surface.press("Enter");
  await input.fill("第一页的示意图");
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  const panel = page.getByRole("region", { name: "笔记", exact: true });
  const resume = panel.getByRole("button", { name: "继续草稿" });
  await resume.press("Enter");
  await expect(input).toHaveValue("第一页的示意图");
  await expect(editor.getByRole("img", { name: "第 1 页图片摘录" })).toBeVisible();
  await editor.getByRole("button", { name: "保存摘录" }).press("Enter");
  await expect(resume).toHaveCount(0);
  await expect(panel.getByRole("img", { name: "第 1 页图片摘录" })).toBeVisible();
  await expect(panel).toContainText("第一页的示意图");
  await expect(page.getByRole("figure", { name: "PDF 原版第 2 页" })).toBeVisible();
});

test("低分辨率扫描件整页识别保留大字中文标题", async ({ page }) => {
  // 固定 600 × 400 的 JPEG 页面，避免测试机器缺少中文字体改变识别输入。
  const file = await readFile(new URL("../../../tests/fixtures/scan-zh.pdf", import.meta.url));
  const { start, editor, input } = await openScan(page, file);
  await start.click();
  await page.getByRole("button", { name: "整页", exact: true }).click();
  await editor.getByRole("button", { name: "识别文字" }).click();
  await expect(editor.getByRole("status")).toContainText("已追加", { timeout: 15000 });
  await expect(input).toHaveValue(/路由选择入门\s+默认路由/);
});

test("反向框选扫描区域，本机识别追加到草稿，跨页回看时框选跟随缩放", async ({ page }) => {
  const remotes: string[] = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith("http://127.0.0.1:")) {
      remotes.push(request.url());
    }
  });
  const { sheet, start, surface, editor, input } = await openScan(page);
  await start.click();
  const bounds = await surface.boundingBox();
  if (!bounds) {
    throw new Error("未进入框选");
  }
  await page.mouse.move(bounds.x + bounds.width * 0.9, bounds.y + bounds.height * 0.68);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.1, bounds.y + bounds.height * 0.32, {
    steps: 4,
  });
  await page.mouse.up();
  await expect(editor.getByRole("img").locator("canvas")).toBeVisible();
  await input.fill("重点");
  await editor.getByRole("button", { name: "识别文字" }).click();
  await expect(input).toHaveValue(/重点\nSCANNED PAGE 1/i, { timeout: 15000 });
  expect(remotes).toEqual([]);
  await editor.getByRole("button", { name: "保存摘录" }).click();
  await expect(start).toBeFocused();
  await expect(sheet.getByRole("button", { name: /编辑摘录笔记.*图片摘录/ })).toBeVisible();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await page.getByRole("button", { name: "PDF 缩放" }).click();
  await page.getByRole("button", { name: "150%" }).click();
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  const panel = page.getByRole("region", { name: "笔记", exact: true });
  await expect(panel.getByRole("img", { name: "第 1 页图片摘录" }).locator("canvas")).toBeVisible();
  await expect(panel).toContainText("重点");
  await panel.getByRole("button", { name: "跳到原文" }).click();
  const marker = sheet.locator("[data-pdf-area][data-note-source]");
  await expect(marker).toBeInViewport();
  expect(
    await marker.evaluate(
      (element) =>
        element.getBoundingClientRect().width /
        (element.parentElement?.getBoundingClientRect().width ?? 1),
    ),
  ).toBeCloseTo(0.8, 2);
});

test("窄屏用键盘取消、调整并直接保存图片，整页识别可取消后再运行", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  const { start, surface, editor, input, sheet } = await openScan(page);
  await start.press("Enter");
  await expect(surface).toBeFocused();
  await surface.press("Escape");
  await expect(start).toBeFocused();
  await start.press("Enter");
  await surface.press("ArrowRight");
  await surface.press("Shift+ArrowDown");
  await surface.press("Enter");
  await expect(input).toBeFocused();
  await editor.getByRole("button", { name: "保存摘录" }).press("Enter");
  await expect(start).toBeFocused();
  await sheet.getByRole("button", { name: /图片摘录/ }).press("Enter");
  await expect(input).toHaveValue("");
  await page.keyboard.press("Escape");
  await start.click();
  await page.getByRole("button", { name: "整页", exact: true }).click();
  const recognize = editor.getByRole("button", { name: "识别文字" });
  await recognize.click();
  await editor.getByRole("button", { name: "取消识别" }).click();
  await expect(editor.getByRole("status")).toContainText("已取消");
  await recognize.click();
  await expect(input).toHaveValue(/SCANNED PAGE 1/i, { timeout: 15000 });
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await expect(sheet.locator("[data-pdf-area]")).toHaveCount(1);
});

test("同一高度的图片摘录可在页边列表中查看缩略图并分别编辑", async ({ page }) => {
  const { sheet, start, surface, editor, input } = await openScan(page);
  for (const key of ["ArrowLeft", "ArrowRight"]) {
    await start.press("Enter");
    await surface.press(key);
    await surface.press("Enter");
    await editor.getByRole("button", { name: "保存摘录" }).click();
    await expect(start).toBeFocused();
  }
  const marker = sheet.getByRole("button", { name: "查看 2 条摘录笔记" });
  await marker.click();
  const list = page.getByRole("dialog", { name: "选择摘录笔记" });
  await expect(list.getByRole("img").locator("canvas")).toHaveCount(2);
  await list.getByRole("button", { name: /图片摘录 2/ }).press("Enter");
  await input.fill("右侧的配图");
  await editor.getByRole("button", { name: "保存摘录" }).click();
  await expect(marker).toBeFocused();
  await marker.click();
  await expect(list.getByRole("button", { name: /图片摘录 2/ })).toContainText("右侧的配图");
});

test("反向拖回有页边摘录的整页时，预览和落稳后的书页等宽", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const { sheet, start, surface, input, editor } = await openScan(page);
  await page.getByRole("button", { name: "PDF 显示方式" }).click();
  await page.getByRole("button", { name: "适合整页" }).click();
  await start.press("Enter");
  await surface.press("Enter");
  await input.fill("页边摘录");
  await editor.getByRole("button", { name: "保存摘录" }).click();
  await expect(sheet.getByRole("button", { name: /图片摘录/ })).toBeVisible();
  await page.getByRole("button", { name: "下一页", exact: true }).press("Enter");
  await expect(
    page.getByRole("figure", { name: "PDF 原版第 2 页" }).locator("canvas"),
  ).toBeVisible();
  await page.mouse.move(60, 320);
  await page.mouse.down();
  await page.mouse.move(280, 320, { steps: 10 });
  const canvases = page.getByRole("region", { name: "教材阅读" }).locator("canvas");
  await expect(canvases).toHaveCount(2);
  const preview = await canvases.last().evaluate((el) => el.getBoundingClientRect().width);
  await page.mouse.up();
  await expect(sheet.locator("canvas")).toBeVisible();
  expect(await sheet.evaluate((el) => el.getBoundingClientRect().width)).toBeCloseTo(preview, 0);
});
