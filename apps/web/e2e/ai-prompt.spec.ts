import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const book = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quiz = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));

test("打开和重开出题提示词无需请求脚本，关闭后焦点回到入口", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).press("Enter");
  const trigger = page.getByRole("button", { name: "AI 出题提示词" });
  await expect(trigger).toBeVisible();
  const scripts: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "script") {
      scripts.push(request.url());
    }
  });
  await trigger.press("Enter");
  const preview = page.getByRole("dialog", { name: "AI 出题提示词" });
  const field = preview.getByRole("textbox", { name: "提示词内容" });
  await expect(field).toHaveValue(/"questions"/);
  await expect(preview.getByRole("button", { name: "复制提示词" })).toBeEnabled();
  await preview.getByRole("button", { name: "关闭" }).press("Enter");
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(field).toHaveValue(/"questions"/);
  expect(scripts).toEqual([]);
});

test("导入时可用键盘预览、复制出题提示词，返回后保留选中的教材", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const copies: string[] = [];
  await page.exposeFunction("copyPrompt", (text: string) => copies.push(text));
  await page.addInitScript(() => {
    if ("copyPrompt" in window) {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: window.copyPrompt } });
    }
  });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const picker = page.getByRole("dialog", { name: "导入学习资料" });
  await picker.getByLabel("教材文件", { exact: true }).setInputFiles(book);
  await expect(picker.getByRole("button", { name: "开始学习" })).toBeEnabled();
  const trigger = picker.getByRole("button", { name: "AI 出题提示词" });
  await trigger.press("Enter");
  const preview = page.getByRole("dialog", { name: "AI 出题提示词" });
  const field = preview.getByRole("textbox", { name: "提示词内容" });
  await expect(field).toHaveValue(/"questions"/);
  const content = await field.inputValue();
  expect(content).toContain("第 2 页");
  expect(copies).toHaveLength(0);
  const copy = preview.getByRole("button", { name: "复制提示词" });
  await expect(copy).toBeInViewport({ ratio: 1 });
  await copy.press("Enter");
  await expect(preview.getByRole("status")).toContainText("已复制");
  expect(copies).toEqual([content]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await picker.getByRole("button", { name: "开始学习" }).click();
  await page.getByRole("button", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: "AI 出题提示词" }).click();
  await expect(preview.getByRole("textbox")).toHaveValue(content);
});

test("答题提示词跟随草稿和提交状态，复制受限仍可选中文字，关闭后保留作答", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const picker = page.getByRole("dialog", { name: "导入学习资料" });
  await picker.getByLabel("同时选择教材和题库").setInputFiles([book, quiz]);
  await picker.getByRole("button", { name: "开始学习" }).click();
  const input = page.getByRole("textbox", { name: "我的作答" });
  await input.fill("没有匹配项");
  const trigger = page.getByRole("button", { name: "AI 答题提示词" });
  await trigger.click();
  const preview = page.getByRole("dialog", { name: "AI 答题提示词" });
  const content = preview.getByRole("textbox", { name: "提示词内容" });
  await expect(content).toHaveValue(/什么时候会用到默认路由？/);
  await expect(content).toHaveValue(/没有匹配项/);
  await expect(content).not.toHaveValue(/目的地址没有匹配到更具体的路由时/);
  await preview.getByRole("button", { name: "复制提示词" }).click();
  await expect(preview.getByRole("status")).toContainText("手动复制");
  await expect(content).toBeFocused();
  expect(
    await content.evaluate((el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart),
  ).toBe((await content.inputValue()).length);
  await preview.getByRole("button", { name: "关闭" }).click();
  await expect(trigger).toBeFocused();
  await expect(input).toHaveValue("没有匹配项");
  await page.getByRole("button", { name: "提交并对照参考答案" }).click();
  await trigger.click();
  await expect(content).toHaveValue(/目的地址没有匹配到更具体的路由时/);
  await expect(content).toHaveValue(/没有匹配项/);
  await expect(preview.getByRole("status")).toBeEmpty();
});
