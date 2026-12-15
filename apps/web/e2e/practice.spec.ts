import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const book = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quiz = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));

async function openRoutingExample(page: Page, quizFile = quiz) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([book, quizFile]);
  await dialog.getByRole("button", { name: "开始学习" }).click();

  const practice = page.getByRole("region", { name: "配套练习" });
  return {
    practice,
    article: page.getByRole("article"),
    answer: practice.getByRole("textbox", { name: "我的作答" }),
    submit: practice.getByRole("button", { name: "提交并对照参考答案" }),
  };
}

test("按节提交并自评，切换后保留每题作答，区分掌握题数和资料库提交进度", async ({ page }) => {
  const { article, practice, answer, submit } = await openRoutingExample(page);
  const first = "没有更具体的路由匹配目的地址时";
  const second = "选 /16，因为它覆盖的地址更多";
  await expect(practice).toContainText("什么时候会用到默认路由？");
  await expect(answer).toBeEditable();
  await expect(submit).toBeDisabled();
  await answer.fill("  \n ");
  await expect(submit).toBeDisabled();
  await expect(practice).not.toContainText("目的地址没有匹配到更具体的路由时。");
  await answer.fill(first);
  await submit.press("Enter");
  await expect(practice.getByLabel("自评对照")).toBeFocused();
  await expect(practice).toContainText(first);
  await expect(practice).toContainText("目的地址没有匹配到更具体的路由时。");
  await practice.getByRole("button", { name: /我答对了/ }).press("Enter");

  await expect(article).toContainText("路由器优先选择前缀最长的那一条");
  await expect(practice).toContainText("一个目的地址同时匹配 /16 和 /24 两条路由");
  await expect(practice).toContainText("已掌握 1 / 2 题");
  await expect(answer).toHaveValue("");
  await answer.fill(second);
  await submit.click();
  await expect(practice).toContainText(second);
  await expect(practice).toContainText("选择 /24，因为它的匹配前缀更长。");
  await practice.getByRole("button", { name: /我答错了/ }).click();
  await expect(practice.getByText("答错", { exact: true })).toBeVisible();
  await expect(practice).toContainText("已掌握 1 / 2 题");

  await practice.getByRole("button", { name: "上一节练习" }).click();
  await expect(article).toContainText("1.1 默认路由");
  await expect(practice).toContainText(first);
  await expect(practice).not.toContainText(second);
  await practice.getByRole("button", { name: "下一节练习" }).click();
  await expect(practice).toContainText(second);
  await expect(practice.getByText("答错", { exact: true })).toBeVisible();

  await page.getByRole("banner").getByRole("link", { name: "首页" }).click();
  const material = page.getByRole("region", { name: "最近学习" });
  await expect(material).toContainText("已掌握 1 / 2 题");
  await expect(material).toContainText("已作答 2 / 2 题");
  await material.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(practice).toContainText("已掌握 1 / 2 题");
  await expect(practice).toContainText(second);
});

test("键盘切换练习章节到首尾时保留焦点，禁用方向不可再激活", async ({ page }) => {
  const { practice, article } = await openRoutingExample(page);
  const previous = practice.getByRole("button", { name: "上一节练习" });
  const next = practice.getByRole("button", { name: "下一节练习" });
  await next.press("Enter");
  await expect(article).toContainText("1.2 最长前缀匹配");
  await expect(next).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(next).toBeFocused();
  await expect(article).toContainText("1.2 最长前缀匹配");
  await page.keyboard.press("Shift+Tab");
  await expect(previous).toBeFocused();
  await page.keyboard.press("Space");
  await expect(article).toContainText("1.1 默认路由");
  await expect(previous).toBeDisabled();
  await page.keyboard.press("Space");
  await expect(previous).toBeFocused();
  await expect(article).toContainText("1.1 默认路由");
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
});

