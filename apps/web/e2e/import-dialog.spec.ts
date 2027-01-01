import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const bookFile = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quizFile = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));

test("打开导入表单、阅读纯文本教材和返回资料列表均无需再请求脚本", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "script") {
      scripts.push(new URL(request.url()).pathname);
    }
  });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "导入学习资料" });
  await expect(trigger).toBeVisible();
  expect(scripts).not.toContainEqual(
    expect.stringMatching(/\/(component-examples|illustrations|pdf|docx|epub|ocr)-/),
  );
  const initialScripts = [...scripts];
  await page.keyboard.press("Control+o");
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await expect(dialog.getByRole("button", { name: /点击选择或拖放教材/ })).toBeFocused();
  expect(scripts).toEqual(initialScripts);
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(bookFile);
  const start = dialog.getByRole("button", { name: "开始学习" });
  await expect(start).toBeEnabled();
  await start.press("Enter");
  await expect(page.getByRole("article")).toContainText("默认路由");
  expect(scripts).toEqual(initialScripts);
  await page.getByRole("link", { name: "返回资料库首页" }).press("Enter");
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("路由选择入门");
  expect(scripts).toEqual(initialScripts);
});

test("用 Esc 取消正在读取的 PDF，解析器加载完成后不抢焦点", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const pattern = "**/assets/pdf-*.js";
  await page.route(pattern, async (route) => {
    await dialog.waitFor({ state: "detached" });
    await route.continue();
  });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "导入学习资料" });
  await trigger.press("Enter");
  const requested = page.waitForRequest(pattern);
  const loaded = page.waitForResponse(pattern);
  await dialog
    .getByLabel("教材文件", { exact: true })
    .setInputFiles(fileURLToPath(new URL("../../../examples/路由选择入门.pdf", import.meta.url)));
  await requested;
  await expect(dialog.getByRole("status")).toContainText("正在读取教材");
  await page.keyboard.press("Escape");
  await loaded;
  await expect(trigger).toBeFocused();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("banner")).toContainText("循页 · 资料库");
});

test("导入失败后取消，快捷键重开时清空错误和草稿并聚焦文件选择按钮", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "导入学习资料" });
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const name = dialog.getByRole("textbox", { name: "资料名称" });
  await name.fill("取消的导入");
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "空教材.txt",
    mimeType: "text/plain",
    buffer: Buffer.alloc(0),
  });
  await expect(dialog.getByRole("alert")).toContainText("教材文件为空");
  await dialog.getByRole("button", { name: "取消" }).press("Enter");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Meta+o");
  await expect(name).toHaveValue("");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "开始学习" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: /点击选择或拖放教材/ })).toBeFocused();
});

test("用键盘导入教材和题库，自定义资料名称并保留教材原标题", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const name = dialog.getByRole("textbox", { name: "资料名称" });
  const start = dialog.getByRole("button", { name: "开始学习" });

  const chooseBook = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "选择教材文件" }).press("Enter");
  await (await chooseBook).setFiles(bookFile);
  await expect(name).toHaveValue("路由选择入门");

  const chooseQuiz = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "选择配套题库" }).press("Enter");
  await (await chooseQuiz).setFiles(quizFile);
  await name.fill("网络层复习");
  await expect(start).toBeEnabled();
  await expect(dialog.getByText("已校验 2 道题目（简答）", { exact: true })).toBeVisible();
  await expect(dialog.getByText("已识别 2 个小节 · 已生成小节目录")).toBeVisible();
  await start.press("Enter");

  await expect(page.getByRole("banner")).toContainText("网络层复习");
  await expect(page.getByRole("region", { name: "已导入的题库" })).toHaveCount(0);
  await page.getByRole("link", { name: /首页|资料库/ }).press("Enter");
  const recent = page.getByRole("region", { name: "最近学习" });
  await expect(recent).toContainText("网络层复习");
  await expect(recent.getByText("路由选择入门", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /路由选择入门\.json/ })).toBeVisible();
});

