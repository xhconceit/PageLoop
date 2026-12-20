import { expect, type Page, test } from "@playwright/test";

const source = "1.1 默认路由";
const current = "1.2 最长前缀匹配";
const excerpt = "没有更具体的匹配时才使用默认路由。";
const original = "默认路由是最后的选择";
const question = "为什么应优先选择 /24？";
const draft = "因为它的前缀更长";

async function saveNewNote(page: Page, content: string) {
  const dialog = page.getByRole("dialog", { name: "添加笔记" });
  await dialog.getByRole("textbox", { name: "笔记内容" }).fill(content);
  await dialog.getByRole("button", { name: "保存笔记" }).click();
  await expect(dialog).toBeHidden();
}

async function openEmptyNotes(page: Page, width: number) {
  await page.setViewportSize({ width, height: 667 });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const picker = page.getByRole("dialog", { name: "导入学习资料" });
  await picker.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "路由.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(`${source}\n${"先确定匹配规则。\n".repeat(50)}`),
  });
  await picker.getByRole("button", { name: "开始学习" }).click();
  const text = page.getByRole("region", { name: "教材正文" });
  await text.evaluate((el) => el.scrollTo(0, 300));
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  return { text, notes: page.getByRole("region", { name: "笔记", exact: true }) };
}

test("空笔记抽屉可回到原阅读位置，也可直接记本节笔记", async ({ page }) => {
  const { text, notes } = await openEmptyNotes(page, 375);
  const back = notes.getByRole("button", { name: "回到教材" });
  await expect(back).toBeInViewport({ ratio: 1 });
  await back.press("Enter");
  await expect(text).toBeFocused();
  await expect(text).toHaveJSProperty("scrollTop", 300);
  await page.getByRole("button", { name: "笔记", exact: true }).click();
  await notes.getByRole("button", { name: "记本节笔记" }).click();
  await saveNewNote(page, "先对照路由表");
  await expect(notes.getByRole("listitem")).toContainText("先对照路由表");
  await expect(notes.getByRole("listitem")).toContainText(source);
  await expect(notes.getByRole("button", { name: "编辑" })).toBeFocused();
});

test("长草稿不会把继续编辑按钮挤出窄屏抽屉或桌面分栏", async ({ page }) => {
  const { notes } = await openEmptyNotes(page, 320);
  await notes.getByRole("button", { name: "记本节笔记" }).press("Enter");
  const input = page.getByRole("textbox", { name: "笔记内容" });
  const content = "这段摘录需要再核对原文。".repeat(20);
  await input.fill(content);
  await page.keyboard.press("Escape");
  const resume = notes.getByRole("button", { name: "继续草稿" });
  await expect(resume).toBeInViewport({ ratio: 1 });
  await expect(notes).not.toContainText("还没有读书笔记");
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(resume).toBeInViewport({ ratio: 1 });
  await resume.press("Enter");
  await expect(input).toHaveValue(content);
});

test("全宽空笔记能回到教材并恢复双栏，双栏不重复提示返回", async ({ page }) => {
  const { text, notes } = await openEmptyNotes(page, 1280);
  await page.getByRole("button", { name: "向左收起" }).click();
  await expect(text).toBeHidden();
  const back = notes.getByRole("button", { name: "回到教材" });
  await expect(back).toBeVisible();
  await back.click();
  await expect(text).toBeFocused();
  await expect(text).toHaveJSProperty("scrollTop", 300);
  await expect(notes).toBeVisible();
  await expect(back).toBeHidden();
});