test("在自评对照时选中教材文字，Escape 只收起划词工具并保留练习", async ({ page }) => {
  const { practice, answer, submit, article } = await openRoutingExample(page);
  await answer.fill("没有匹配到更具体的路由时");
  await submit.press("Enter");
  const comparison = practice.getByLabel("自评对照");
  await expect(comparison).toBeFocused();
  await article.getByText("当目的地址没有匹配到更具体的路由时").selectText();
  const tools = page.getByRole("group", { name: "阅读标注" });
  await expect(tools).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tools).toBeHidden();
  await expect(comparison).toBeVisible();
  await expect(page.getByRole("region", { name: "教材正文" })).toBeFocused();
});

test("自评对照可直接重答，取消时还原未自评的答案且不计入错题", async ({ page }) => {
  const { practice, answer, submit } = await openRoutingExample(page);
  await answer.fill("没有匹配到更具体的路由时");
  await submit.press("Enter");
  const retry = practice.getByRole("button", { name: "再练一次" });
  await expect(retry).toBeVisible();
  await retry.press("Enter");
  await expect(answer).toBeFocused();
  await expect(answer).toHaveValue("没有匹配到更具体的路由时");
  await answer.fill("修改中的答案");
  await practice.getByRole("button", { name: "取消重答" }).press("Enter");
  const comparison = practice.getByLabel("自评对照");
  await expect(comparison).toBeFocused();
  await expect(comparison).toContainText("没有匹配到更具体的路由时");
  await expect(practice.getByRole("button", { name: "我答错了" })).toBeVisible();
  await expect(practice.getByRole("button", { name: "错题回看（0）" })).toBeVisible();
  await expect(practice).toContainText("已掌握 0 / 2 题");
});

test("全屏练习的标题和底部导航靠近面板两侧，题干保持居中排版", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { practice } = await openRoutingExample(page);
  await page.getByRole("button", { name: "向左收起" }).click();
  await expect(page.getByRole("article")).toBeHidden();
  const panel = await practice.boundingBox();
  const title = await practice.getByRole("heading", { name: "配套练习" }).boundingBox();
  const prompt = await practice.getByRole("heading", { level: 3 }).boundingBox();
  const footer = await practice.getByRole("navigation", { name: "练习章节" }).boundingBox();
  if (!panel || !title || !prompt || !footer) {
    throw new Error("未显示完整的全屏练习");
  }
  expect(title.x - panel.x).toBeLessThanOrEqual(40);
  expect(panel.x + panel.width - footer.x - footer.width).toBeLessThanOrEqual(40);
  expect(prompt.width).toBeLessThanOrEqual(720);
  expect(prompt.x + prompt.width / 2).toBeCloseTo(panel.x + panel.width / 2, 0);
});

test("窄屏提交后对照答案与自评按钮能同屏时，无需额外滚动即可自评", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 508 });
  const { practice, answer, submit } = await openRoutingExample(page);
  await page.getByRole("button", { name: "练习", exact: true }).click();
  await answer.fill("先查找路由表。\n逐条比较前缀。\n未匹配具体路由时，\n转发到默认路由。");
  await submit.click();
  await expect(practice.getByLabel("自评对照")).toBeInViewport({ ratio: 1 });
  await expect(practice.getByRole("button", { name: /我答对了/ })).toBeInViewport({ ratio: 1 });
});

