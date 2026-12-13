import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const routingFile = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quizFile = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));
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
  await expect(page.getByRole("banner")).toContainText("路由选择入门");
  await expect(page.getByRole("button", { name: /导入教材|导入题库/ })).toHaveCount(0);

  const article = page.getByRole("article");
  await expect(article.getByRole("heading", { name: defaultTitle })).toBeVisible();
  await expect(article).toContainText(defaultBody);
  await expect(article).not.toContainText(prefixBody);

  const toggle = page.getByRole("button", { name: "目录", exact: true });
  const directory = page.getByRole("navigation", { name: "小节目录" });
  await expect(directory).toBeHidden();
  await toggle.press("Enter");
  const sections = directory.getByRole("button");
  await expect(sections).toHaveCount(2);
  await expect(sections.first()).toHaveAccessibleName(defaultTitle);
  await expect(sections.last()).toHaveAccessibleName(prefixTitle);
  const buttonBottom = await toggle.evaluate((element) => element.getBoundingClientRect().bottom);
  const menuTop = await directory.evaluate((element) => element.getBoundingClientRect().top);
  expect(menuTop).toBeGreaterThanOrEqual(buttonBottom);
  await directory.getByRole("button", { name: prefixTitle }).press("Enter");
  await expect(directory).toBeHidden();
  await expect(article.getByRole("heading", { name: prefixTitle })).toBeVisible();
  await expect(article).toContainText(prefixBody);
  await expect(article).not.toContainText(defaultBody);

  await toggle.click();
  await directory.getByRole("button", { name: defaultTitle }).click();
  await expect(article.getByRole("heading", { name: defaultTitle })).toBeVisible();
  await expect(article).toContainText(defaultBody);
  await expect(article).not.toContainText(prefixBody);
});

test("切换教材小节时正文与练习同步更新，只显示当前小节的问题", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([routingFile, quizFile]);
  await dialog.getByRole("button", { name: "开始学习" }).click();

  const article = page.getByRole("article");
  const practice = page.getByRole("region", { name: "配套练习" });
  const defaultPrompt = "什么时候会用到默认路由？";
  const prefixPrompt = "一个目的地址同时匹配 /16 和 /24 两条路由，应优先选择哪条？为什么？";
  await expect(article).toContainText(defaultBody);
  await expect(practice).toContainText(defaultPrompt);
  await expect(practice).not.toContainText(prefixPrompt);
  await page.getByRole("button", { name: "目录", exact: true }).click();
  await page.getByRole("button", { name: prefixTitle }).click();
  await expect(article).toContainText(prefixBody);
  await expect(practice).toContainText(prefixPrompt);
  await expect(practice).not.toContainText(defaultPrompt);
});
