import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const routingFile = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const defaultTitle = "1.1 默认路由";
const prefixTitle = "1.2 最长前缀匹配";
const defaultBody = "当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。";
const prefixBody = "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。";

test("从首页仅导入示例教材，按原书顺序列出小节，切换时只显示当前节原文", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const start = dialog.getByRole("button", { name: "开始学习" });
  await expect(start).toBeDisabled();

  const chooser = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "选择教材文件" }).press("Enter");
  await (await chooser).setFiles(routingFile);
  await expect(start).toBeEnabled();
  await start.press("Enter");
  await expect(page).toHaveURL(/\/reader$/);
  await expect(page.getByRole("heading", { level: 1, name: "路由选择入门" })).toBeVisible();

  const directory = page.getByRole("navigation", { name: "小节目录" });
  await expect(directory.getByRole("button")).toHaveText([defaultTitle, prefixTitle]);
  const article = page.getByRole("article");
  await expect(article.getByRole("heading", { name: defaultTitle })).toBeVisible();
  await expect(article).toContainText(defaultBody);
  await expect(article).not.toContainText(prefixBody);

  await directory.getByRole("button", { name: prefixTitle }).press("Enter");
  await expect(article.getByRole("heading", { name: prefixTitle })).toBeVisible();
  await expect(article).toContainText(prefixBody);
  await expect(article).not.toContainText(defaultBody);

  await directory.getByRole("button", { name: defaultTitle }).click();
  await expect(article.getByRole("heading", { name: defaultTitle })).toBeVisible();
  await expect(article).toContainText(defaultBody);
  await expect(article).not.toContainText(prefixBody);
});

test("导入失败时保留正在阅读的小节，重新导入成功后显示新教材第一节并清除错误", async ({ page }) => {
  await page.goto("/reader");
  const file = page.getByLabel("导入教材 TXT", { exact: true });
  const directory = page.getByRole("navigation", { name: "小节目录" });
  const article = page.getByRole("article");
  await file.setInputFiles(routingFile);
  await directory.getByRole("button", { name: prefixTitle }).click();
  await expect(article).toContainText(prefixBody);

  await file.setInputFiles({ name: "空教材.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) });
  const error = page.getByRole("alert");
  await expect(error).toBeVisible();
  await expect(directory.getByRole("button")).toHaveText([defaultTitle, prefixTitle]);
  await expect(article.getByRole("heading", { name: prefixTitle })).toBeVisible();
  await expect(article).toContainText(prefixBody);

  await file.setInputFiles({
    name: "交换基础.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "交换基础\n\n1.1 地址学习\n\n交换机学习源地址。\n\n1.2 帧转发\n\n交换机查询目的地址。",
    ),
  });
  await expect(page.getByRole("heading", { level: 1, name: "交换基础" })).toBeVisible();
  await expect(directory.getByRole("button")).toHaveText(["1.1 地址学习", "1.2 帧转发"]);
  await expect(article.getByRole("heading", { name: "1.1 地址学习" })).toBeVisible();
  await expect(article).toContainText("交换机学习源地址。");
  await expect(error).toBeHidden();
});