test("末题重答预填上次作答，取消后仍是原记录，答对后留在本题", async ({ page }) => {
  const { article, practice, answer, submit } = await openRoutingExample(page);
  const section = practice.getByRole("combobox", { name: "选择章节" });
  await expect(section).toBeVisible();
  await section.press("Enter");
  await expect(page.getByRole("option", { name: /1\.2 最长前缀匹配/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(section).toBeFocused();
  await section.press("ArrowDown");
  await expect(page.getByRole("option", { name: /1\.2 最长前缀匹配/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(article).toContainText("1.2 最长前缀匹配");

  const retry = practice.getByRole("button", { name: "再练一次" });
  await answer.fill("选 /16");
  await submit.click();
  await practice.getByRole("button", { name: /我答错了/ }).click();
  await retry.click();
  await expect(answer).toHaveValue("选 /16");
  await answer.fill("还没想好");
  await practice.getByRole("button", { name: "取消重答" }).click();
  await expect(practice).toContainText("选 /16");
  await expect(practice).not.toContainText("还没想好");
  await expect(practice).toContainText("已掌握 0 / 2 题");

  await retry.click();
  await answer.fill("应选前缀更长的 /24");
  await submit.click();
  await practice.getByRole("button", { name: "我答对了", exact: true }).click();
  await expect(practice).toContainText("应选前缀更长的 /24");
  await expect(practice).toContainText("已掌握 1 / 2 题");
  await expect(article).toContainText("1.2 最长前缀匹配");
  await practice.getByRole("button", { name: "改评为答错" }).click();
  await expect(practice).toContainText("已掌握 0 / 2 题");
  await expect(practice).toContainText("应选前缀更长的 /24");
});

test("论述题支持分段写作、切题恢复草稿、提交后对照自评和重答", async ({ page }) => {
  const mixed = fileURLToPath(
    new URL("../../../examples/路由选择入门-混合题库.json", import.meta.url),
  );
  const { practice, answer, submit } = await openRoutingExample(page, mixed);
  await practice.getByRole("button", { name: "下一节练习" }).click();
  await practice.getByRole("combobox", { name: "跳转到题目" }).click();
  await page.getByRole("option", { name: "第 5 题" }).click();
  await expect(practice).toContainText("论述题");
  await expect(answer).toHaveAttribute("placeholder", /分条作答/);
  expect(await answer.evaluate((input) => input.clientHeight)).toBeGreaterThanOrEqual(176);
  await answer.fill(" \n ");
  await expect(submit).toBeDisabled();
  await answer.fill("最长前缀匹配");
  await expect(practice).toContainText("6 字");
  const draft = "1. 优先选择 /24。\n\n2. 没有具体匹配时才使用默认路由。";
  await answer.fill(draft);
  await practice.getByRole("button", { name: "上一题" }).click();
  await expect(practice).toContainText("简答题");
  await expect(answer).toHaveValue("");
  await practice.getByRole("button", { name: "下一题", exact: true }).click();
  await expect(answer).toHaveValue(draft);
  await expect(practice).not.toContainText("若总是优先使用默认路由");
  await submit.press("Enter");
  const comparison = practice.getByLabel("自评对照");
  await expect(comparison).toBeFocused();
  await expect(comparison).toContainText("若总是优先使用默认路由");
  await expect(practice).toContainText("已掌握 0 / 5 题");
  await practice.getByRole("button", { name: "我答对了", exact: true }).click();
  await expect(practice).toContainText("已掌握 1 / 5 题");
  await practice.getByRole("button", { name: "再练一次" }).click();
  await expect(answer).toHaveValue(draft);
  await answer.fill("新思路");
  await practice.getByRole("button", { name: "取消重答" }).click();
  await expect(comparison).toContainText("优先选择 /24");
  await expect(practice).toContainText("已掌握 1 / 5 题");
});

test("按题库原题号跳转到本节练习，保留草稿并更新节内题序", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const questions = [
    {
      section: "1.1 默认路由",
      prompt: "默认路由的作用？",
      referenceAnswer: "转发未匹配的数据包。",
    },
    { section: "1.2 最长前缀匹配", prompt: "哪个前缀更长？", referenceAnswer: "/24。" },
    { section: "1.1 默认路由", prompt: "默认路由的前缀长度？", referenceAnswer: "0 位。" },
  ];
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(book);
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name: "交错题号.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ questions })),
  });
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const practice = page.getByRole("region", { name: "配套练习" });
  const picker = practice.getByRole("combobox", { name: "跳转到题目" });
  const answer = practice.getByRole("textbox", { name: "我的作答" });
  await answer.fill("转发数据包");
  await picker.click();
  await expect(page.getByRole("option")).toHaveText(["第 3 题"]);
  await page.getByRole("option", { name: "第 3 题" }).click();
  await expect(practice.getByRole("heading", { name: "默认路由的前缀长度？" })).toBeFocused();
  await expect(practice.getByRole("navigation", { name: "本节题目" })).toContainText("2 / 2");
  await expect(answer).toHaveValue("");
  await picker.press("Enter");
  await page.getByRole("option", { name: "第 1 题" }).press("Enter");
  await expect(answer).toHaveValue("转发数据包");
  const prompt = practice.getByRole("heading", { name: "默认路由的作用？" });
  await expect(prompt).toBeFocused();
  await expect(prompt).toHaveCSS("outline-style", "solid");
});

test("从空小节用键盘跳到唯一有题的小节，入口消失后焦点交给题干", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const questions = [
    { section: "1.2 最长前缀匹配", prompt: "哪个前缀更长？", referenceAnswer: "/24。" },
  ];
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(book);
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name: "第二节.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ questions })),
  });
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const practice = page.getByRole("region", { name: "配套练习" });
  const prompt = practice.getByRole("heading", { name: "哪个前缀更长？" });
  await practice.getByRole("button", { name: "前往下一个有练习的小节" }).press("Enter");
  await expect(prompt).toBeFocused();
  await page.getByRole("button", { name: "上一节", exact: true }).click();
  await practice.getByRole("combobox", { name: "选择章节" }).press("ArrowDown");
  await page.getByRole("option", { name: "1.2 最长前缀匹配" }).press("Enter");
  await expect(prompt).toBeFocused();
});

