import { expect, type Page, test } from "@playwright/test";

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
  await practice.getByRole("button", { name: "上一题" }).click();
  await expect(practice).toContainText(firstPrompt);
  await page.setViewportSize({ width: 375, height: 720 });
  await expect(reader).toBeVisible();
  await expect(drawer).toBeHidden();
});
