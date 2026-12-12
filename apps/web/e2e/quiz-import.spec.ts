import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const bookFile = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quizFile = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));
const defaultPrompt = "什么时候会用到默认路由？";
const prefixPrompt = "一个目的地址同时匹配 /16 和 /24 两条路由，应优先选择哪条？为什么？";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "导入学习资料" }).press("Enter");
  await page.getByLabel("导入教材 TXT", { exact: true }).setInputFiles(bookFile);
  const quizImport = page.getByRole("button", { name: "导入题库 JSON", exact: true });
  await expect(quizImport).toBeEnabled();
  const chooser = page.waitForEvent("filechooser");
  await quizImport.press("Enter");
  await (await chooser).setFiles(quizFile);
  await expect(page.getByText(/路由选择入门\.json/)).toBeVisible();
});

test("导入配套题库后显示题数，展开可核对每道题与教材小节", async ({ page }) => {
  await expect(page.getByText(/2\s*道?题/)).toBeVisible();
  await page.getByText("查看题目与小节", { exact: true }).click();
  const table = page.getByRole("table");
  const firstQuestion = table.getByRole("row").filter({ hasText: defaultPrompt });
  const secondQuestion = table.getByRole("row").filter({ hasText: prefixPrompt });
  await expect(firstQuestion.getByText("1.1 默认路由", { exact: true })).toBeVisible();
  await expect(secondQuestion.getByText("1.2 最长前缀匹配", { exact: true })).toBeVisible();
});

test("报告未匹配题目的序号与小节，保留已导入的题库直至更换教材", async ({ page }) => {
  const wrongSection = "1.2 最短前缀匹配";
  await page.getByLabel("导入题库 JSON", { exact: true }).setInputFiles({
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
  const quizName = page.getByText(/路由选择入门\.json/);
  await expect(quizName).toBeVisible();
  await page.getByText("查看题目与小节", { exact: true }).click();
  const table = page.getByRole("table");
  await expect(table).toContainText(defaultPrompt);
  await expect(table).toContainText(prefixPrompt);
  await expect(table).not.toContainText("第一道新题");

  await page.getByLabel("导入教材 TXT", { exact: true }).setInputFiles({
    name: "交换基础.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("交换基础\n\n1.1 地址学习\n\n交换机学习源地址。"),
  });
  await expect(page.getByRole("heading", { level: 1, name: "交换基础" })).toBeVisible();
  await expect(quizName).toBeHidden();
  await expect(page.getByText(prefixPrompt, { exact: true })).toBeHidden();
  await expect(error).toBeHidden();
});
