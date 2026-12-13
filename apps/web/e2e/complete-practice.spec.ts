import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const example = (extension: string) =>
  fileURLToPath(new URL(`../../../examples/路由选择入门.${extension}`, import.meta.url));

async function openPractice(page: Page, format: "txt" | "pdf", questions?: object[]) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles(example(format));
  await dialog.getByLabel("配套题库", { exact: true }).setInputFiles(
    questions
      ? {
          name: "练习.json",
          mimeType: "application/json",
          buffer: Buffer.from(JSON.stringify({ questions })),
        }
      : example("json"),
  );
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const practice = page.getByRole("region", { name: "配套练习" });
  const content = practice.getByRole("region", { name: "练习内容" });
  return {
    practice,
    content,
    answer: content.getByRole("textbox", { name: "我的作答" }),
    submit: content.getByRole("button", { name: "提交并对照参考答案" }),
    resume: content.getByRole("button", { name: "继续未完成题" }),
    complete: content.getByText("本组练习已完成", { exact: true }),
  };
}

test("末题自评后可继续前一节的草稿，补做完成后重答、取消和改评都更新提示", async ({ page }) => {
  const { practice, content, answer, submit, resume, complete } = await openPractice(page, "txt");
  const draft = "没有更具体的路由匹配目的地址时";
  await answer.fill(draft);
  await practice.getByRole("button", { name: "下一节练习" }).click();
  await answer.fill("选择 /24，前缀更长");
  await submit.click();
  const correct = content.getByRole("button", { name: "我答对了", exact: true });
  await correct.press("Enter");
  await expect(resume).toBeFocused();
  await expect(content.getByRole("heading", { level: 3 })).toContainText("同时匹配 /16 和 /24");
  await expect(complete).toBeHidden();
  await resume.press("Enter");
  await expect(content.getByRole("heading", { name: "什么时候会用到默认路由？" })).toBeFocused();
  await expect(answer).toHaveValue(draft);

  await submit.click();
  await correct.click();
  await expect(complete).toBeVisible();
  await expect(resume).toBeHidden();
  await content.getByRole("button", { name: "再练一次" }).click();
  await expect(complete).toBeHidden();
  await answer.fill("准备修改");
  await practice.getByRole("button", { name: "下一节练习" }).click();
  await expect(complete).toBeHidden();
  await resume.click();
  await expect(answer).toHaveValue("准备修改");
  await content.getByRole("button", { name: "取消重答" }).click();
  await expect(complete).toBeVisible();
  await content.getByRole("button", { name: "改评为答错" }).click();
  await expect(complete).toBeHidden();
  await content.getByRole("button", { name: "改评为答对" }).click();
  await expect(complete).toBeVisible();
});

test("PDF 末题按教材顺序判断，跳到上一页未自评和答错的原题号", async ({ page }) => {
  const { practice, content, answer, submit, resume, complete } = await openPractice(page, "pdf", [
    {
      section: "第 1 页",
      type: "single_choice",
      prompt: "默认路由的前缀长度是多少？",
      options: { A: "零位", B: "八位" },
      answer: "A",
    },
    {
      section: "第 2 页",
      type: "fill_blank",
      prompt: "同时匹配 /16 和 /24 时，优先选哪条？",
      answer: ["/24"],
    },
    {
      section: "第 1 页",
      type: "essay",
      prompt: "论述默认路由的作用。",
      referenceAnswer: "默认路由为没有更具体匹配的目的地址提供转发路径。",
    },
  ]);
  const objectiveSubmit = content.getByRole("button", { name: "提交答案" });
  await content.getByRole("radio", { name: "A 零位" }).check();
  await objectiveSubmit.click();
  await content.getByRole("button", { name: "下一题" }).click();
  await answer.fill("为没有更具体匹配的地址提供转发路径。");
  await submit.click();
  await practice.getByRole("button", { name: "下一页练习" }).click();
  await content.getByRole("textbox", { name: "第 1 空" }).fill("/24");
  await objectiveSubmit.click();
  await expect(complete).toBeHidden();
  await resume.click();
  await expect(page.getByRole("figure", { name: "PDF 原版第 1 页" })).toBeVisible();
  await expect(
    practice.getByRole("navigation", { name: "本页题目" }).getByRole("status"),
  ).toHaveText("本页 2 / 2");
  await expect(content.getByRole("heading", { name: "论述默认路由的作用。" })).toBeFocused();
  await content.getByRole("button", { name: "我答错了" }).click();
  await practice.getByRole("button", { name: "下一页练习" }).click();
  await resume.click();
  await content.getByRole("button", { name: "改评为答对" }).click();
  await expect(complete).toBeVisible();
  await practice.getByRole("button", { name: "下一页练习" }).click();
  await expect(complete).toBeVisible();
  await expect(resume).toBeHidden();
  await content.getByRole("button", { name: "再练一次" }).click();
  await expect(complete).toBeHidden();
  await objectiveSubmit.click();
  await expect(complete).toBeVisible();
});
