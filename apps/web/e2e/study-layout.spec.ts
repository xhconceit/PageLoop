import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import desktop from "../../../src-tauri/tauri.conf.json" with { type: "json" };
import mac from "../../../src-tauri/tauri.macos.conf.json" with { type: "json" };

const firstPrompt = "什么时候使用默认路由？";
const secondPrompt = "为什么默认路由的优先级最低？";

async function openStudy(
  page: Page,
  width: number,
  body = "默认路由用于转发没有更具体匹配的数据包。\n".repeat(100),
) {
  await page.setViewportSize({ width, height: 720 });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const section = "1.1 默认路由";
  const questions = [
    { section, prompt: firstPrompt, referenceAnswer: "没有更具体的匹配时。" },
    { section, prompt: secondPrompt + body, referenceAnswer: "默认路由的匹配前缀长度为零。" },
  ];
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([
    {
      name: "路由.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(`路由\n\n${section}\n\n${body}`),
    },
    {
      name: "题库.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ questions })),
    },
  ]);
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await expect(page.getByRole("article")).toContainText(section);
  return {
    reader: page.getByRole("region", { name: "教材阅读" }),
    text: page.getByRole("region", { name: "教材正文" }),
    practice: page.getByRole("region", { name: "配套练习" }),
    practiceButton: page.getByRole("button", { name: "练习", exact: true }),
    notesButton: page.getByRole("button", { name: "笔记", exact: true }),
  };
}

for (const [platform, config] of [
  ["通用", desktop],
  ["macOS", mac],
] as const) {
  test(`${platform} 桌面初始窗口可直接对照教材做题`, async ({ page }) => {
    const window = config.app.windows[0];
    if (!window) {
      throw new Error("缺少桌面主窗口");
    }
    const { reader, practice } = await openStudy(page, window.width);
    await page.setViewportSize({ width: window.width, height: window.height });
    await expect(reader).toBeInViewport({ ratio: 1 });
    await expect(practice.getByRole("heading", { name: firstPrompt })).toBeInViewport();
    await expect(practice.getByRole("textbox", { name: "我的作答" })).toBeInViewport();
  });
}

test("窄屏标题居中，拉宽后显示全名，工具栏随当前小节更新", async ({ page }) => {
  const name = "计算机网络课程期末考试重点复习资料（第二版）";
  await page.setViewportSize({ width: 320, height: 660 });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "路由.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      `${name}\n\n1.1 默认路由\n\n默认路由。\n\n1.2 最长前缀匹配\n\n选择最长前缀。`,
    ),
  });
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const banner = page.getByRole("banner");
  const materialTitle = banner.getByText(name, { exact: true });
  const title = await materialTitle.boundingBox();
  const back = await banner.getByRole("link", { name: "首页" }).boundingBox();
  const theme = await banner.getByRole("button", { name: "深色模式" }).boundingBox();
  if (!title || !back || !theme) {
    throw new Error("标题、返回和主题按钮应同时可见");
  }
  expect(title.x - (back.x + back.width)).toBeGreaterThanOrEqual(8);
  expect(theme.x - (title.x + title.width)).toBeGreaterThanOrEqual(8);
  expect(title.x + title.width / 2).toBeCloseTo(160, 0);
  const reader = page.getByRole("region", { name: "教材阅读" });
  await expect(reader.getByTitle("1.1 默认路由")).toBeVisible();
  await page.getByRole("button", { name: "目录", exact: true }).click();
  await page.getByRole("button", { name: "1.2 最长前缀匹配" }).click();
  await expect(reader.getByTitle("1.2 最长前缀匹配")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 660 });
  expect(await materialTitle.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test("窄屏 PDF 用自定义资料名和当前页码区分顶栏与阅读工具栏", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog
    .getByLabel("教材文件", { exact: true })
    .setInputFiles(fileURLToPath(new URL("../../../examples/路由选择入门.pdf", import.meta.url)));
  const name = dialog.getByRole("textbox", { name: "资料名称" });
  await expect(name).toHaveValue("路由选择入门");
  await name.fill("本周复习");
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await expect(page.getByRole("banner")).toContainText("本周复习");
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  const reader = page.getByRole("region", { name: "教材阅读" });
  await expect(reader.getByTitle("第 2 页 · 1.2 最长前缀匹配")).toBeVisible();
  await expect(reader).not.toContainText("本周复习");
});

