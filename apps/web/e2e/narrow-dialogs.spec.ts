import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page, test } from "@playwright/test";

const example = (file: string) =>
  fileURLToPath(new URL(`../../../examples/路由选择入门${file}`, import.meta.url));
const book = example(".txt");
const quiz = example("-混合题库.json");

async function openImport(page: Page, height: number) {
  await page.setViewportSize({ width: 320, height });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  return page.getByRole("dialog", { name: "导入学习资料" });
}

async function filesAfterImport(page: Page, height: number) {
  const dialog = await openImport(page, height);
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([book, quiz]);
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await page.getByRole("link", { name: "首页" }).click();
  return page.getByRole("region", { name: "当前教材配套文件" });
}

async function expectUnclipped(label: Locator) {
  await expect(label).toBeVisible();
  expect(
    await label.evaluate(
      (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
    ),
  ).toBe(true);
}

test("小窗导入与展开格式示例时校验状态和开始操作始终可见", async ({ page }) => {
  const dialog = await openImport(page, 480);
  const start = dialog.getByRole("button", { name: "开始学习" });
  const ready = dialog.getByRole("status");
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([book, quiz]);
  await expect(start).toBeEnabled();
  await expect(ready).toHaveText("准备就绪");
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(ready).toBeInViewport({ ratio: 1 });
  await dialog.getByText("查看题库格式示例").click();
  await dialog.getByRole("textbox", { name: "资料名称" }).focus();
  await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(ready).toBeInViewport({ ratio: 1 });
  await start.press("Enter");
  await expect(page.getByRole("article")).toContainText("1.1 默认路由");
});

test("小窗校验错误自动露出，紧跟格式错误的题库，移除题库后可以继续", async ({ page }) => {
  const dialog = await openImport(page, 480);
  const start = dialog.getByRole("button", { name: "开始学习" });
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "节选.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("1.1 默认路由\n只有一节"),
  });
  await expect(start).toBeEnabled();
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name: "未填章节.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ questions: [{ section: " ", prompt: "问题", referenceAnswer: "答案" }] }),
    ),
  });
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("第 1 题");
  await expect(alert).toContainText("section");
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(start).toBeDisabled();
  await expect(start).toBeInViewport({ ratio: 1 });
  const name = dialog.getByRole("textbox", { name: "资料名称" });
  expect(await alert.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThan(
    await name.evaluate((el) => el.getBoundingClientRect().top),
  );
  await dialog.getByRole("button", { name: "移除配套题库" }).click();
  await expect(alert).toBeHidden();
  await expect(start).toBeEnabled();
});

test("矮屏导入自定义章节时可直接看到独立练习提示，PDF 预览不显示虚构的页码", async ({ page }) => {
  const dialog = await openImport(page, 480);
  const section = "上册 · 网络及信息安全知识点总结";
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(example(".pdf"));
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name: "网络及信息安全知识点总结-上册-章节练习.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ questions: [{ section, prompt: "题干", referenceAnswer: "答案" }] }),
    ),
  });
  const summary = "1 题按题库章节独立练习。";
  await expect(dialog.getByText(summary)).toBeInViewport({ ratio: 1 });
  const start = dialog.getByRole("button", { name: "开始学习" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.press("Enter");
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("button", { name: /上册-章节练习\.json/ }).press("Enter");
  const preview = page.getByRole("region", { name: "题库预览" });
  await expect(preview).toContainText(summary);
  const location = preview.getByRole("cell").filter({ hasText: section });
  await expect(location).toHaveText(`独立练习${section}`);
  await expectUnclipped(location);
});

