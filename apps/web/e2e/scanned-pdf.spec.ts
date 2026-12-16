import { expect, type Locator, type Page, test } from "@playwright/test";
import { scannedPdf } from "./scanned-pdf";

async function openBook(page: Page, mixed = false) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const questions = [
    {
      section: mixed ? "1.2 Text layer" : "第 2 页",
      prompt: "图中左上角是什么颜色？",
      referenceAnswer: "绿色",
    },
  ];
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([
    {
      name: "扫描教材.pdf",
      mimeType: "application/pdf",
      buffer: await scannedPdf(page, { mixed }),
    },
    {
      name: "配套练习.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ questions })),
    },
  ]);
  const start = dialog.getByRole("button", { name: "开始学习" });
  await expect(start).toBeEnabled();
  await start.click();
}

async function checkScan(sheet: Locator, color: "blue" | "green") {
  const canvas = sheet.locator("canvas");
  await expect(canvas).toBeVisible();
  const pixel = await canvas.evaluate((element) => {
    if (!(element instanceof HTMLCanvasElement)) {
      throw new Error("未找到原页画布");
    }
    const data = element.getContext("2d")?.getImageData(10, 10, 1, 1).data;
    if (!data) {
      throw new Error("无法读取扫描页颜色");
    }
    return { red: data[0], green: data[1], blue: data[2] };
  });
  expect(pixel.red).toBeLessThan(10);
  expect(pixel[color]).toBeGreaterThan(color === "blue" ? 240 : 110);
}

test("扫描件翻页期间始终保留已绘制的书页，下一页画好后只显示新页", async ({ page }) => {
  await openBook(page);
  const reader = page.getByRole("region", { name: "教材正文" });
  await checkScan(reader.getByRole("figure"), "blue");
  // 换页时可能在两个动画帧之间完成绘制，也要检查新页面挂载时是否先露出空白。
  const watch = await reader.evaluateHandle((element) => {
    const gaps: string[] = [];
    function check() {
      const painted = Array.from(element.querySelectorAll("canvas")).some((canvas) => {
        const bounds = canvas.getBoundingClientRect();
        return bounds.width > 0 && bounds.height > 0 && canvas.checkVisibility();
      });
      if (!painted) {
        gaps.push(element.querySelector("figure") ? "空白纸张" : "书页消失");
      }
    }
    const observer = new MutationObserver(check);
    observer.observe(element, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      return gaps;
    };
  });
  await page.getByRole("button", { name: "下一页", exact: true }).press("Enter");
  await checkScan(reader.getByRole("figure", { name: "PDF 原版第 2 页" }), "green");
  expect(await watch.evaluate((stop) => stop())).toEqual([]);
  await expect(reader.locator("canvas")).toHaveCount(1);
});

test("纯扫描 PDF 保留原图、缩放和页码关联，重开能回到记笔记的页面", async ({ page }) => {
  await openBook(page);
  const first = page.getByRole("figure", { name: "PDF 原版第 1 页" });
  const second = page.getByRole("figure", { name: "PDF 原版第 2 页" });
  await checkScan(first, "blue");
  const width = await first.evaluate((el) => el.clientWidth);
  await page.getByRole("button", { name: "PDF 缩放" }).press("Enter");
  await page.getByRole("button", { name: "150%" }).press("Enter");
  await expect.poll(() => first.evaluate((el) => el.clientWidth)).toBeGreaterThan(width * 1.4);
  await page.getByRole("button", { name: "下一页", exact: true }).press("Enter");
  await checkScan(second, "green");
  await expect(page.getByRole("region", { name: "配套练习" })).toContainText(
    "图中左上角是什么颜色？",
  );
  await page.getByRole("button", { name: "记笔记", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "添加笔记" });
  await editor.getByRole("textbox", { name: "笔记内容" }).fill("比较这两页的色块");
  await editor.getByRole("button", { name: "保存笔记" }).click();
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续阅读与做题" }).click();
  await checkScan(second, "green");
  await page.getByRole("button", { name: "编辑笔记", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "笔记内容" })).toHaveValue("比较这两页的色块");
});

test("扫描和文字混排的 PDF 仍可选中文字，用标题匹配题目", async ({ page }) => {
  await openBook(page, true);
  await checkScan(page.getByRole("figure", { name: "PDF 原版第 1 页" }), "blue");
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  const second = page.getByRole("figure", { name: "PDF 原版第 2 页" });
  await checkScan(second, "green");
  await expect(page.getByRole("region", { name: "配套练习" })).toContainText(
    "图中左上角是什么颜色？",
  );
  await second.getByText("1.2 Text layer", { exact: true }).selectText();
  await page.getByRole("group", { name: "阅读标注" }).getByRole("button", { name: "高亮" }).click();
  await expect(second.locator("mark")).toHaveText("1.2 Text layer");
});
