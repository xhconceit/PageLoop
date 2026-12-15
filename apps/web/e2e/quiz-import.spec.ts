import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const bookFile = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quizFile = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));
const defaultPrompt = "什么时候会用到默认路由？";
const prefixPrompt = "一个目的地址同时匹配 /16 和 /24 两条路由，应优先选择哪条？为什么？";
const replacement = {
  name: "更新版.json",
  mimeType: "application/json",
  buffer: Buffer.from(
    JSON.stringify({
      questions: [
        { section: "1.1 默认路由", prompt: "默认路由的前缀长度？", referenceAnswer: "0" },
      ],
    }),
  ),
};

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(bookFile);
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await page.getByRole("link", { name: "首页" }).click();

  const recent = page.getByRole("region", { name: "最近学习" });
  const chooser = page.waitForEvent("filechooser");
  await recent.getByRole("button", { name: "添加题库" }).press("Enter");
  await (await chooser).setFiles(quizFile);
  await expect(page.getByRole("button", { name: /路由选择入门\.json/ })).toBeVisible();
});

test("从最近学习添加题库后，可在配套文件中核对题数和每道题所属小节", async ({ page }) => {
  const quiz = page.getByRole("button", { name: /路由选择入门\.json/ });
  await expect(quiz).toContainText("2 题");
  await quiz.click();
  const table = page.getByRole("table", { name: "题目与教材小节" });
  const firstQuestion = table.getByRole("row").filter({ hasText: defaultPrompt });
  const secondQuestion = table.getByRole("row").filter({ hasText: prefixPrompt });
  await expect(firstQuestion.getByText("1.1 默认路由", { exact: true })).toBeVisible();
  await expect(secondQuestion.getByText("1.2 最长前缀匹配", { exact: true })).toBeVisible();
});

test("更换题库后预览同时保留教材小节和独立练习的原章节名", async ({ page }) => {
  const section = "上册 · 网络及信息安全知识点总结";
  const replace = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "更换题库" }).press("Enter");
  await (await replace).setFiles({
    name: "混合章节.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        questions: [
          { section: "1.1 默认路由", prompt: "第一道新题", referenceAnswer: "答案一" },
          { section, prompt: "第二道新题", referenceAnswer: "答案二" },
        ],
      }),
    ),
  });
  const quiz = page.getByRole("button", { name: /混合章节\.json/ });
  await expect(quiz).toContainText("独立 1 题");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await quiz.press("Enter");
  const preview = page.getByRole("region", { name: "题库预览" });
  await expect(preview).toContainText("1 题已关联教材，1 题按题库章节独立练习。");
  const table = preview.getByRole("table", { name: "题目与练习分组" });
  const first = table.getByRole("row").filter({ hasText: "第一道新题" });
  const second = table.getByRole("row").filter({ hasText: "第二道新题" });
  await expect(first).toContainText("1.1 默认路由");
  await expect(first).not.toContainText("独立练习");
  await expect(second).toContainText(section);
  await expect(second).toContainText("独立练习");
});

test("更换题库失败时报告题号和错误字段，保留原配套文件和题目", async ({ page }) => {
  const replace = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "更换题库" }).press("Enter");
  await (await replace).setFiles({
    name: "缺少题干.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        questions: [
          { section: "1.1 默认路由", prompt: "第一道新题", referenceAnswer: "答案一" },
          { section: "1.2 最短前缀匹配", prompt: "", referenceAnswer: "答案二" },
        ],
      }),
    ),
  });
  const error = page.getByRole("alert");
  await expect(error).toContainText(/第\s*2\s*题/);
  await expect(error).toContainText("prompt");
  const change = page.getByRole("button", { name: "更换题库" });
  await expect(change).toHaveAccessibleDescription(/第\s*2\s*题.*prompt/);
  await expect(change).toBeFocused();
  await page.getByRole("button", { name: /路由选择入门\.json/ }).click();
  const table = page.getByRole("table", { name: "题目与教材小节" });
  await expect(table).toContainText(defaultPrompt);
  await expect(table).toContainText(prefixPrompt);
  await expect(table).not.toContainText("第一道新题");
});

test("更换已作答的题库前说明影响，取消保留错题和草稿，确认后才替换", async ({ page }) => {
  await page.getByRole("link", { name: "进入练习" }).click();
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await answer.fill("有具体路由时");
  await page.getByRole("button", { name: "提交并对照参考答案" }).click();
  await page.getByRole("button", { name: "我答错了" }).click();
  await page.getByRole("button", { name: "下一节练习" }).click();
  await answer.fill("尚未提交");
  const home = page.getByRole("link", { name: "首页" });
  await home.click();
  const change = page.getByRole("button", { name: "更换题库", exact: true });
  const choose = page.waitForEvent("filechooser");
  await change.press("Enter");
  await (await choose).setFiles(replacement);
  const confirmation = page.getByRole("dialog", { name: /更换题库/ });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText("路由选择入门.json");
  await expect(confirmation).toContainText("更新版.json");
  await expect(confirmation).toContainText("已作答 1 题");
  await expect(confirmation).toContainText("草稿 1 题");
  await expect(confirmation).toContainText("自评 1 题");
  await expect(confirmation.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(change).toBeFocused();
  await expect(page.getByRole("link", { name: "待订正 1 题" })).toBeVisible();
  await page.getByRole("link", { name: "继续第 2 题" }).click();
  await expect(answer).toHaveValue("尚未提交");
  await home.click();
  await page.getByLabel("选择 JSON 题库").setInputFiles(replacement);
  await confirmation.getByRole("button", { name: "确认更换" }).press("Enter");
  await expect(change).toBeFocused();
  await expect(page.getByRole("button", { name: /更新版\.json/ })).toBeVisible();
  const recent = page.getByRole("region", { name: "最近学习" });
  await expect(recent).toContainText("已作答 0 / 1 题");
  await expect(recent).not.toContainText(/有作答草稿|待订正/);
  await expect(recent).toContainText("1.2 最长前缀匹配");
});

test("只有草稿时也要确认，窄屏取消后仍可接着写", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.getByRole("link", { name: "进入练习" }).click();
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await answer.fill("原题库的草稿");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByLabel("选择 JSON 题库").setInputFiles(replacement);
  const dialog = page.getByRole("dialog", { name: /更换题库/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "确认更换" })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole("button", { name: "取消" }).click();
  await page.getByRole("link", { name: "继续第 1 题" }).click();
  await expect(answer).toHaveValue("原题库的草稿");
});

test("重选原题库或文件无效时不要求确认，保留已有作答", async ({ page }) => {
  await page.getByRole("link", { name: "进入练习" }).click();
  await page.getByRole("textbox", { name: "我的作答" }).fill("找不到更具体的匹配时");
  await page.getByRole("button", { name: "提交并对照参考答案" }).click();
  await page.getByRole("link", { name: "首页" }).click();

  const picker = page.getByLabel("选择 JSON 题库");
  const change = page.getByRole("button", { name: "更换题库", exact: true });
  await picker.setInputFiles(quizFile);
  await expect(change).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await picker.setInputFiles({ ...replacement, buffer: Buffer.from("无效 JSON") });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "关闭题库错误提示" }).press("Enter");
  await expect(change).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(change).not.toHaveAttribute("aria-describedby");
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("已作答 1 / 2 题");
});