test("窄屏复用菜单保留完整的题库名和版本号，移除和重新选择在下一行", async ({ page }) => {
  await filesAfterImport(page, 620);
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const name = "路由选择入门-混合题库-第3版-v2.0.json";
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name,
    mimeType: "application/json",
    buffer: readFileSync(quiz),
  });
  const selector = dialog.getByRole("combobox", { name: "选择已有题库" });
  await expectUnclipped(selector.getByText(name));
  const bottom = await selector.evaluate((el) => el.getBoundingClientRect().bottom);
  const remove = dialog.getByRole("button", { name: "移除配套题库" });
  const replace = dialog.getByRole("button", { name: "重新选择配套题库" });
  expect(await remove.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(bottom);
  expect(await replace.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(bottom);
  await selector.press("Enter");
  await page.getByRole("option", { name: /混合题库\.json/ }).press("Enter");
  await expectUnclipped(selector.getByText(/路由选择入门-混合题库\.json/));
});

test("窄屏配套文件可读完整名称和五种题型", async ({ page }) => {
  const files = await filesAfterImport(page, 840);
  await expect(files.getByRole("button", { name: /混合题库/ })).toContainText("5 题");
  await expectUnclipped(files.getByText("路由选择入门-混合题库.json"));
  await expectUnclipped(files.getByText("JSON 题库 · 单选 / 多选 / 填空 / 简答 / 论述"));
});

test("从中等窗口拉宽到桌面后，配套文件仍可完整展示两行长文件名", async ({ page }) => {
  const dialog = await openImport(page, 800);
  const name = "计算机网络-第四章-互联网协议和路由选择算法-课后练习-第8版.json";
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(book);
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles({
    name,
    mimeType: "application/json",
    buffer: readFileSync(quiz),
  });
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await page.getByRole("link", { name: "首页" }).click();
  const file = page.getByRole("region", { name: "当前教材配套文件" }).getByText(name);
  await page.setViewportSize({ width: 768, height: 800 });
  await expectUnclipped(file);
  await page.setViewportSize({ width: 1024, height: 800 });
  await expectUnclipped(file);
  await file.click();
  await expect(page.getByRole("region", { name: "题库预览" })).toContainText(name);
});

test("矮屏移除教材时可滚动核对长名称，操作始终可见且取消后回焦", async ({ page }) => {
  const importing = await openImport(page, 435);
  await importing.getByLabel("同时选择教材和题库").setInputFiles([book, quiz]);
  const name = "计算机网络与路由选择入门".repeat(16);
  await importing.getByRole("textbox", { name: "资料名称" }).fill(name);
  await importing.getByRole("button", { name: "开始学习" }).click();
  await page.getByRole("link", { name: "首页" }).click();
  const remove = page.getByRole("button", { name: "移除教材" });
  await expect(remove).toBeInViewport({ ratio: 1 });
  await remove.press("Enter");
  const dialog = page.getByRole("dialog", { name: "确认移除教材？" });
  const cancel = dialog.getByRole("button", { name: "取消" });
  await expect(cancel).toBeFocused();
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await expect(dialog).toContainText(name);
  const file = dialog.getByText(/混合题库\.json/);
  await expect(file).not.toBeInViewport();
  await cancel.press("Shift+Tab");
  await page.keyboard.press("End");
  await expect(file).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("button", { name: "确认移除" })).toBeInViewport({ ratio: 1 });
  await cancel.click();
  await expect(remove).toBeFocused();
});

test("窄屏预览滚至第五题后，表头及标题栏的关闭按钮仍可见", async ({ page }) => {
  const files = await filesAfterImport(page, 568);
  const preview = files.getByRole("button", { name: /混合题库\.json/ });
  await preview.click();
  const dialog = page.getByRole("dialog", { name: "题目与教材小节" });
  const close = dialog.getByRole("button", { name: "关闭", exact: true });
  await expect(close).toBeInViewport({ ratio: 1 });
  const last = dialog.getByRole("rowheader", { name: "5" });
  await close.press("Tab");
  await page.keyboard.press("End");
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(dialog.getByRole("columnheader", { name: "教材小节" })).toBeInViewport({ ratio: 1 });
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await close.press("Enter");
  await expect(preview).toBeFocused();
});
