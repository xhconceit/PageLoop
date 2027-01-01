import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const book = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quiz = fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url));

async function openExample(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([book, quiz]);
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const practice = page.getByRole("region", { name: "配套练习" });
  return {
    practice,
    answer: practice.getByRole("textbox", { name: "我的作答" }),
    submit: practice.getByRole("button", { name: "提交并对照参考答案" }),
    home: page.getByRole("banner").getByRole("link", { name: "首页" }),
    recent: page.getByRole("region", { name: "最近学习" }),
  };
}

test("最近学习依次找回跨节草稿、错题和待自评作答，回顾从第一题开始且保留结果", async ({ page }) => {
  const { practice, answer, submit, home, recent } = await openExample(page);
  const draft = "没有更具体的匹配时使用默认路由";
  const next = practice.getByRole("button", { name: "下一节练习" });
  await answer.fill(draft);
  await next.click();
  await answer.fill("选 /16");
  await submit.click();
  await practice.getByRole("button", { name: "我答错了" }).click();
  await home.click();

  const pending = recent.getByRole("link", { name: "待订正 1 题" });
  const resume = recent.getByRole("link", { name: "继续第 1 题" });
  await expect(pending).toBeVisible();
  await expect(recent).toContainText("有作答草稿");
  await pending.press("Enter");
  const mistakes = page.getByRole("region", { name: "错题回看" });
  await expect(mistakes.getByRole("listitem")).toContainText("第 2 题");
  await home.click();
  await resume.press("Enter");
  await expect(answer).toHaveValue(draft);
  await submit.click();
  await home.click();
  await expect(recent).not.toContainText("有作答草稿");
  await recent.getByRole("link", { name: "回到第 2 题" }).click();
  await expect(practice.getByLabel("自评对照")).toContainText("选 /16");
  await practice.getByRole("button", { name: "改评为答对" }).click();
  await home.click();
  await expect(pending).toBeHidden();
  await resume.click();
  await expect(practice.getByLabel("自评对照")).toContainText(draft);
  await practice.getByRole("button", { name: "我答对了", exact: true }).click();
  await next.click();
  await home.click();

  await recent.getByRole("link", { name: "回顾练习" }).click();
  await expect(practice.getByLabel("自评对照")).toContainText(draft);
  await expect(practice).toContainText("本组练习已完成");
  await expect(practice).toContainText("已掌握 2 / 2 题");
  const reviewNext = practice
    .getByRole("region", { name: "练习内容" })
    .getByRole("button", { name: "下一题" });
  await expect(reviewNext).toBeVisible();
  await reviewNext.press("Enter");
  await expect(practice.getByLabel("自评对照")).toContainText("选 /16");
  await expect(practice).toContainText("本组练习已完成");
});

test("从资料库跳题后再换节，后退和前进都保留最新练习位置", async ({ page }) => {
  const { practice, answer, home, recent } = await openExample(page);
  const next = practice.getByRole("button", { name: "下一节练习" });
  await answer.fill("第一题草稿");
  await next.click();
  await home.click();
  await recent.getByRole("link", { name: "继续第 1 题" }).press("Enter");
  await expect(answer).toHaveValue("第一题草稿");
  await next.click();
  await answer.fill("第二题草稿");
  await home.click();

  await page.goBack();
  await expect(answer).toHaveValue("第二题草稿");
  await page.goBack();
  await expect(recent).toBeVisible();
  await page.goForward();
  await expect(answer).toHaveValue("第二题草稿");
});

test("窄屏的练习入口直接打开抽屉，普通续读仍先显示原文", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 840 });
  const { answer, home, recent } = await openExample(page);
  await home.click();
  const start = recent.getByRole("link", { name: "进入练习" });
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(recent.getByRole("button", { name: "更换题库" })).toBeInViewport({ ratio: 1 });
  await start.press("Enter");
  await expect(drawer).toBeVisible();
  await answer.fill("从草稿继续");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("button", { name: "练习", exact: true })).toBeFocused();
  await home.click();
  await recent.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(page.getByRole("article")).toBeVisible();
  await expect(drawer).toBeHidden();
  await home.click();
  await recent.getByRole("link", { name: "继续第 1 题" }).click();
  await expect(drawer).toBeVisible();
  await expect(answer).toHaveValue("从草稿继续");
});
