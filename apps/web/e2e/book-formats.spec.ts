import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const example = (extension: string) =>
  fileURLToPath(new URL(`../../../examples/路由选择入门.${extension}`, import.meta.url));
const firstLine = "当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。";

async function start(page: Page, extension: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByText(/拖放/).drop({ files: [example(extension), example("json")] });
  await dialog.getByRole("button", { name: "开始学习" }).click();
  return {
    article: page.getByRole("article"),
    practice: page.getByRole("region", { name: "配套练习" }),
    home: page.getByRole("link", { name: "首页" }),
  };
}

for (const format of ["DOCX", "EPUB"]) {
  test(`${format} 按目录切换正文与题目，资料库显示格式并恢复本书阅读位置`, async ({ page }) => {
    const { article, practice, home } = await start(page, format.toLowerCase());
    await expect(article).toContainText(firstLine);
    await page.getByRole("button", { name: "目录", exact: true }).click();
    await page.getByRole("button", { name: "1.2 最长前缀匹配" }).click();
    await expect(article).toContainText("路由器优先选择前缀最长的那一条");
    await expect(practice).toContainText("教材第 2 节");
    await expect(practice.getByRole("heading", { level: 3 })).toContainText("同时匹配 /16 和 /24");
    await home.click();
    await expect(page.getByRole("link", { name: /路由选择入门\./ })).toContainText(
      `${format} 教材 · 2 个小节`,
    );
    await page.getByRole("link", { name: "继续阅读与做题" }).click();
    await expect(article.getByRole("heading")).toHaveText("1.2 最长前缀匹配");
  });
}

test("PDF 显示原页与可选文字，缩放翻页同步题目和资料库，重开保留页码与缩放", async ({ page }) => {
  const { article, practice, home } = await start(page, "pdf");
  const sheet = article.getByRole("figure", { name: "PDF 原版第 1 页" });
  await expect(sheet.locator("canvas")).toBeVisible();
  await expect(sheet).toContainText(firstLine);
  const width = await sheet.evaluate((element) => element.clientWidth);
  const zoom = page.getByRole("button", { name: "PDF 缩放" });
  await zoom.press("Enter");
  await page.getByRole("button", { name: "150%" }).click();
  await expect
    .poll(() => sheet.evaluate((element) => element.clientWidth))
    .toBeGreaterThan(width * 1.4);
  await page.getByRole("button", { name: "下一页", exact: true }).press("Enter");
  await expect(article.getByRole("figure")).toContainText("优先选择前缀最长的那一条");
  await expect(practice).toContainText("教材第 2 页");
  await expect(practice.getByRole("heading", { level: 3 })).toContainText("同时匹配 /16 和 /24");
  await home.click();
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("第 2 / 2 页");
  await expect(page.getByRole("link", { name: /路由选择入门\.pdf/ })).toContainText(
    "PDF 教材 · 2 页",
  );
  await page.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(zoom).toHaveText("150%");
  await expect(article.getByRole("figure", { name: "PDF 原版第 2 页" })).toBeVisible();
  await page.getByRole("button", { name: "目录", exact: true }).click();
  await page.getByRole("button", { name: "1.1 默认路由" }).click();
  await expect(sheet).toBeVisible();
});

test("窄屏 PDF 缩放菜单完整显示四档，适宽可恢复原页宽度", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const { article } = await start(page, "pdf");
  const sheet = article.getByRole("figure");
  await expect(sheet.locator("canvas")).toBeVisible();
  const width = await sheet.evaluate((el) => el.clientWidth);
  const zoom = page.getByRole("button", { name: "PDF 缩放" });
  const choices = page.getByRole("group", { name: "PDF 缩放" });
  await zoom.press("Enter");
  await expect(choices.getByRole("button")).toHaveCount(4);
  expect(await choices.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await choices.getByRole("button", { name: "200%" }).click();
  await expect.poll(() => sheet.evaluate((el) => el.clientWidth)).toBeGreaterThan(width * 1.9);
  await zoom.click();
  await choices.getByRole("button", { name: /适宽/ }).press("Enter");
  await expect(zoom).toHaveText("100%");
  await expect(zoom).toBeFocused();
  await expect.poll(() => sheet.evaluate((el) => el.clientWidth)).toBe(width);
});

test("PDF 同一行的多条笔记可以分别打开，从其他页跳到摘录会还原高亮", async ({ page }) => {
  const { article } = await start(page, "pdf");
  const sheet = article.getByRole("figure", { name: "PDF 原版第 1 页" });
  const tools = page.getByRole("group", { name: "阅读标注" });
  const editor = page.getByRole("dialog", { name: "添加笔记" });
  async function excerpt(text: string) {
    await sheet.getByText(firstLine, { exact: true }).evaluate((element, quote) => {
      const node = element.firstChild;
      if (!(node instanceof Text)) {
        throw new Error("没有找到正文");
      }
      const offset = node.data.indexOf(quote);
      document.getSelection()?.setBaseAndExtent(node, offset, node, offset + quote.length);
    }, text);
    await tools.getByRole("button", { name: "记笔记" }).click();
    await expect(editor.getByRole("blockquote")).toHaveText(text);
    await editor.getByRole("textbox").fill(`关注${text}`);
    await editor.getByRole("button", { name: "保存笔记" }).click();
    await expect(editor).toBeHidden();
  }
  await excerpt("目的地址");
  await excerpt("默认路由");
  const icons = sheet.getByRole("button", { name: /编辑摘录笔记/ });
  await expect(icons).toHaveCount(2);
  const boxes = await icons.evaluateAll((buttons) =>
    buttons.map((button) => button.getBoundingClientRect().x),
  );
  expect(new Set(boxes).size).toBe(2);
  await icons.first().click();
  await page.getByRole("button", { name: "取消" }).click();
  await sheet.getByText(firstLine, { exact: true }).selectText();
  await tools.getByRole("button", { name: "高亮" }).click();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  const notes = page.getByRole("region", { name: "笔记", exact: true });
  await expect(notes).toContainText("第 1 页 · 1.1 默认路由");
  await notes.getByRole("button", { name: "跳到原文" }).first().click();
  await expect(sheet.locator("mark")).toHaveText(firstLine);
  await expect
    .poll(() =>
      page.evaluate(() => CSS.highlights.get("note-source")?.values().next().value?.toString()),
    )
    .toBe("默认路由");
});

test("损坏的 PDF 不会误作文本导入，重新选择后可以正常打开", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const file = page.getByLabel("教材文件", { exact: true });
  const startButton = page.getByRole("button", { name: "开始学习" });
  await file.setInputFiles({
    name: "错误.PDF",
    mimeType: "application/pdf",
    buffer: Buffer.from("1.1 默认路由\n正文"),
  });
  await expect(page.getByRole("alert")).toContainText("无法读取这份 PDF");
  await expect(startButton).toBeDisabled();
  await file.setInputFiles(example("pdf"));
  await startButton.click();
  await expect(page.getByRole("figure")).toContainText(firstLine);
});
