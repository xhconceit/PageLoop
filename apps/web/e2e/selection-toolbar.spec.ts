import { expect, test, type Locator } from "@playwright/test";

const passageId = "#selection-passage";
const toolbarName = "划词工具栏";

async function selectContents(target: Locator) {
  await target.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
}

test("鼠标划选第二处 CIDR 后只高亮该处", async ({ page }) => {
  await page.goto("/");
  const passage = page.locator(passageId);
  const toolbar = page.getByRole("toolbar", { name: toolbarName });
  const drag = await passage.evaluate((element) => {
    // 拖选靠近视口边缘时浏览器会自动滚动，先让原文居中再读取坐标。
    element.scrollIntoView({ block: "center" });
    const node = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!;
    const range = document.createRange();
    const start = node.textContent!.lastIndexOf("CIDR");
    range.setStart(node, start);
    range.setEnd(node, start + 4);
    const rect = range.getClientRects()[0];
    return { start: rect.left + 1, end: rect.right - 1, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(drag.start, drag.y);
  await page.mouse.down();
  await page.mouse.move(drag.end, drag.y, { steps: 8 });
  await page.mouse.up();

  await expect(toolbar.getByRole("button")).toHaveCount(4);
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("CIDR");
  await toolbar.getByRole("button", { name: "高亮" }).click();
  const mark = passage.locator("mark");
  await expect(mark).toHaveText("CIDR");
  const textBeforeMark = await mark.evaluate((element) => {
    const before = document.createRange();
    before.selectNodeContents(element.closest("p")!);
    before.setEndBefore(element);
    return before.toString();
  });
  expect(textBeforeMark).toContain("CIDR");
  await expect(toolbar).toBeHidden();
});

test("使用选区为原文加下划线、保存笔记并复制原文", async ({ page }) => {
  await page.goto("/");
  const section = page.locator('section[aria-labelledby="selection-toolbar-title"]');
  const passage = section.locator(passageId);
  const toolbar = page.getByRole("toolbar", { name: toolbarName });
  await passage.scrollIntoViewIfNeeded();
  const original = await passage.innerText();

  await selectContents(passage);
  await toolbar.getByRole("button", { name: "下划线" }).click();
  await expect(passage.locator("u")).toHaveText(original);

  await selectContents(passage);
  await toolbar.getByRole("button", { name: "记笔记" }).click();
  await section.getByRole("textbox", { name: "笔记内容" }).fill("复习时重新阅读这段原文。");
  await section.getByRole("button", { name: "保存笔记" }).click();
  const notes = section.getByRole("list", { name: "已保存的笔记" });
  await expect(notes.locator("blockquote")).toHaveText(original);
  await expect(notes).toContainText("复习时重新阅读这段原文。");

  let copied = "";
  await page.exposeFunction("recordCopy", (value: string) => { copied = value; });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: Reflect.get(window, "recordCopy") } });
  });
  await selectContents(passage);
  await toolbar.getByRole("button", { name: "复制" }).click();
  await expect(section.getByRole("status")).toHaveText("已复制所选原文。");
  expect(copied).toBe(original);
});

test("外部或折叠的选区不会保留工具栏", async ({ page }) => {
  await page.goto("/");
  const passage = page.locator(passageId);
  const toolbar = page.getByRole("toolbar", { name: toolbarName });
  await passage.scrollIntoViewIfNeeded();
  await selectContents(passage);
  await expect(toolbar).toBeVisible();
  await page.evaluate(() => window.getSelection()!.collapseToStart());
  await expect(toolbar).toBeHidden();

  await selectContents(passage);
  await expect(toolbar).toBeVisible();
  await selectContents(page.locator("#selection-toolbar-title"));
  await expect(toolbar).toBeHidden();
});

test("窄屏键盘全选原文后可以进入工具栏并按 Escape 返回", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto("/");
  const passage = page.locator(passageId);
  const toolbar = page.getByRole("toolbar", { name: toolbarName });
  await passage.focus();
  await passage.press("ControlOrMeta+a");
  await expect(toolbar).toBeVisible();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(await passage.innerText());
  await page.keyboard.press("Tab");
  await expect(toolbar.getByRole("button", { name: "高亮" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(toolbar.getByRole("button", { name: "下划线" })).toBeFocused();
  await expect(toolbar).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(toolbar).toBeHidden();
  await expect(passage).toBeFocused();
  await expect(passage).toHaveCSS("outline-style", "solid");
});

test("键盘选区改用鼠标标注后去掉描边，再用键盘激活时恢复", async ({ page }) => {
  await page.goto("/");
  const passage = page.locator(passageId);
  const toolbar = page.getByRole("toolbar", { name: toolbarName });
  const highlight = toolbar.getByRole("button", { name: "高亮" });
  const underline = toolbar.getByRole("button", { name: "下划线" });

  await passage.focus();
  await passage.press("ControlOrMeta+a");
  await expect(passage).toHaveCSS("outline-style", "solid");
  await underline.click();
  await expect(passage.locator("u")).toBeVisible();
  await expect(passage).toBeFocused();
  await expect(passage).toHaveCSS("outline-style", "none");

  await passage.press("ControlOrMeta+a");
  await expect(toolbar).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(highlight).toBeFocused();
  await expect(highlight).toHaveCSS("outline-style", "solid");
  await highlight.hover();
  await page.mouse.down();
  await expect(highlight).toHaveCSS("outline-style", "none");
  await page.mouse.up();
  await expect(passage.locator("mark")).toBeVisible();
  await expect(passage).toBeFocused();
  await expect(passage).toHaveCSS("outline-style", "none");

  await passage.press("ControlOrMeta+a");
  await expect(toolbar).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(highlight).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(toolbar).toBeHidden();
  await expect(passage).toBeFocused();
  await expect(passage).toHaveCSS("outline-style", "solid");
});