test("窄屏抽屉切题保留各自草稿，章节选择和翻节跳过无题小节", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const sections = "1.1 地址\n地址正文\n\n1.2 补充\n补充正文\n\n1.3 路由\n路由正文";
  const questions = [
    { section: "1.1 地址", prompt: "地址有什么用途？", referenceAnswer: "标识接口。" },
    { section: "1.1 地址", prompt: "IPv4 地址有多少位？", referenceAnswer: "32 位。" },
    { section: "1.3 路由", prompt: "如何选路？", referenceAnswer: "最长前缀匹配。" },
  ];
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([
    { name: "网络.txt", mimeType: "text/plain", buffer: Buffer.from(sections) },
    {
      name: "练习.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ questions })),
    },
  ]);
  await dialog.getByRole("button", { name: "开始学习" }).click();

  const open = page.getByRole("button", { name: "练习", exact: true });
  await open.click();
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  const practice = drawer.getByRole("region", { name: "配套练习" });
  const answer = practice.getByRole("textbox", { name: "我的作答" });
  await expect(answer).toBeEditable();
  await answer.fill("用来标识");
  await practice.getByRole("button", { name: "下一题", exact: true }).click();
  await expect(answer).toHaveValue("");
  await answer.fill("32 位");
  await practice.getByRole("button", { name: "上一题", exact: true }).click();
  await expect(answer).toHaveValue("用来标识");

  const picker = practice.getByRole("combobox", { name: "选择章节" });
  await picker.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await picker.click();
  const route = page.getByRole("option", { name: /1\.3 路由/ });
  await expect(route).toBeInViewport();
  await expect(page.getByRole("option", { name: /1\.2 补充/ })).toHaveCount(0);
  await route.click();
  await expect(practice).toContainText("如何选路？");
  await expect(answer).toHaveValue("");
  await drawer.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(page.getByRole("article")).toContainText("路由正文");
  await open.click();
  await practice.getByRole("button", { name: "上一节练习" }).click();
  await expect(answer).toHaveValue("用来标识");
  await practice.getByRole("button", { name: "下一节练习" }).click();
  await expect(practice).toContainText("如何选路？");
  await practice.getByRole("button", { name: "回到教材原文" }).click();
  await expect(drawer).toBeHidden();
  await page.getByRole("button", { name: "上一节", exact: true }).click();
  await open.click();
  await expect(practice).toContainText("本节暂无练习");
  await expect(answer).toHaveCount(0);
  await practice.getByRole("button", { name: "上一节练习" }).click();
  await expect(answer).toHaveValue("用来标识");
});
