import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { scannedPdf } from "./scanned-pdf";

async function openPdf(page: Page, scan = false) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog
    .getByLabel("教材文件", { exact: true })
    .setInputFiles(
      scan
        ? { name: "扫描页.pdf", mimeType: "application/pdf", buffer: await scannedPdf(page) }
        : fileURLToPath(new URL("../../../examples/路由选择入门.pdf", import.meta.url)),
    );
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const reader = page.getByRole("region", { name: "教材正文" });
  const sheet = reader.getByRole("figure");
  await expect(sheet.locator("canvas")).toBeVisible();
  const display = page.getByRole("button", { name: "PDF 显示方式" });
  const option = (name: string) => page.getByRole("button", { name, exact: true });
  return { reader, sheet, display, option };
}

test("续读放大的 PDF 时等原页就绪再恢复水平和垂直位置", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  const { reader, sheet, option } = await openPdf(page);
  await option("PDF 缩放").click();
  await option("200%").click();
  await expect
    .poll(() => reader.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeGreaterThan(200);
  await reader.evaluate((el) => el.scrollTo(200, 100));
  await expect(reader).toHaveJSProperty("scrollTop", 100);
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续阅读" }).click();
  await expect(sheet.locator("canvas")).toBeVisible();
  await expect(reader).toHaveJSProperty("scrollLeft", 200);
  await expect(reader).toHaveJSProperty("scrollTop", 100);
});

test("键盘选择整页，随窗口缩放并保留夜间纸张，回到原版仍使用先前的缩放", async ({ page }) => {
  await page.setViewportSize({ width: 1050, height: 525 });
  const { reader, sheet, display, option } = await openPdf(page);
  await option("PDF 缩放").click();
  await option("150%").click();
  await display.press("Enter");
  await expect(option("原版阅读")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(option("适合整页")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(display).toBeFocused();
  await expect(option("PDF 缩放")).toHaveText("150%");
  await display.press("Enter");
  await page.getByRole("checkbox", { name: "夜间纸张" }).check();
  await option("适合整页").press("Enter");
  await expect(display).toBeFocused();
  await expect(sheet).toBeInViewport({ ratio: 1 });
  await expect.poll(() => reader.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await expect
    .poll(() =>
      sheet.locator("canvas").evaluate((el) => getComputedStyle(el.parentElement ?? el).filter),
    )
    .toContain("invert");
  await page.setViewportSize({ width: 320, height: 595 });
  await expect.poll(() => reader.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await expect(sheet).toBeInViewport({ ratio: 1 });
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续阅读" }).click();
  await display.click();
  await expect(option("适合整页")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("checkbox", { name: "夜间纸张" })).toBeChecked();
  await option("原版阅读").click();
  await expect(option("PDF 缩放")).toHaveText("150%");
});

test("窄屏用键盘切换翻页效果，原版与整页共用选择，重新打开教材后保留", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 595 });
  const { display, option } = await openPdf(page);
  const effects = page.getByRole("group", { name: "翻页效果" });
  const selected = effects.getByRole("button", { pressed: true });
  await display.press("Enter");
  await expect(option("原版阅读")).toBeFocused();
  await expect(selected).toHaveAccessibleName("平移");
  await expect(page.getByRole("checkbox", { name: "夜间纸张" })).toBeInViewport({ ratio: 1 });
  await option("平移").press("Tab");
  await expect(option("覆盖")).toBeFocused();
  await expect(option("覆盖")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Enter");
  await expect(selected).toHaveAccessibleName("覆盖");
  await page.keyboard.press("Escape");
  await expect(display).toBeFocused();

  await display.click();
  await option("适合整页").click();
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续阅读" }).click();
  await display.click();
  await expect(option("适合整页")).toHaveAttribute("aria-pressed", "true");
  await expect(selected).toHaveAccessibleName("覆盖");
  await option("无动画").click();
  await expect(selected).toHaveAccessibleName("无动画");
  await option("文字重排").click();
  await display.click();
  await expect(option("文字重排")).toHaveAttribute("aria-pressed", "true");
  await expect(effects).toBeHidden();
});

test("PDF 文字重排可调字号、标注和翻页，切换原版时位置与标注一致", async ({ page }) => {
  const { reader, sheet, display, option } = await openPdf(page);
  await option("下一页").click();
  await display.click();
  await option("文字重排").click();
  await expect(sheet).toHaveCount(0);
  await expect(option("框选")).toHaveCount(0);
  const line = reader.locator("p").filter({ hasText: "优先选择前缀最长的那一条" });
  const font = await line.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await option("正文字号").click();
  await option("特大").click();
  expect(await line.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(
    font,
  );
  await line.selectText();
  await option("高亮").click();
  await expect(line.locator("mark").first()).toBeVisible();
  await display.click();
  await option("原版阅读").click();
  await expect(sheet).toHaveAccessibleName("PDF 原版第 2 页");
  await expect(sheet.locator("mark").first()).toBeVisible();
  await display.click();
  await option("文字重排").click();
  await option("上一页").click();
  await expect(reader).toContainText("当目的地址没有匹配");
  await expect(sheet).toHaveCount(0);
});

test("扫描件按当前页识别为文字，从图片笔记跳回原版并定位", async ({ page }) => {
  const { reader, sheet, display, option } = await openPdf(page, true);
  await option("框选").click();
  await option("整页").click();
  await option("保存摘录").click();
  await display.click();
  await option("文字重排").click();
  await expect(reader).toContainText(/SCANNED PAGE 1/i, { timeout: 15000 });
  await expect(sheet).toHaveCount(0);
  await option("下一页").click();
  await expect(reader).not.toContainText(/SCANNED PAGE 1/i);
  await expect(reader).toContainText(/SCANNED PAGE 2/i, { timeout: 15000 });
  await option("笔记").click();
  await option("跳到原文").click();
  await expect(sheet).toHaveAccessibleName("PDF 原版第 1 页");
  await expect(sheet.locator("[data-pdf-area][data-note-source]")).toBeInViewport();
});