async function openStudyWithExcerpt(page: Page) {
  const paragraphs = "路由器先查找匹配的路由。\n".repeat(50);
  // 前文包含同一句话，按摘录内容搜索首个匹配会跳错位置。
  const book = `${source}\n提示：${excerpt}\n${paragraphs}${excerpt}\n${paragraphs}\n${current}\n优先使用最长前缀。`;
  const questions = [
    { section: source, prompt: "什么时候使用默认路由？", referenceAnswer: excerpt },
    { section: current, prompt: "在 /16 和 /24 中选哪条？", referenceAnswer: "选 /24。" },
    { section: current, prompt: question, referenceAnswer: "匹配前缀更长。" },
  ];
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([
    { name: "路由.txt", mimeType: "text/plain", buffer: Buffer.from(book) },
    {
      name: "练习.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ questions })),
    },
  ]);
  await dialog.getByRole("button", { name: "开始学习" }).click();

  const reader = page.getByRole("region", { name: "教材阅读" });
  const text = reader.getByRole("region", { name: "教材正文" });
  const passage = text.getByText(excerpt, { exact: true });
  await passage.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await passage.selectText();
  const tools = reader.getByRole("group", { name: "阅读标注" });
  await tools.getByRole("button", { name: "记笔记" }).click();
  await saveNewNote(page, original);
  await text.press("Home");
  await expect(text).toHaveJSProperty("scrollTop", 0);
  await expect(passage).not.toBeInViewport();
  await reader.getByRole("button", { name: "下一节", exact: true }).click();
  await expect(text.getByRole("heading")).toHaveText(current);

  return {
    reader,
    text,
    passage,
    notes: page.getByRole("region", { name: "笔记", exact: true }),
    practice: page.getByRole("region", { name: "配套练习" }),
    notesButton: page.getByRole("button", { name: "笔记", exact: true }),
    practiceButton: page.getByRole("button", { name: "练习", exact: true }),
  };
}

test("全宽切换练习和笔记时标题与右侧操作对齐，正文保持居中", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { practice, notesButton, notes } = await openStudyWithExcerpt(page);
  await page.getByRole("button", { name: "向左收起" }).click();
  const left = (el: HTMLElement | SVGElement) => el.getBoundingClientRect().left;
  const right = (el: HTMLElement | SVGElement) => el.getBoundingClientRect().right;
  const title = await practice.getByRole("heading", { name: "配套练习" }).evaluate(left);
  const action = await practice.getByRole("button", { name: /错题回看/ }).evaluate(right);
  await notesButton.click();
  expect(await notes.getByRole("heading", { name: "读书笔记" }).evaluate(left)).toBeCloseTo(
    title,
    0,
  );
  expect(await notes.getByRole("button", { name: "关闭笔记" }).evaluate(right)).toBeCloseTo(
    action,
    0,
  );
  const panel = await notes.boundingBox();
  const body = await notes.getByRole("listitem").boundingBox();
  if (!panel || !body) {
    throw new Error("应显示全宽笔记和笔记内容");
  }
  expect(body.width).toBeLessThanOrEqual(720);
  expect(body.x + body.width / 2).toBeCloseTo(panel.x + panel.width / 2, 0);
});

test("跨节编辑摘录不切换教材，取消保留原笔记，保存后原位更新并回焦", async ({ page }) => {
  const { reader, text, notesButton, notes, practice } = await openStudyWithExcerpt(page);
  await reader.getByRole("button", { name: "记笔记" }).click();
  await saveNewNote(page, "先比较前缀长度");
  await notesButton.press("Enter");
  await expect(notes.getByRole("heading", { name: "读书笔记", level: 2 })).toBeVisible();
  await expect(notes).toContainText("共 2 条笔记");
  const cards = notes.getByRole("listitem");
  await expect(cards).toContainText(["先比较前缀长度", original]);
  const edit = cards.filter({ hasText: excerpt }).getByRole("button", { name: "编辑" });
  const dialog = page.getByRole("dialog", { name: "编辑笔记" });
  const input = dialog.getByRole("textbox", { name: "笔记内容" });
  await edit.press("Enter");
  await expect(dialog).toContainText(source);
  await expect(dialog.getByRole("blockquote")).toHaveText(excerpt);
  await expect(input).toHaveValue(original);
  await input.fill("这次修改不保存");
  await dialog.getByRole("button", { name: "取消" }).press("Enter");
  await expect(edit).toBeFocused();
  await expect(cards.last()).toContainText(original);
  await expect(text.getByRole("heading")).toHaveText(current);

  await edit.click();
  await expect(input).toHaveValue(original);
  await input.fill("先查更具体的路由");
  await dialog.getByRole("button", { name: "保存笔记" }).press("Enter");
  await expect(edit).toBeFocused();
  await expect(cards).toHaveCount(2);
  await expect(cards).toContainText(["先比较前缀长度", "先查更具体的路由"]);
  await expect(notes).not.toContainText(original);
  await expect(text.getByRole("heading")).toHaveText(current);
  await notes.getByRole("button", { name: "关闭笔记" }).click();
  await expect(practice).toBeVisible();
});

