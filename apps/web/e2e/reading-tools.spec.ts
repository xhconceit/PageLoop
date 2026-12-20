import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const book = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));

async function openBook(
  page: Page,
  path: string | { name: string; mimeType: string; buffer: Buffer } = book,
) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(path);
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await expect(page.getByRole("article")).toBeVisible();
}

test("误关笔记后能继续写，切节不串稿，明确取消才丢弃修改", async ({ page }) => {
  await openBook(page);
  const start = page.getByRole("button", { name: "记笔记", exact: true });
  const editor = page.getByRole("dialog");
  const input = editor.getByRole("textbox", { name: "笔记内容" });
  await start.press("Enter");
  await input.fill("  保留空格\n第二行");
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await start.press("Enter");
  await expect(input).toHaveValue("  保留空格\n第二行");
  await page.locator('[data-slot="dialog-overlay"]').click({ position: { x: 32, y: 140 } });
  await expect(start).toBeFocused();
  await page.getByRole("button", { name: "下一节", exact: true }).click();
  await start.click();
  await expect(input).toHaveValue("");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "上一节", exact: true }).click();
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续阅读" }).click();
  await start.click();
  await expect(input).toHaveValue("  保留空格\n第二行");
  await editor.getByRole("button", { name: "保存笔记" }).press("Enter");
  const edit = page.getByRole("button", { name: "编辑笔记" });
  await edit.press("Enter");
  await input.fill("待修订");
  await editor.getByRole("button", { name: "关闭" }).click();
  await edit.press("Enter");
  await expect(input).toHaveValue("待修订");
  await editor.getByRole("button", { name: "取消" }).press("Enter");
  await edit.press("Enter");
  await expect(input).toHaveValue("保留空格\n第二行");
});

test("长章节从资料库继续时恢复节内阅读位置，换节从头阅读", async ({ page }) => {
  await openBook(page, {
    name: "长教材.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      `1.1 路由\n${"查找匹配的路由。\n".repeat(90)}\n1.2 转发\n${"转发。\n".repeat(50)}`,
    ),
  });
  const text = page.getByRole("region", { name: "教材正文" });
  await text.evaluate((el) => el.scrollTo(0, 619));
  await expect(text).toHaveJSProperty("scrollTop", 619);
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续阅读" }).press("Enter");
  await expect(text).toHaveJSProperty("scrollTop", 619);
  await page.getByRole("button", { name: "下一节", exact: true }).click();
  await expect(text.getByRole("heading")).toHaveText("1.2 转发");
  await expect(text).toHaveJSProperty("scrollTop", 0);
});

test("继续阅读时打开长目录，当前小节自动出现在可视范围内", async ({ page }) => {
  const sections = Array.from({ length: 50 }, (_, i) => `1.${i + 1} 小节标题\n正文`);
  await openBook(page, {
    name: "长目录.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(sections.join("\n\n")),
  });
  const toggle = page.getByRole("button", { name: "目录", exact: true });
  const directory = page.getByRole("navigation", { name: "小节目录" });
  const title = "1.45 小节标题";
  const current = directory.getByRole("button", { name: title, exact: true });
  await toggle.click();
  await expect(current).not.toBeInViewport();
  await current.click();
  await page.getByRole("banner").getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续阅读" }).click();
  await expect(page.getByRole("article").getByRole("heading")).toHaveText(title);
  await toggle.press("Enter");
  await expect(current).toHaveAttribute("aria-current", "location");
  await expect(current).toBeInViewport({ ratio: 1 });
});