test("全宽阅读和练习使用同样的恢复轮廓，可点胶囊边缘回到双栏", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { reader, practice } = await openStudy(page, 1280);
  const controls = page.getByRole("group", { name: "分栏显隐控件" });
  const outline = () =>
    controls.evaluate((el) => {
      const style = getComputedStyle(el, "::before");
      return [style.border, style.backgroundColor, style.width, style.height];
    });
  await controls.getByRole("button", { name: "向左收起" }).click();
  await expect(reader).toBeHidden();
  await page.mouse.move(0, 0);
  const left = await outline();
  expect(left[0]).toContain("1px solid");
  await controls.getByRole("button", { name: "向右恢复双栏" }).click();
  await controls.getByRole("button", { name: "向右收起" }).click();
  await expect(practice).toBeHidden();
  await page.mouse.move(0, 0);
  expect(await outline()).toEqual(left);
  await expect(controls).toHaveCSS("width", "38px");
  await expect(controls).toHaveCSS("height", "76px");
  await controls.click({ position: { x: 18, y: 1 } });
  await expect(practice).toBeVisible();
});

test("960px 时教材和练习按 52% 与 48% 分栏，独立滚动，切换笔记后保留题目", async ({ page }) => {
  const { reader, text, practice, practiceButton, notesButton } = await openStudy(page, 960);
  await expect(practice).toContainText(firstPrompt);
  const left = await reader.boundingBox();
  const right = await practice.boundingBox();
  if (!left || !right) {
    throw new Error("应同时显示教材和配套练习");
  }
  const gap = right.x - (left.x + left.width);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(32);
  expect(left.width / (left.width + right.width)).toBeCloseTo(0.52, 2);

  await text.hover();
  await page.mouse.wheel(0, 300);
  await expect(text).toHaveJSProperty("scrollTop", 300);
  const content = practice.getByRole("region", { name: "练习内容" });
  await expect(content).toHaveJSProperty("scrollTop", 0);
  await practice.getByRole("button", { name: "下一题" }).click();
  await expect(content).toContainText(secondPrompt);
  await content.hover();
  await page.mouse.wheel(0, 200);
  await expect(content).toHaveJSProperty("scrollTop", 200);
  await expect(text).toHaveJSProperty("scrollTop", 300);

  await notesButton.click();
  await expect(page.getByRole("region", { name: "笔记" })).toBeVisible();
  await expect(practice).toBeHidden();
  await practiceButton.click();
  await expect(practice).toContainText(secondPrompt);
  await expect(content).toHaveJSProperty("scrollTop", 200);
  await practiceButton.click();
  await expect(practice).toBeHidden();
  await practiceButton.click();
  await expect(practice).toContainText(secondPrompt);
  await expect(text).toHaveJSProperty("scrollTop", 300);
});

test("全宽阅读时临时打开笔记，关闭后仍只显示教材并回焦笔记入口", async ({ page }) => {
  const { reader, practice, practiceButton, notesButton } = await openStudy(page, 1160);
  await practiceButton.press("Enter");
  await expect(practice).toBeHidden();
  await notesButton.press("Enter");
  const notes = page.getByRole("region", { name: "笔记" });
  await expect(notes).toBeVisible();
  await expect(reader).toBeVisible();
  await notes.getByRole("button", { name: "关闭笔记" }).press("Enter");
  await expect(notesButton).toBeFocused();
  await expect(notes).toBeHidden();
  await expect(practice).toBeHidden();
  await expect(reader).toBeVisible();
});