test("跳到长文中的摘录并聚焦正文，切回练习恢复原小节、题目和草稿", async ({ page }) => {
  const { text, passage, notesButton, notes, practiceButton, practice } =
    await openStudyWithExcerpt(page);
  const answer = practice.getByRole("textbox", { name: "我的作答" });
  await practice.getByRole("button", { name: "下一题", exact: true }).click();
  await expect(practice).toContainText(question);
  await answer.fill(draft);
  await notesButton.click();
  await notes.getByRole("button", { name: "跳到原文" }).press("Enter");
  await expect(text).toBeFocused();
  await expect(text.getByRole("heading")).toHaveText(source);
  await expect(passage).toBeInViewport({ ratio: 1 });
  await expect(notes).toBeVisible();

  await practiceButton.click();
  await expect(text.getByRole("heading")).toHaveText(current);
  await expect(practice.getByRole("navigation", { name: "本节题目" })).toContainText("2 / 2");
  await expect(practice).toContainText(question);
  await expect(answer).toHaveValue(draft);
});

test("窄屏编辑按 Escape 只关闭弹窗，跳到原文关闭抽屉，再开练习保留进度", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { text, passage, practiceButton, practice, notes } = await openStudyWithExcerpt(page);
  await practiceButton.click();
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await practice.getByRole("textbox", { name: "我的作答" }).fill("选 /24");
  await practice.getByRole("button", { name: "提交并对照参考答案" }).click();
  await practice.getByRole("button", { name: /我答对了/ }).click();
  await expect(practice).toContainText(question);
  await drawer.getByRole("button", { name: "笔记", exact: true }).click();
  await expect(notes.getByText("原文批注", { exact: true })).toBeVisible();
  const edit = notes.getByRole("button", { name: "编辑" });
  await edit.press("Enter");
  const dialog = page.getByRole("dialog", { name: "编辑笔记" });
  await dialog.getByRole("textbox", { name: "笔记内容" }).fill("不保留这次修改");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(drawer).toBeVisible();
  await expect(edit).toBeFocused();
  await expect(notes).toContainText(original);

  await notes.getByRole("button", { name: "跳到原文" }).click();
  await expect(drawer).toBeHidden();
  await expect(text).toBeFocused();
  await expect(passage).toBeInViewport({ ratio: 1 });
  await practiceButton.click();
  await expect(practice).toContainText(question);
  await expect(practice).toContainText("已掌握 1 / 3 题");
});

test("窄屏短窗口添加长摘录时，摘录独立滚动且保存按钮完整可见", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 435 });
  const quote = "查找路由时优先匹配最长前缀。".repeat(12);
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const picker = page.getByRole("dialog", { name: "导入学习资料" });
  await picker.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "长摘录.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(`${source}\n${quote}`),
  });
  await picker.getByRole("button", { name: "开始学习" }).click();
  await page.getByRole("article").getByText(quote).selectText();
  const tools = page.getByRole("group", { name: "阅读标注" });
  await tools.getByRole("button", { name: "记笔记" }).click();
  const dialog = page.getByRole("dialog", { name: "添加笔记" });
  const excerptBox = dialog.getByRole("blockquote");
  await expect(excerptBox).toHaveText(quote);
  const input = dialog.getByRole("textbox");
  const content = "比较前缀长度\n找到所有匹配\n选择最长前缀\n优先 /24\n其次 /16\n最后是默认路由";
  await input.fill(content);
  const save = dialog.getByRole("button", { name: "保存笔记" });
  const cancel = dialog.getByRole("button", { name: "取消" });
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Shift+Tab");
  await expect(excerptBox).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(() => excerptBox.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await input.press("Control+End");
  await expect.poll(() => input.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(dialog).toHaveJSProperty("scrollTop", 0);
  await dialog.getByRole("button", { name: "收起摘录" }).press("Enter");
  await expect(excerptBox).toBeHidden();
  await dialog.getByRole("button", { name: "展开摘录" }).click();
  await expect(excerptBox).toHaveText(quote);
  await expect(input).toHaveValue(content);
  await save.click();
  await expect(dialog).toBeHidden();
});

