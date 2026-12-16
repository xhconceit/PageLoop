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
  // 为 Chromium 计算松手速度提供连续采样，防止两次触摸事件合并后出现反向惯性。
  for (let i = 1; i <= 6; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [point(i / 6 - 0.5)],
    });
  }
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

test("整页阅读时在扫描页上横滚到下一页，在页边留白反向横滚返回", async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 889 });
  const { reader, status } = await openBook(page, "scan");
  await page.getByRole("button", { name: "PDF 显示方式" }).click();
  await page.getByRole("button", { name: "适合整页" }).click();
  const sheet = reader.getByRole("figure");
  await sheet.hover();
  await page.mouse.wheel(160, 0);
  await expect(status).toHaveText("2 / 2 页");
  await expect(sheet.locator("canvas")).toBeVisible();
  await reader.hover({ position: { x: 12, y: 180 } });
  await page.mouse.wheel(-160, 0);
  await expect(status).toHaveText("1 / 2 页");
});

test("指针停在书页上连续横滚时，正文保留焦点并能从同一位置反向翻回", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  await reader.focus();
  await reader.getByRole("figure").hover();
  await page.mouse.wheel(160, 0);
  await expect(status).toHaveText("2 / 2 页");
  await expect(reader).toBeFocused();
  await page.mouse.wheel(-160, 0);
  await expect(status).toHaveText("1 / 2 页");
  await expect(reader).toBeFocused();
});

test("触控板横滑到半页再反向拉回，两页同步移动且不切换页码", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  const pane = page.getByRole("region", { name: "教材阅读" });
  const movement = await pane.evaluate((element) => {
    const area = element.querySelector("figure");
    if (!area) {
      throw new Error("扫描页未显示");
    }
    const start = area.getBoundingClientRect().left;
    function wheel(deltaX: number) {
      area?.dispatchEvent(new WheelEvent("wheel", { deltaX, bubbles: true, cancelable: true }));
    }
    wheel(80);
    wheel(120);
    const positions = Array.from(element.querySelectorAll("canvas"), (canvas) =>
      Math.round(canvas.getBoundingClientRect().left - start),
    );
    wheel(-140);
    const back = Math.round(area.getBoundingClientRect().left - start);
    wheel(-60);
    return { positions, back };
  });
  expect(movement.positions).toEqual([-200, 190]);
  expect(movement.back).toBe(-60);
  await expect(pane.locator("canvas")).toHaveCount(1);
  await expect(reader.getByRole("figure")).toHaveAccessibleName("PDF 原版第 1 页");
  await expect(status).toHaveText("1 / 2 页");
});

test("系统减少动态效果时横拖仍可翻页，拖动期间书页不移动", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { reader, status } = await openBook(page, "scan");
  const sheet = reader.getByRole("figure");
  const box = await sheet.boundingBox();
  if (!box) {
    throw new Error("扫描页未显示");
  }
  await page.mouse.move(box.x + 240, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 70, box.y + 60, { steps: 5 });
  expect(await sheet.boundingBox()).toEqual(box);
  await page.mouse.up();
  await expect(status).toHaveText("2 / 2 页");
});

test("整页覆盖只移动新页，反向拉回后切到无动画仍能拖动翻页", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  const display = page.getByRole("button", { name: "PDF 显示方式" });
  await display.click();
  await page.getByRole("button", { name: "覆盖", exact: true }).click();
  await page.getByRole("button", { name: "适合整页" }).click();
  const sheet = reader.getByRole("figure");
  const pages = page.getByRole("region", { name: "教材阅读" }).locator("canvas");
  await sheet.hover();
  const before = await sheet.evaluate((el) => el.getBoundingClientRect().left);
  await page.mouse.move(310, 300);
  await page.mouse.down();
  await page.mouse.move(110, 300, { steps: 5 });
  await expect(pages).toHaveCount(2);
  expect(await sheet.evaluate((el) => el.getBoundingClientRect().left)).toBeCloseTo(before, 0);
  expect(await pages.last().evaluate((el) => el.getBoundingClientRect().left)).toBeCloseTo(
    before + 190,
    0,
  );
  await page.mouse.move(300, 300);
  await page.mouse.up();
  await expect(pages).toHaveCount(1);
  await expect(status).toHaveText("1 / 2 页");

  await display.click();
  await page.getByRole("button", { name: "无动画", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.mouse.move(310, 300);
  await page.mouse.down();
  await page.mouse.move(110, 300, { steps: 5 });
  expect(await pages.count()).toBe(1);
  expect(await sheet.evaluate((el) => el.getBoundingClientRect().left)).toBeCloseTo(before, 0);
  await expect(status).toHaveText("1 / 2 页");
  await page.mouse.up();
  await expect(status).toHaveText("2 / 2 页");
  await expect(sheet.locator("canvas")).toBeVisible();
});

test("用底部箭头翻页也遵循覆盖设置，系统减少动态效果时直接切换", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  const pane = page.getByRole("region", { name: "教材阅读" });
  await page.getByRole("button", { name: "PDF 显示方式" }).click();
  await page.getByRole("button", { name: "覆盖", exact: true }).click();
  await page.keyboard.press("Escape");

  // 在新画布挂载的同一帧记录位置，避免等到动画结束后才检查。
  async function turn(label: string, pageNumber: number) {
    const sample = await pane.evaluateHandle((element) => {
      const positions: number[] = [];
      const watch = new MutationObserver(() => {
        if (element.querySelector("figure canvas")) {
          watch.disconnect();
          for (const canvas of element.querySelectorAll("canvas")) {
            positions.push(canvas.getBoundingClientRect().left);
          }
        }
      });
      watch.observe(element, { childList: true, subtree: true });
      return positions;
    });
    await page.getByRole("button", { name: label, exact: true }).press("Enter");
    await expect(status).toHaveText(`${pageNumber} / 2 页`);
    await expect(reader.getByRole("figure").locator("canvas")).toBeVisible();
    await expect(pane.locator("canvas")).toHaveCount(1);
    return sample.jsonValue();
  }

  const left = await reader.getByRole("figure").evaluate((el) => el.getBoundingClientRect().left);
  const [incoming, outgoing] = await turn("下一页", 2);
  expect(outgoing).toBeCloseTo(left, 0);
  expect(incoming).toBeGreaterThan(left);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await turn("上一页", 1)).toEqual([left]);
});

