import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const bookFile = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quizFile = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));
const defaultPrompt = "什么时候会用到默认路由？";
const prefixPrompt = "一个目的地址同时匹配 /16 和 /24 两条路由，应优先选择哪条？为什么？";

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

test("更换题库失败时报告未匹配题目的序号与小节，保留原配套文件和题目", async ({ page }) => {
  const wrongSection = "1.2 最短前缀匹配";
  const replace = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "更换题库" }).press("Enter");
  await (await replace).setFiles({
    name: "小节错误.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        questions: [
          { section: "1.1 默认路由", prompt: "第一道新题", referenceAnswer: "答案一" },
          { section: wrongSection, prompt: "第二道新题", referenceAnswer: "答案二" },
        ],
      }),
    ),
  });
  const error = page.getByRole("alert");
  await expect(error).toContainText(/第\s*2\s*题/);
  await expect(error).toContainText(wrongSection);
  await page.getByRole("button", { name: /路由选择入门\.json/ }).click();
  const table = page.getByRole("table", { name: "题目与教材小节" });
  await expect(table).toContainText(defaultPrompt);
  await expect(table).toContainText(prefixPrompt);
  await expect(table).not.toContainText("第一道新题");
});