test("窄屏拖入一套资料后，取消校验失败的新导入仍能继续原小节和题库", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "导入学习资料" });
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const start = dialog.getByRole("button", { name: "开始学习" });
  await trigger.click();
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await dialog.getByText(/拖放/).drop({ files: [quizFile, bookFile] });
  const name = dialog.getByRole("textbox", { name: "资料名称" });
  await expect(name).toHaveValue("路由选择入门");
  await name.clear();
  await expect(start).toBeEnabled();
  await start.click();

  await page.getByRole("button", { name: "目录", exact: true }).click();
  await page.getByRole("button", { name: "1.2 最长前缀匹配" }).click();
  await page.getByRole("link", { name: /首页|资料库/ }).click();
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("路由选择入门");
  await trigger.click();
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "另一份教材.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("另一份教材\n\n1.1 默认路由\n\n这里只有第一节。"),
  });
  await expect(start).toBeEnabled();
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name: "缺少答案.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        questions: [
          { section: "1.1 默认路由", prompt: "第一题", referenceAnswer: "答" },
          { section: "1.2 最长前缀匹配", prompt: "第二题" },
        ],
      }),
    ),
  });
  const error = dialog.getByRole("alert");
  await expect(error).toContainText(/第\s*2\s*题/);
  await expect(error).toContainText("referenceAnswer");
  await expect(start).toBeDisabled();
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(trigger).toBeFocused();
  await expect(page.getByRole("button", { name: /路由选择入门\.json/ })).toBeVisible();

  await page.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(page.getByRole("banner")).toContainText("路由选择入门");
  await expect(page.getByRole("article")).toContainText("1.2 最长前缀匹配");
});

test("空教材无法开始学习，重新选择有效教材后清除错误并打开第一节", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const file = dialog.getByLabel("教材文件", { exact: true });
  const start = dialog.getByRole("button", { name: "开始学习" });
  await file.setInputFiles({ name: "空教材.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) });
  const error = dialog.getByRole("alert");
  await expect(error).toContainText("教材文件为空");
  await expect(start).toBeDisabled();

  await file.setInputFiles({
    name: "交换基础.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "交换基础\n\n1.1 地址学习\n\n交换机学习源地址。\n\n1.2 帧转发\n\n交换机查询目的地址。",
    ),
  });
  await expect(start).toBeEnabled();
  await expect(error).toBeHidden();
  await start.click();
  await expect(page.getByRole("banner")).toContainText("交换基础");
  const article = page.getByRole("article");
  await expect(article.getByRole("heading", { name: "1.1 地址学习" })).toBeVisible();
  await expect(article).toContainText("交换机学习源地址。");
  await page.getByRole("button", { name: "目录", exact: true }).click();
  const directory = page.getByRole("navigation", { name: "小节目录" });
  const sections = directory.getByRole("button");
  await expect(sections).toHaveCount(2);
  await expect(sections.first()).toHaveAccessibleName("1.1 地址学习");
  await expect(sections.last()).toHaveAccessibleName("1.2 帧转发");
});

test("批量选择出错后，入口关联原因，重新选择通过后清除提示", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const file = dialog.getByLabel("同时选择教材和题库");
  const button = dialog.getByRole("button", { name: /点击选择或拖放/ });
  await file.setInputFiles([bookFile, bookFile]);
  await expect(button).toHaveAccessibleDescription(/一次只能放入一份教材/);
  await file.setInputFiles([bookFile, quizFile]);
  await expect(dialog.getByRole("button", { name: "开始学习" })).toBeEnabled();
  await expect(button).toHaveAccessibleDescription("");
});

test("导入表单在 441px 切换为横排，移除题库按钮保留可访问名称", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles(quizFile);
  const remove = dialog.getByRole("button", { name: "移除配套题库" });
  const label = dialog.getByText("资料名称", { exact: true });
  const input = dialog.getByRole("textbox", { name: "资料名称" });
  await expect(remove.getByText("移除")).toBeVisible();
  const labelBottom = () => label.evaluate((el) => el.getBoundingClientRect().bottom);
  const inputTop = () => input.evaluate((el) => el.getBoundingClientRect().top);
  expect(await labelBottom()).toBeLessThanOrEqual(await inputTop());

  await page.setViewportSize({ width: 441, height: 812 });
  await expect(remove).toBeVisible();
  await expect(remove.getByText("移除")).toBeHidden();
  expect(await labelBottom()).toBeGreaterThan(await inputTop());
});