test("正文斜向下滚动不翻节，横滚可翻到下一节", async ({ page }) => {
  const { reader, status } = await openBook(page, "text");
  await reader.hover();
  await page.mouse.wheel(80, 240);
  await expect.poll(() => reader.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(status).toHaveText("1 / 3 节");
  await page.mouse.wheel(160, 0);
  await expect(status).toHaveText("2 / 3 节");
  await expect(reader).toHaveJSProperty("scrollTop", 0);
});

test("拖动扫描页时相邻页跟随手势移入，拖回后松开停在当前页", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  const sheet = reader.getByRole("figure");
  const box = await sheet.boundingBox();
  if (!box) {
    throw new Error("扫描页未显示");
  }
  const x = box.x + box.width * 0.8;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 170, y, { steps: 8 });
  await expect
    .poll(() => sheet.evaluate((el) => el.getBoundingClientRect().left))
    .toBeLessThan(box.x - 135);
  const pages = page.getByRole("region", { name: "教材阅读" }).locator("canvas");
  await expect(pages).toHaveCount(2);
  await expect(pages.last()).toBeInViewport();
  await expect(status).toHaveText("1 / 2 页");
  await page.mouse.move(x - 20, y, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => sheet.evaluate((el) => el.getBoundingClientRect().left))
    .toBeCloseTo(box.x, 0);
  await expect(pages).toHaveCount(1);
  await expect(status).toHaveText("1 / 2 页");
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

test("整页双指横滑可以停住，反向收手和抬指后的惯性都不会强行翻页", async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 889 });
  const { reader, status } = await openBook(page, "scan");
  await page.getByRole("button", { name: "PDF 显示方式" }).click();
  await page.getByRole("button", { name: "适合整页" }).click();
  const sheet = reader.getByRole("figure");
  await sheet.hover();
  const start = await sheet.evaluate((element) => element.getBoundingClientRect().left);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await reader.evaluate((element) => {
    window.dispatchEvent(new CustomEvent("pageloop-scroll-phase", { detail: "begin" }));
    element.dispatchEvent(new WheelEvent("wheel", { deltaX: 400, bubbles: true }));
  });
  // 模拟用户手指还在触控板上，停顿半秒后才决定拉回。
  await page.clock.runFor(500);
  expect(await sheet.evaluate((element) => element.getBoundingClientRect().left)).toBeCloseTo(
    start - 400,
    0,
  );
  await expect(status).toHaveText("1 / 2 页");
  await reader.evaluate((element) => {
    element.dispatchEvent(new WheelEvent("wheel", { deltaX: -240, bubbles: true }));
    window.dispatchEvent(new CustomEvent("pageloop-scroll-phase", { detail: "end" }));
    element.dispatchEvent(new WheelEvent("wheel", { deltaX: 330, bubbles: true }));
  });
  await page.clock.resume();
  await expect(page.getByRole("region", { name: "教材阅读" }).locator("canvas")).toHaveCount(1);
  await expect(status).toHaveText("1 / 2 页");
  expect(await sheet.evaluate((element) => element.getBoundingClientRect().left)).toBeCloseTo(
    start,
    0,
  );
});

test("整页回弹时再次滑动从眼前的位置接续，不瞬移到起点", async ({ page }) => {
  const { reader, status } = await openBook(page, "scan");
  await page.getByRole("button", { name: "PDF 显示方式" }).click();
  await page.getByRole("button", { name: "适合整页" }).click();
  await reader.getByRole("figure").hover();
  const positions = await reader.evaluate((element) => {
    function phase(detail: string) {
      window.dispatchEvent(new CustomEvent("pageloop-scroll-phase", { detail }));
    }
    function wheel(deltaX: number) {
      element.dispatchEvent(new WheelEvent("wheel", { deltaX, bubbles: true }));
    }
    const start = element.getBoundingClientRect().left;
    phase("begin");
    wheel(140);
    phase("cancel");
    const before = element.getBoundingClientRect().left;
    phase("begin");
    wheel(-22);
    const after = element.getBoundingClientRect().left;
    phase("cancel");
    return { start, before, after };
  });
  expect(positions.before).toBeCloseTo(positions.start - 140, 0);
  expect(positions.after).toBeCloseTo(positions.before + 22, 0);
  await expect
    .poll(() => reader.evaluate((el) => el.getBoundingClientRect().left))
    .toBeCloseTo(positions.start, 0);
  await expect(status).toHaveText("1 / 2 页");
});
