import { copyFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const book = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quiz = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));

test("键盘复用已有教材和题库，新资料从头开始，原资料保留小节和作答草稿", async ({ page }) => {
  await page.goto("/");
  const add = page.getByRole("button", { name: "导入学习资料" });
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const name = dialog.getByRole("textbox", { name: "资料名称" });
  const start = dialog.getByRole("button", { name: "开始学习" });
  const home = page.getByRole("link", { name: "首页" });
  await add.click();
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([book, quiz]);
  await name.fill("课前预习");
  await start.click();
  const practice = page.getByRole("region", { name: "配套练习" });
  const answer = practice.getByRole("textbox", { name: "我的作答" });
  const next = practice.getByRole("button", { name: "下一节练习" });
  await next.click();
  await answer.fill("优先匹配更长的前缀");
  await home.click();

  await add.press("Enter");
  const savedQuiz = dialog.getByRole("combobox", { name: "选择已有题库" });
  await savedQuiz.press("ArrowDown");
  await expect(page.getByRole("option", { name: /课前预习.*路由选择入门\.json/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(savedQuiz).toBeFocused();
  await expect(start).toBeDisabled();
  await dialog.getByRole("combobox", { name: "选择已有教材" }).press("ArrowDown");
  await expect(page.getByRole("option", { name: /课前预习.*路由选择入门\.txt/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("combobox", { name: "选择已有教材" })).toBeFocused();
  await expect(name).toHaveValue("路由选择入门");
  await name.fill("期末复习");
  await expect(start).toBeEnabled();
  await start.press("Enter");
  await expect(practice).toContainText("什么时候会用到默认路由？");
  await next.click();
  await expect(answer).toHaveValue("");
  await home.click();

  const library = page.getByRole("region", { name: "全部资料" });
  await expect(library.getByRole("option", { name: /期末复习/ })).toBeVisible();
  await library.getByRole("option", { name: /课前预习/ }).dblclick();
  await expect(page.getByRole("article")).toContainText("1.2 最长前缀匹配");
  await expect(answer).toHaveValue("优先匹配更长的前缀");
});

test("窄屏下载五题型模板，节选中未匹配的题可独立练习，换回完整教材后重新关联", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  const add = page.getByRole("button", { name: "导入学习资料" });
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const start = dialog.getByRole("button", { name: "开始学习" });
  const home = page.getByRole("link", { name: "首页" });
  const textbook = dialog.getByLabel("教材文件", { exact: true });
  await add.click();
  await textbook.setInputFiles(book);
  await start.click();
  await home.click();
  await add.click();
  await expect(dialog.getByRole("combobox", { name: "选择已有题库" })).toHaveCount(0);
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("link", { name: "下载题库模板" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("PageLoop-题库模板.json");
  const template = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(template);
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles(template);
  await textbook.setInputFiles({
    name: "节选.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("1.1 默认路由\n只有一节。"),
  });
  const groups = dialog.getByText("1 题已关联教材，4 题按题库章节独立练习。");
  await expect(groups).toBeInViewport({ ratio: 1 });
  await expect(start).toBeEnabled();
  await dialog.getByRole("combobox", { name: "选择已有教材" }).click();
  const option = page.getByRole("option", { name: /路由选择入门\.txt/ });
  await expect(option).toBeInViewport({ ratio: 1 });
  await option.click();
  await expect(dialog.getByRole("alert")).toBeHidden();
  await expect(groups).toBeHidden();
  const summary = dialog.getByText("已校验 5 道题目（单选 / 多选 / 填空 / 简答 / 论述）");
  await expect(summary).toBeInViewport({ ratio: 1 });
  await start.click();
  await home.click();
  await expect(page.getByRole("button", { name: /PageLoop-题库模板\.json/ })).toContainText(
    "单选 / 多选 / 填空 / 简答 / 论述",
  );
});

test("复用 PDF 教材时，即使本地原件已移走仍可显示原版页面", async ({ page }, testInfo) => {
  const local = testInfo.outputPath("已有教材.pdf");
  await copyFile(
    fileURLToPath(new URL("../../../examples/路由选择入门.pdf", import.meta.url)),
    local,
  );
  await page.goto("/");
  const add = page.getByRole("button", { name: "导入学习资料" });
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const start = dialog.getByRole("button", { name: "开始学习" });
  const original = page.getByRole("figure", { name: "PDF 原版第 1 页" });
  await add.click();
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(local);
  await expect(dialog.getByText("已识别 2 页 · 已生成页码目录")).toBeVisible();
  await start.click();
  await expect(original).toBeVisible();
  await page.getByRole("link", { name: "首页" }).click();
  await rename(local, testInfo.outputPath("重命名后.pdf"));
  await add.click();
  await dialog.getByRole("combobox", { name: "选择已有教材" }).click();
  await page.getByRole("option", { name: /已有教材.pdf/ }).click();
  await start.click();
  await expect(original).toBeVisible();
});