test("从全宽笔记跳到同句的第二处，使用段末按钮修改摘录笔记", async ({ page }) => {
  const { text, passage, notesButton, notes } = await openStudyWithExcerpt(page);
  await notesButton.click();
  await page.getByRole("button", { name: "向左收起" }).click();
  await expect(text).toBeHidden();
  await notes.getByRole("button", { name: "跳到原文" }).click();
  await expect(passage).toBeInViewport({ ratio: 1 });
  await expect(text.getByText(`提示：${excerpt}`)).not.toBeInViewport();
  await expect(page.getByRole("group", { name: "阅读标注" })).toBeHidden();

  const bubble = text.getByRole("button", { name: /编辑摘录笔记/ });
  await bubble.press("Enter");
  const dialog = page.getByRole("dialog", { name: "编辑笔记" });
  const input = dialog.getByRole("textbox", { name: "笔记内容" });
  const save = dialog.getByRole("button", { name: "保存笔记" });
  await expect(input).toHaveValue(original);
  await input.fill("  ");
  await expect(save).toBeDisabled();
  await input.fill("只在无更具体匹配时使用");
  await save.press("Enter");
  await expect(bubble).toBeFocused();
  await expect(notes.getByRole("listitem")).toHaveCount(1);
  await expect(notes).toContainText("只在无更具体匹配时使用");
});

test("双栏添加笔记时缩窄窗口，保存后可从底部笔记按钮继续操作", async ({ page }) => {
  const { notes } = await openEmptyNotes(page, 960);
  await notes.getByRole("button", { name: "记本节笔记" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "添加笔记" });
  await dialog.getByRole("textbox", { name: "笔记内容" }).fill(original);
  await page.setViewportSize({ width: 959, height: 667 });
  await dialog.getByRole("button", { name: "保存笔记" }).press("Enter");
  await expect(page.getByRole("button", { name: "笔记", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(notes.getByRole("listitem")).toContainText(original);
});

test("编辑笔记时从抽屉切到双栏，输入的草稿可以继续保存到原摘录", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 730 });
  const { notesButton, notes, text } = await openStudyWithExcerpt(page);
  await page.getByRole("button", { name: "记笔记", exact: true }).click();
  await saveNewNote(page, "这条较新的笔记排在首位");
  await notesButton.click();
  const edited = notes.getByRole("listitem").filter({ hasText: excerpt });
  await edited.getByRole("button", { name: "编辑" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "编辑笔记" });
  const input = dialog.getByRole("textbox", { name: "笔记内容" });
  await input.fill("保留这条跨栏编辑的记录");
  await page.setViewportSize({ width: 1100, height: 730 });
  await expect(
    page.getByRole("group", { name: "分栏显隐控件", includeHidden: true }),
  ).toBeVisible();
  await expect(input).toHaveValue("保留这条跨栏编辑的记录");
  await dialog.getByRole("button", { name: "保存笔记" }).click();
  await expect(notes.getByRole("listitem")).toHaveCount(2);
  await expect(notes.getByRole("listitem").first()).toContainText("这条较新的笔记排在首位");
  await expect(edited).toContainText("保留这条跨栏编辑的记录");
  await expect(edited.getByRole("button", { name: "编辑" })).toBeFocused();
  await expect(text.getByRole("heading")).toHaveText(current);
});
