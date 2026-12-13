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

async function selectPdfText(page: Page, text: string) {
  await page
    .getByRole("figure")
    .getByText(firstLine, { exact: true })
    .evaluate((element, quote) => {
      const node = element.firstChild;
      if (!(node instanceof Text)) {
        throw new Error("没有找到正文");
      }
      const offset = node.data.indexOf(quote);
      document.getSelection()?.setBaseAndExtent(node, offset, node, offset + quote.length);
    }, text);
}

test("PDF 页边笔记在 75% 和适宽时保留点击区域，关闭编辑后回焦", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const { article } = await start(page, "pdf");
  await selectPdfText(page, "目的地址");
  await page
    .getByRole("group", { name: "阅读标注" })
    .getByRole("button", { name: "记笔记" })
    .click();
  const editor = page.getByRole("dialog", { name: "添加笔记" });
  await editor.getByRole("textbox").fill("关注目的地址");
  await editor.getByRole("button", { name: "保存笔记" }).click();
  const marker = article.getByRole("button", { name: /编辑摘录笔记.*目的地址/ });
  const zoom = page.getByRole("button", { name: "PDF 缩放" });
  const choices = page.getByRole("group", { name: "PDF 缩放" });
  async function checkTarget() {
    await expect(marker).toBeInViewport({ ratio: 1 });
    const box = await marker.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(32);
    expect(box?.height).toBeGreaterThanOrEqual(32);
    await marker.click({ position: { x: 6, y: 16 } });
    await expect(page.getByRole("textbox", { name: "笔记内容" })).toHaveValue("关注目的地址");
    await page.keyboard.press("Escape");
    await expect(marker).toBeFocused();
  }
  await checkTarget();
  await zoom.click();
  await choices.getByRole("button", { name: "75%" }).click();
  await checkTarget();
  await zoom.click();
  await choices.getByRole("button", { name: /适宽/ }).click();
  await page.setViewportSize({ width: 960, height: 720 });
  await checkTarget();
});

test("PDF 选区横向或纵向离开正文视口后隐藏工具条，滚回后恢复", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await start(page, "pdf");
  await page.getByRole("button", { name: "深色模式" }).click();
  await page.getByRole("button", { name: "PDF 缩放" }).click();
  await page.getByRole("button", { name: "200%" }).click();
  const reading = page.getByRole("region", { name: "教材正文" });
  const tools = page.getByRole("group", { name: "阅读标注" });
  await selectPdfText(page, "目的地址");
  await expect(tools).toBeInViewport({ ratio: 1 });
  await reading.evaluate((el) => el.scrollTo(el.scrollWidth, 0));
  await expect(tools).toBeHidden();
  await reading.evaluate((el) => el.scrollTo(0, 0));
  await expect(tools).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 320 });
  await reading.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(tools).toBeHidden();
  await reading.evaluate((el) => el.scrollTo(0, 0));
  await expect(tools).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe("目的地址");
});

test("PDF 同行笔记合并到页边，不遮住原文，可逐条编辑并跨页定位", async ({ page }) => {
  const { article } = await start(page, "pdf");
  const sheet = article.getByRole("figure", { name: "PDF 原版第 1 页" });
  const tools = page.getByRole("group", { name: "阅读标注" });
  const editor = page.getByRole("dialog", { name: "添加笔记" });
  const reading = page.getByRole("region", { name: "教材正文" });
  async function excerpt(text: string) {
    await selectPdfText(page, text);
    await tools.getByRole("button", { name: "记笔记" }).click();
    await expect(editor.getByRole("blockquote")).toHaveText(text);
    await editor.getByRole("textbox").fill(`关注${text}`);
    await editor.getByRole("button", { name: "保存笔记" }).click();
    await expect(editor).toBeHidden();
    await expect(reading).toBeFocused();
  }
  await excerpt("目的地址");
  const single = sheet.getByRole("button", { name: /编辑摘录笔记.*目的地址/ });
  await single.press("Enter");
  const edit = page.getByRole("dialog", { name: "编辑笔记" });
  await expect(edit.getByRole("textbox")).toHaveValue("关注目的地址");
  await page.keyboard.press("Escape");
  await expect(single).toBeFocused();
  await excerpt("更具体");
  await excerpt("可以");
  await excerpt("可以使用");
  await excerpt("默认路由");
  const line = sheet.getByText(firstLine, { exact: true });
  const right = await line.evaluate((el) => el.getBoundingClientRect().right);
  const markers = sheet.getByRole("button");
  expect(
    await markers.first().evaluate((el) => el.getBoundingClientRect().left),
  ).toBeGreaterThanOrEqual(right);
  await expect(markers).toHaveCount(1);
  const group = sheet.getByRole("button", { name: "查看 5 条摘录笔记" });
  await expect(group).toHaveText("5");
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(group).toBeInViewport({ ratio: 1 });
  expect(await group.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(32);
  await group.press("Enter");
  const choices = page.getByRole("dialog", { name: "选择摘录笔记" });
  await expect(choices.getByRole("listitem")).toHaveText([
    /关注目的地址$/,
    /关注更具体$/,
    /关注可以$/,
    /关注可以使用$/,
    /关注默认路由$/,
  ]);
  await page.keyboard.press("Escape");
  await expect(group).toBeFocused();
  await group.click();
  await choices.getByRole("button", { name: /关注更具体/ }).press("Enter");
  await expect(edit.getByRole("blockquote")).toHaveText("更具体");
  await edit.getByRole("textbox").fill("优先匹配");
  await edit.getByRole("button", { name: "保存笔记" }).click();
  await expect(group).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 800 });
  await sheet.getByText(firstLine, { exact: true }).selectText();
  await tools.getByRole("button", { name: "高亮" }).click();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  const notes = page.getByRole("region", { name: "笔记", exact: true });
  await expect(notes).toContainText("优先匹配");
  await expect(notes).toContainText("关注目的地址");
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