test("键盘浏览目录时保留当前标识，按回车才切换小节并回焦", async ({ page }) => {
  await openBook(page, {
    name: "分级目录.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("4.2 网际协议 IP\n概述\n4.2.1 地址\n地址正文\n4.2.2 路由\n路由正文"),
  });
  const toggle = page.getByRole("button", { name: "目录", exact: true });
  const menu = page.getByRole("navigation", { name: "小节目录" });
  const first = menu.getByRole("button", { name: "4.2 网际协议 IP" });
  const second = menu.getByRole("button", { name: "4.2.1 地址" });
  await toggle.press("Enter");
  await expect(first).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.getByRole("button", { name: "4.2.2 路由" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(second).toBeFocused();
  await expect(first).toHaveAttribute("aria-current", "location");
  await page.keyboard.press("Enter");
  await expect(toggle).toBeFocused();
  const article = page.getByRole("article");
  await expect(article.getByRole("heading")).toHaveText("4.2.1 地址");
  await expect(article).toContainText("4.2 网际协议 IP");
});

test("调整四档字号实际改变正文，选择后关闭浮层并回焦", async ({ page }) => {
  await openBook(page);
  const body = page.getByRole("article").getByText("当目的地址没有匹配到更具体的路由时");
  const toggle = page.getByRole("button", { name: "正文字号" });
  const group = page.getByRole("group", { name: "正文字号" });
  await expect(body).toHaveCSS("font-size", "16px");
  for (const [size, pixels] of [
    ["小", "14px"],
    ["大", "18px"],
    ["特大", "20px"],
    ["标准", "16px"],
  ] as const) {
    await toggle.press("Enter");
    await group.getByRole("button", { name: size, exact: true }).press("Enter");
    await expect(body).toHaveCSS("font-size", pixels);
    await expect(group).toBeHidden();
    await expect(toggle).toBeFocused();
  }
});

test("从页脚编辑小节笔记，翻节和从资料库继续阅读后仍与原小节对应", async ({ page }) => {
  await openBook(page);
  const reader = page.getByRole("region", { name: "教材阅读" });
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("textbox", { name: "笔记内容" });
  await reader.getByRole("button", { name: "记笔记" }).press("Enter");
  await input.fill("先看是否有更具体的匹配");
  await dialog.getByRole("button", { name: "保存笔记" }).click();
  await expect(reader.getByRole("button", { name: "编辑笔记" })).toBeFocused();
  await reader.getByRole("button", { name: "下一节" }).click();
  await expect(reader.getByRole("status")).toHaveText("2 / 2 节");
  await expect(reader.getByRole("button", { name: "记笔记" })).toBeVisible();
  await reader.getByRole("button", { name: "正文字号" }).click();
  await page.getByRole("button", { name: "特大", exact: true }).click();

  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续阅读" }).click();
  await reader.getByRole("button", { name: "上一节" }).click();
  await expect(reader.getByText("当目的地址没有匹配到更具体的路由时")).toHaveCSS(
    "font-size",
    "20px",
  );
  await reader.getByRole("button", { name: "编辑笔记" }).click();
  await expect(input).toHaveValue("先看是否有更具体的匹配");
  await input.fill("无匹配时使用默认路由");
  await dialog.getByRole("button", { name: "保存笔记" }).click();
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  const notes = page.getByRole("region", { name: "笔记", exact: true });
  await expect(notes.getByRole("listitem")).toHaveCount(1);
  await expect(notes).toContainText("无匹配时使用默认路由");
});

// 使用实际字形的位置拖选单行短语，避免依赖本机的字体和固定坐标。
async function selectPhrase(page: Page, phrase: string) {
  const { left, right, y } = await page.getByRole("article").evaluate((article, value) => {
    const node = document
      .createTreeWalker(article, NodeFilter.SHOW_TEXT, {
        acceptNode: (text) =>
          text.textContent?.includes(value) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
      })
      .nextNode();
    if (!node?.textContent) {
      throw new Error(`正文中未找到「${value}」`);
    }
    const start = node.textContent.indexOf(value);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + value.length);
    const rect = range.getBoundingClientRect();
    return { left: rect.left, right: rect.right, y: rect.top + rect.height / 2 };
  }, phrase);
  await page.mouse.move(left + 1, y);
  await page.mouse.down();
  await page.mouse.move(right - 1, y, { steps: 4 });
  await page.mouse.up();
  const tools = page.getByRole("group", { name: "阅读标注" });
  await expect(tools).toBeInViewport({ ratio: 1 });
  return tools;
}

test("划词后高亮和下划线分别只标记选中的正文", async ({ page }) => {
  await openBook(page);
  const article = page.getByRole("article");
  const highlight = await selectPhrase(page, "目的地址");
  await highlight.getByRole("button", { name: "高亮", exact: true }).click();
  await expect(article.locator("mark")).toHaveText("目的地址");
  const underline = await selectPhrase(page, "更具体的路由");
  await underline.getByRole("button", { name: "下划线", exact: true }).click();
  await expect(article.locator("u")).toHaveText("更具体的路由");
  await expect(article.locator("mark")).toHaveText("目的地址");
});

test("键盘可以取消高亮，打开字号菜单时清除划词工具和选区", async ({ page }) => {
  await openBook(page);
  const article = page.getByRole("article");
  const tools = await selectPhrase(page, "目的地址");
  await page.keyboard.press("Tab");
  await expect(tools.getByRole("button", { name: "高亮" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(article.locator("mark")).toHaveText("目的地址");
  await selectPhrase(page, "目的地址");
  await tools.getByRole("button", { name: "取消高亮" }).click();
  await expect(article.locator("mark")).toHaveCount(0);

  await selectPhrase(page, "目的地址");
  const size = page.getByRole("button", { name: "正文字号" });
  await size.click();
  await expect(page.getByRole("group", { name: "正文字号" })).toBeVisible();
  await expect(tools).toBeHidden();
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe("");
  await page.keyboard.press("Escape");
  await expect(size).toBeFocused();
});

test("选中正文记笔记，笔记列表仅保留已保存的摘录与内容", async ({ page }) => {
  await openBook(page);
  const dialog = page.getByRole("dialog", { name: "添加笔记" });
  const input = dialog.getByRole("textbox", { name: "笔记内容" });
  const first = await selectPhrase(page, "目的地址");
  await first.getByRole("button", { name: "记笔记", exact: true }).click();
  await expect(dialog).toContainText("目的地址");
  await input.fill("这条不保存");
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(dialog).toBeHidden();

  const second = await selectPhrase(page, "更具体的路由");
  await second.getByRole("button", { name: "记笔记", exact: true }).click();
  await expect(dialog).toContainText("更具体的路由");
  await expect(input).toHaveValue("");
  await input.fill("优先匹配更长的前缀");
  await dialog.getByRole("button", { name: "保存笔记" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  const notes = page.getByRole("region", { name: "笔记", exact: true });
  await expect(notes).toContainText("更具体的路由");
  await expect(notes).toContainText("优先匹配更长的前缀");
  await expect(notes).not.toContainText("这条不保存");
  await expect(notes).not.toContainText("目的地址");
});

test("重新选中同一段摘录会提示编辑笔记，选择其他位置仍可添加", async ({ page }) => {
  await openBook(page);
  const tools = await selectPhrase(page, "目的地址");
  await tools.getByRole("button", { name: "记笔记" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "笔记内容" }).fill("匹配这一项");
  await dialog.getByRole("button", { name: "保存笔记" }).click();
  await expect(dialog).toBeHidden();
  await selectPhrase(page, "目的地址");
  const edit = tools.getByRole("button", { name: "编辑笔记" });
  await expect(edit).toBeVisible();
  await edit.click();
  await expect(dialog.getByRole("textbox")).toHaveValue("匹配这一项");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await selectPhrase(page, "更具体的路由");
  await expect(tools.getByRole("button", { name: "记笔记" })).toBeVisible();
});

test("窄屏跨段选取靠近阅读区顶部的文字，工具栏避开整段选区，摘录保留换行", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 640 });
  const excerpt = "路由器先查找匹配的路由。\n\n再比较网络前缀的长度。";
  await openBook(page, {
    name: "多段正文.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(`1.1 路由选择\n${excerpt}\n${"下一段正文。\n".repeat(40)}`),
  });
  const bottom = await page
    .getByRole("article")
    .getByRole("paragraph")
    .filter({ hasText: /路由器先|再比较/ })
    .evaluateAll(([first, last]) => {
      if (!first || !last) {
        throw new Error("没有找到待选的两段正文");
      }
      first.scrollIntoView({ block: "start" });
      const range = document.createRange();
      range.setStart(first, 0);
      range.setEnd(last, last.childNodes.length);
      document.getSelection()?.removeAllRanges();
      document.getSelection()?.addRange(range);
      return range.getBoundingClientRect().bottom;
    });
  const tools = page.getByRole("group", { name: "阅读标注" });
  await expect(tools).toBeInViewport({ ratio: 1 });
  expect(await tools.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(
    bottom,
  );
  await tools.getByRole("button", { name: "记笔记" }).click();
  await expect(page.getByRole("dialog").getByRole("blockquote")).toHaveJSProperty(
    "textContent",
    excerpt,
  );
});
