import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const bookFile = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quizFile = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));

test("导入多本教材后按题库文件名搜索，键盘打开原教材恢复小节和题库", async ({ page }) => {
  await page.goto("/");
  const importButton = page.getByRole("button", { name: "导入学习资料" });
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const start = dialog.getByRole("button", { name: "开始学习" });
  const home = page.getByRole("link", { name: /首页|资料库/ });

  await importButton.click();
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(bookFile);
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name: "前缀练习.json",
    mimeType: "application/json",
    buffer: readFileSync(quizFile),
  });
  await start.click();
  await page.getByRole("button", { name: "1.2 最长前缀匹配" }).click();
  await home.click();

  await importButton.click();
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "交换基础.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("交换基础\n\n1.1 地址学习\n\n交换机学习源地址。"),
  });
  await start.click();
  await expect(page.getByRole("article")).toContainText("交换机学习源地址。");
  await home.click();

  const library = page.getByRole("region", { name: "全部资料" });
  const search = library.getByRole("searchbox", { name: "搜索书名或题库" });
  const firstBook = library.getByRole("link", { name: /路由选择入门/ });
  const secondBook = library.getByRole("link", { name: /交换基础/ });
  await expect(firstBook).toBeVisible();
  await expect(secondBook).toBeVisible();
  await expect(library.getByRole("link").first()).toContainText("交换基础");
  await expect(firstBook.getByRole("progressbar")).toHaveText("100%");

  await search.fill("线性代数");
  await expect(library.getByRole("link")).toHaveCount(0);
  await library.getByRole("button", { name: "清空搜索" }).click();
  await expect(search).toBeFocused();
  await expect(firstBook).toBeVisible();
  await expect(secondBook).toBeVisible();
  await search.fill("前缀练习");
  await expect(firstBook).toBeVisible();
  await expect(secondBook).toBeHidden();

  await firstBook.press("Enter");
  await expect(page).toHaveURL(/\/reader$/);
  await expect(page.getByRole("article")).toContainText("1.2 最长前缀匹配");
  await expect(page.getByRole("region", { name: "已导入的题库" })).toContainText("前缀练习.json");
  await home.click();
  await expect(library.getByRole("link").first()).toContainText("路由选择入门");
  await expect(firstBook).toHaveAttribute("aria-current", "true");
});

test("窄屏显示教材位置，键盘预览配套文件后返回题库卡片", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 840 });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([bookFile, quizFile]);
  await dialog.getByRole("textbox", { name: "资料名称" }).fill("网络基础复习".repeat(12));
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await page.getByRole("link", { name: "首页" }).click();

  const files = page.getByRole("region", { name: "当前教材配套文件" });
  const library = page.getByRole("region", { name: "全部资料" });
  await expect(files.getByRole("link")).toContainText("50%");
  await expect(library.getByRole("progressbar")).toHaveText("50%");
  await expect(library.getByRole("link")).toBeInViewport({ ratio: 1 });
  const preview = files.getByRole("button", { name: /路由选择入门\.json/ });
  await preview.press("Enter");
  await expect(dialog.getByRole("table")).toContainText("1.2 最长前缀匹配");
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(preview).toBeFocused();
});

test("从最近学习添加题库，更换为不匹配的题库时仍保留原配套文件", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(bookFile);
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await page.getByRole("link", { name: /首页|资料库/ }).click();

  const recent = page.getByRole("region", { name: "最近学习" });
  const add = page.waitForEvent("filechooser");
  await recent.getByRole("button", { name: "添加题库" }).press("Enter");
  await (await add).setFiles(quizFile);
  const quizName = page.getByText("路由选择入门.json", { exact: true });
  await expect(quizName).toBeVisible();

  const replace = page.waitForEvent("filechooser");
  await recent.getByRole("button", { name: "更换题库" }).press("Enter");
  await (await replace).setFiles({
    name: "错误题库.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        questions: [{ section: "1.3 不存在的小节", prompt: "问题", referenceAnswer: "答案" }],
      }),
    ),
  });
  await expect(page.getByRole("alert")).toContainText("1.3 不存在的小节");
  await expect(quizName).toBeVisible();
  await recent.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(page.getByRole("region", { name: "已导入的题库" })).toContainText(
    "路由选择入门.json",
  );
});
