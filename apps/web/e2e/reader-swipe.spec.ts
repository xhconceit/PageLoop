import { expect, type Locator, type Page, test } from "@playwright/test";
import { scannedPdf } from "./scanned-pdf";

test.use({ hasTouch: true, viewport: { width: 390, height: 720 } });

async function openBook(page: Page, kind: "text" | "scan") {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const sections = ["1.1 第一节", "1.2 第二节", "1.3 第三节"].map(
    (title) => `${title}\n${"按住正文可以选择文字。".repeat(80)}`,
  );
  await dialog
    .getByLabel("教材文件", { exact: true })
    .setInputFiles(
      kind === "scan"
        ? { name: "扫描教材.pdf", mimeType: "application/pdf", buffer: await scannedPdf(page) }
        : { name: "教材.txt", mimeType: "text/plain", buffer: Buffer.from(sections.join("\n\n")) },
    );
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const reader = page.getByRole("region", { name: "教材正文" });
  const status = page.getByRole("navigation", { name: /教材页码|教材小节/ }).getByRole("status");
  await expect(status).toHaveText(kind === "scan" ? "1 / 2 页" : "1 / 3 节");
  if (kind === "scan") {
    await reader.getByRole("figure").locator("canvas").waitFor();
  }
  return { reader, status };
}

// 让浏览器处理真实触摸滚动和 pointercancel，合成 PointerEvent 无法验证这两项。
async function swipe(
  reader: Locator,
  dx: number,
  dy = 0,
  end: "touchCancel" | "touchEnd" = "touchEnd",
) {
  const session = await reader.page().context().newCDPSession(reader.page());
  const center = await reader.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 4 };
  });
  const point = (offset: number) => ({ x: center.x + dx * offset, y: center.y + dy * offset });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [point(-0.5)],
  });
  await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [center] });
  await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(0.5)] });
  await session.send("Input.dispatchTouchEvent", { type: end, touchPoints: [] });
  await session.detach();
}

test("手指左右滑动逐节翻阅，首页右滑、取消和上下滚动不翻节", async ({ page }) => {
  const { reader, status } = await openBook(page, "text");
  await swipe(reader, 200);
  await expect(status).toHaveText("1 / 3 节");
  await swipe(reader, -200, 0, "touchCancel");
  await expect(status).toHaveText("1 / 3 节");
  await swipe(reader, -200);
  await expect(status).toHaveText("2 / 3 节");
  await swipe(reader, 200);
  await expect(status).toHaveText("1 / 3 节");
  await swipe(reader, -80, -220);
  await expect.poll(() => reader.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(status).toHaveText("1 / 3 节");
});

test("按住扫描页横拖，松开才翻页，末页左滑停在原页", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  const sheet = reader.getByRole("figure");
  const box = await sheet.boundingBox();
  if (!box) {
    throw new Error("扫描页未显示");
  }
  const y = box.y + box.height / 3;
  await page.mouse.move(box.x + box.width * 0.8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, y, { steps: 5 });
  await expect(status).toHaveText("1 / 2 页");
  await page.mouse.up();
  await expect(status).toHaveText("2 / 2 页");
  await expect(sheet.locator("canvas")).toBeVisible();
  await swipe(sheet, -200);
  await expect(status).toHaveText("2 / 2 页");
  await swipe(sheet, 200);
  await expect(status).toHaveText("1 / 2 页");
});

test("手指向左框选扫描页可以摘录，不切换教材页", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  await page.getByRole("button", { name: "框选", exact: true }).click();
  await swipe(reader.getByRole("button", { name: "框选 PDF 区域" }), -200, 50);
  const editor = page.getByRole("dialog", { name: "图片摘录" });
  await expect(editor.getByRole("img").locator("canvas")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(status).toHaveText("1 / 2 页");
});

test("放大 PDF 后手指横滑平移画面，保留当前页", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  await page.getByRole("button", { name: "PDF 缩放" }).click();
  await page.getByRole("button", { name: "200%" }).click();
  await expect
    .poll(() => reader.evaluate((element) => element.scrollWidth - element.clientWidth))
    .toBeGreaterThan(0);
  await swipe(reader, -200);
  await expect.poll(() => reader.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await expect(status).toHaveText("1 / 2 页");
});

test("按住正文向左选字时仍能标注，保持在当前节", async ({ page }) => {
  const { reader, status } = await openBook(page, "text");
  const line = await reader.getByText("按住正文可以选择文字").evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const rect = range.getClientRects()[0];
    if (!rect) {
      throw new Error("正文未显示");
    }
    return { left: rect.left, right: rect.right, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(line.right - 4, line.y);
  await page.mouse.down();
  await page.mouse.move(line.left + 4, line.y, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("group", { name: "阅读标注" })).toBeVisible();
  await expect(status).toHaveText("1 / 3 节");
});
