import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const upper = "上册 · 网络及信息安全知识点总结";
const lower = "下册 · 总复习";
const written = {
  section: upper,
  prompt: "简述信息安全的目标。",
  referenceAnswer: "保护信息的保密性、完整性和可用性。",
};
const choice = {
  section: upper,
  prompt: "以下哪个概念强调信息不被未经授权地修改？",
  type: "single_choice",
  options: { A: "保密性", B: "完整性" },
  answer: "B",
};

async function start(
  page: Page,
  format: "txt" | "pdf",
  questions: (typeof written | typeof choice)[],
) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name: "复习题.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ questions })),
  });
  await dialog
    .getByLabel("教材文件", { exact: true })
    .setInputFiles(
      fileURLToPath(new URL(`../../../examples/路由选择入门.${format}`, import.meta.url)),
    );
  const begin = dialog.getByRole("button", { name: "开始学习" });
  await expect(begin).toBeEnabled();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await begin.press("Enter");
  const practice = page.getByRole("region", { name: "配套练习" });
  const content = practice.getByRole("region", { name: "练习内容" });
  return {
    practice,
    content,
    reader: page.getByRole("region", { name: "教材正文" }),
    locate: page.getByRole("button", { name: "定位到当前题目出处" }),
    chapter: practice.getByRole("combobox", { name: "选择章节" }),
    jump: content.getByRole("combobox", { name: "跳转到题目" }),
  };
}

test("窄屏导入四道章节与教材不匹配的题，直接作答并从资料库继续原题", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const { practice, content, jump } = await start(page, "txt", [
    written,
    { ...written, prompt: "什么是保密性？" },
    { ...written, prompt: "什么是完整性？" },
    { ...written, prompt: "什么是可用性？" },
  ]);
  await page.getByRole("button", { name: "练习", exact: true }).click();
  await expect(practice).toContainText(upper);
  await expect(content).toContainText("独立练习");
  await expect(content.getByRole("heading")).toHaveText(written.prompt);
  await jump.click();
  await page.getByRole("option", { name: "第 4 题" }).click();
  const input = content.getByRole("textbox", { name: "我的作答" });
  await input.fill("有需要时可以访问。");
  expect(await practice.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("link", { name: "继续第 4 题" }).click();
  await expect(content.getByRole("heading")).toHaveText("什么是可用性？");
  await expect(input).toHaveValue("有需要时可以访问。");
});

test("切换独立章节并跨组订正错题时保留教材位置，不显示原文定位", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  const { practice, content, reader, chapter, locate, jump } = await start(page, "txt", [
    written,
    { ...written, section: lower, prompt: "如何检查备份？" },
    choice,
  ]);
  await expect(chapter).toContainText(upper);
  await page.getByRole("button", { name: "下一节", exact: true }).press("Enter");
  await expect(reader).toContainText("1.2 最长前缀匹配");
  await practice.getByRole("button", { name: "下一题", exact: true }).press("Enter");
  await expect(jump).toHaveText("题库第 3 题");
  await expect(content.getByRole("heading")).toHaveText(choice.prompt);
  await expect(locate).toHaveCount(0);
  await expect(content.getByRole("button", { name: "回到教材原文" })).toHaveCount(0);
  await content.getByRole("radio", { name: /A 保密性/ }).press("Space");
  const submit = content.getByRole("button", { name: "提交答案" });
  await submit.press("Enter");
  await expect(content.getByRole("button", { name: "回看原文" })).toHaveCount(0);
  await chapter.press("Enter");
  await page.getByRole("option", { name: lower }).press("Enter");
  await expect(content.getByRole("heading")).toHaveText("如何检查备份？");
  await expect(reader).toContainText("1.2 最长前缀匹配");
  // 在列表标题的下一帧回焦前选中错题，回车仍应打开已选中的题目。
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await practice.getByRole("button", { name: "错题回看（1）" }).press("Enter");
  const review = practice.getByRole("region", { name: "错题回看" });
  const mistake = review.getByRole("button", { name: /第 3 题/ });
  await mistake.focus();
  await page.clock.runFor(16);
  await expect(mistake).toBeFocused();
  await page.clock.resume();
  await page.keyboard.press("Enter");
  await expect(review.getByRole("heading")).toHaveText(choice.prompt);
  await expect(review.getByRole("button", { name: "回看原文" })).toHaveCount(0);
  await expect(locate).toHaveCount(0);
  await review.getByRole("button", { name: "重新作答" }).press("Enter");
  await expect(chapter).toContainText(upper);
  await expect(content.getByRole("radio", { name: /A 保密性/ })).toBeChecked();
  await content.getByRole("radio", { name: /B 完整性/ }).check();
  await submit.click();
  await expect(content).toContainText("回答正确！");
  await expect(practice.getByRole("button", { name: "错题回看（0）" })).toBeVisible();
  await expect(reader).toContainText("1.2 最长前缀匹配");
});

test("PDF 混合题库从页码切到独立章节时保留原页，选回教材标题可定位摘录", async ({ page }) => {
  const first = {
    section: "1.1 默认路由",
    prompt: "什么时候会用到默认路由？",
    referenceAnswer: "目的地址没有匹配到更具体的路由时。",
    quote: "路由器可以使用默认路由转发",
  };
  const second = {
    section: "第 2 页",
    prompt: "路由按什么顺序匹配？",
    referenceAnswer: "优先选择前缀最长的那一条。",
  };
  const { content, reader, chapter, locate } = await start(page, "pdf", [first, written, second]);
  const prompt = content.getByRole("heading");
  const sheet = reader.getByRole("figure");
  await expect(prompt).toHaveText(first.prompt);
  await expect(sheet).toHaveAccessibleName("PDF 原版第 1 页");
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(prompt).toHaveText(second.prompt);
  await expect(sheet).toHaveAccessibleName("PDF 原版第 2 页");
  await chapter.click();
  await page.getByRole("option", { name: upper }).click();
  await expect(prompt).toHaveText(written.prompt);
  await expect(content).toContainText("独立练习");
  await expect(locate).toHaveCount(0);
  await expect(sheet).toHaveAccessibleName("PDF 原版第 2 页");
  await chapter.click();
  await page.getByRole("option", { name: first.section }).click();
  await expect(prompt).toHaveText(first.prompt);
  await expect(sheet).toHaveAccessibleName("PDF 原版第 1 页");
  await locate.press("Enter");
  await expect(reader).toBeFocused();
  await expect
    .poll(() =>
      page.evaluate(() => Array.from(CSS.highlights.get("note-source") ?? [], String).join("")),
    )
    .toContain(first.quote);
});