test("全宽笔记按 Escape 回到双栏，再关闭笔记恢复之前的练习布局", async ({ page }) => {
  const { reader, practice, notesButton } = await openStudy(page, 1160);
  await page.getByRole("button", { name: "向左收起" }).click();
  await notesButton.press("Enter");
  const notes = page.getByRole("region", { name: "笔记" });
  await expect(notes).toBeVisible();
  await expect(reader).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(reader).toBeVisible();
  await expect(notes).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notesButton).toBeFocused();
  await expect(notes).toBeHidden();
  await expect(reader).toBeHidden();
  await expect(practice).toBeVisible();

  await page.getByRole("button", { name: "回到教材原文" }).click();
  await expect(reader).toBeVisible();
  await expect(page.getByRole("region", { name: "教材正文" })).toBeFocused();
});

test("减少动态效果时可用键盘收起并恢复任一栏，保留阅读位置和当前题目", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { reader, text, practice } = await openStudy(page, 1280);
  const controls = page.getByRole("group", { name: "分栏显隐控件" });
  await expect(controls).toHaveCSS("transition-property", "none");
  await practice.getByRole("button", { name: "下一题" }).press("Enter");
  await text.hover();
  await page.mouse.wheel(0, 240);
  await expect(text).toHaveJSProperty("scrollTop", 240);

  await controls.getByRole("button", { name: "向左收起" }).press("Enter");
  await expect(reader).toBeHidden();
  await expect(practice).toContainText(secondPrompt);
  await expect(controls.getByRole("button", { name: "向右恢复双栏" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(text).toHaveJSProperty("scrollTop", 240);

  await controls.getByRole("button", { name: "向右收起" }).press("Space");
  await expect(practice).toBeHidden();
  await expect(reader).toBeVisible();
  await expect(controls.getByRole("button", { name: "向左恢复双栏" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(practice).toContainText(secondPrompt);
  await expect(text).toHaveJSProperty("scrollTop", 240);
});

test("双栏和全宽切换时保留正在阅读的段落，恢复后回到原位置", async ({ page }) => {
  const body = Array.from(
    { length: 70 },
    (_, index) => `段落 ${index + 1}：${"按目的地址最长前缀匹配路由。".repeat(6)}`,
  ).join("\n");
  const { text } = await openStudy(page, 960, body);
  const paragraph = text.getByText("段落 35：");
  await paragraph.evaluate((p) => p.scrollIntoView({ block: "center" }));
  await expect(paragraph).toBeInViewport({ ratio: 1 });
  const top = await text.evaluate((el) => el.scrollTop);

  await page.getByRole("button", { name: "向右收起" }).click();
  await expect.poll(() => text.evaluate((el) => el.clientWidth)).toBeGreaterThan(800);
  await expect(paragraph).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "向左恢复双栏" }).click();
  await expect(text).toHaveJSProperty("scrollTop", top);
  await expect(paragraph).toBeInViewport({ ratio: 1 });
});

test("同一长段内添加高亮后调整字号和窗口宽度，读到的词仍在视口中部", async ({ page }) => {
  const part = "按目的地址最长前缀匹配路由。".repeat(200);
  const { text } = await openStudy(page, 960, `${part}路由表${part}`);
  await text.getByText("路由表").evaluate((p) => {
    p.scrollIntoView({ block: "center" });
    const node = p.firstChild;
    if (!(node instanceof Text)) {
      throw new Error("未找到长段正文");
    }
    const start = node.data.indexOf("路由表");
    document.getSelection()?.setBaseAndExtent(node, start, node, start + 3);
  });
  await page.getByRole("button", { name: "高亮", exact: true }).click();
  const word = text.getByText("路由表", { exact: true });
  const distance = () =>
    word.evaluate((el) => Math.abs(el.getBoundingClientRect().top - window.innerHeight / 2));
  await expect.poll(distance).toBeLessThan(80);
  await page.getByRole("button", { name: "正文字号" }).click();
  await page.getByRole("button", { name: "特大", exact: true }).click();
  await expect(word).toHaveCSS("font-size", "20px");
  await expect.poll(distance).toBeLessThan(80);
  await page.setViewportSize({ width: 375, height: 720 });
  await expect.poll(() => text.evaluate((el) => el.clientWidth)).toBeLessThanOrEqual(375);
  await expect.poll(distance).toBeLessThan(80);
});

test("正文加宽后能一屏读完时，恢复双栏仍回到之前的阅读位置", async ({ page }) => {
  const { text } = await openStudy(page, 960, "默认路由用于转发数据。".repeat(54));
  await text.hover();
  await page.mouse.wheel(0, 80);
  await expect(text).toHaveJSProperty("scrollTop", 80);
  await page.getByRole("button", { name: "向右收起" }).click();
  await expect.poll(() => text.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await page.getByRole("button", { name: "向左恢复双栏" }).click();
  await expect(text).toHaveJSProperty("scrollTop", 80);
});

test("加宽后已能看到全文，主动定位出处仍会更新双栏的阅读位置", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { text } = await openStudy(page, 960, "默认路由用于转发数据。".repeat(54));
  await text.hover();
  await page.mouse.wheel(0, 80);
  await expect(text).toHaveJSProperty("scrollTop", 80);
  await page.getByRole("button", { name: "向右收起" }).click();
  await expect.poll(() => text.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await page.getByRole("button", { name: "定位到当前题目出处" }).click();
  await expect(text).toBeFocused();
  await page.getByRole("button", { name: "向左恢复双栏" }).click();
  await expect(text.getByRole("heading")).toBeInViewport({ ratio: 1 });
});

for (const action of ["定位到当前题目出处", "回到教材原文"]) {
  test(`教材滚到文末后，「${action}」将正文定位至本节开头`, async ({ page }) => {
    const { text } = await openStudy(page, 1280);
    const heading = text.getByRole("heading", { name: "1.1 默认路由" });
    await text.press("End");
    await expect
      .poll(() => text.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
      .toBeLessThan(1);
    await expect(heading).not.toBeInViewport();
    const locate = page.getByRole("button", { name: action, exact: true });
    await expect(locate).toBeVisible();
    await locate.click();
    await expect(text).toHaveJSProperty("scrollTop", 0);
    await expect(heading).toBeInViewport({ ratio: 1 });
  });
}

test("工具栏通过方向键切换面板，Tab 进入当前面板，Escape 关闭并回焦", async ({ page }) => {
  const { practice, practiceButton, notesButton } = await openStudy(page, 1024);
  await practiceButton.press("ArrowDown");
  await expect(notesButton).toBeFocused();
  await expect(page.getByRole("region", { name: "笔记" })).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(practiceButton).toBeFocused();
  await expect(practice).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(practice.getByRole("button", { name: /错题回看/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(practice.getByRole("button", { name: "下一题" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(practice).toBeHidden();
  await expect(practiceButton).toBeFocused();
});

test("窗口宽窄切换时，隐藏面板和工具栏的焦点移到对应入口，正文焦点不变", async ({ page }) => {
  const { practice, practiceButton, notesButton, text } = await openStudy(page, 960);
  const narrow = { width: 959, height: 720 };
  const wide = { width: 960, height: 720 };
  await practice.getByRole("button", { name: /错题回看/ }).focus();
  await page.setViewportSize(narrow);
  await expect(practice).toBeHidden();
  await expect(practiceButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(notesButton).toBeFocused();
  await page.setViewportSize(wide);
  await expect(notesButton).toBeFocused();
  await page.setViewportSize(narrow);
  await expect(notesButton).toBeFocused();
  await text.focus();
  await page.setViewportSize(wide);
  await expect(practice).toBeVisible();
  await expect(text).toBeFocused();
});

test("959px 时通过抽屉切换练习和笔记，关闭后恢复焦点与教材滚动位置", async ({ page }) => {
  const { reader, text, practice, practiceButton, notesButton } = await openStudy(page, 959);
  await expect(reader).toBeVisible();
  await expect(practice).toBeHidden();
  await expect(page.getByRole("group", { name: "分栏显隐控件" })).toBeHidden();
  await text.hover();
  await page.mouse.wheel(0, 320);
  await expect(text).toHaveJSProperty("scrollTop", 320);

  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await practiceButton.press("Enter");
  await expect(drawer).toContainText(firstPrompt);
  await drawer.getByRole("button", { name: "下一题" }).click();
  await drawer.getByRole("button", { name: "笔记", exact: true }).click();
  await expect(drawer.getByRole("region", { name: "笔记" })).toBeVisible();
  await drawer.getByRole("button", { name: "练习", exact: true }).click();
  await expect(drawer).toContainText(secondPrompt);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(practiceButton).toBeFocused();
  await expect(text).toHaveJSProperty("scrollTop", 320);

  await notesButton.press("Space");
  await expect(drawer.getByRole("region", { name: "笔记" })).toBeVisible();
  await drawer.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(notesButton).toBeFocused();
  await expect(text).toHaveJSProperty("scrollTop", 320);
});

test("全宽练习缩窄后可标注教材，键盘开关练习抽屉后拉宽恢复双栏", async ({ page }) => {
  const body = "默认路由用于转发没有更具体匹配的数据包。";
  const { reader, text, practice, practiceButton } = await openStudy(page, 960, body);
  await page.getByRole("button", { name: "向左收起" }).press("Enter");
  await expect(reader).toBeHidden();

  await page.setViewportSize({ width: 375, height: 720 });
  await expect(reader).toBeVisible();
  await expect(practiceButton).toBeFocused();
  await text.getByText(body, { exact: true }).selectText();
  await reader.getByRole("button", { name: "高亮", exact: true }).click();
  await expect(text).toBeFocused();

  await page.setViewportSize({ width: 960, height: 720 });
  await expect(reader).toBeHidden();
  await expect(practiceButton).toBeFocused();
  await page.setViewportSize({ width: 375, height: 720 });
  await expect(practiceButton).toBeFocused();

  await practiceButton.press("Enter");
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await expect(drawer).toContainText(firstPrompt);
  await page.keyboard.press("Escape");
  await expect(practiceButton).toBeFocused();

  await page.setViewportSize({ width: 960, height: 720 });
  await expect(reader).toBeVisible();
  await practice.getByRole("button", { name: "下一题" }).press("Enter");
  await expect(practice).toContainText(secondPrompt);
});

test("关闭学习抽屉时拉宽窗口，原入口隐藏后焦点回到侧栏", async ({ page }) => {
  const { practice, practiceButton } = await openStudy(page, 375);
  await practiceButton.press("Enter");
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await drawer.getByRole("button", { name: "关闭", exact: true }).press("Escape");
  await page.setViewportSize({ width: 960, height: 720 });
  await expect(drawer).toBeHidden();
  await expect(practice).toBeVisible();
  await expect(practiceButton).toBeFocused();
});

test("深色窄屏展开抽屉后拉宽窗口，双栏仍显示原题并可继续操作", async ({ page }) => {
  const { practice, practiceButton, reader } = await openStudy(page, 375);
  await page.getByRole("button", { name: "深色模式" }).click();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await practiceButton.click();
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await expect(drawer).toBeInViewport({ ratio: 1 });
  await drawer.getByRole("button", { name: "下一题" }).click();
  await expect(drawer).toContainText(secondPrompt);

  await page.setViewportSize({ width: 960, height: 720 });
  await expect(drawer).toBeHidden();
  await expect(reader).toBeVisible();
  await expect(practice).toContainText(secondPrompt);
  await expect(practiceButton).toBeFocused();
  await practice.getByRole("button", { name: "上一题" }).click();
  await expect(practice).toContainText(firstPrompt);
  await page.setViewportSize({ width: 375, height: 720 });
  await expect(reader).toBeVisible();
  await expect(drawer).toBeHidden();
});
