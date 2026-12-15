import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const book = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quiz = fileURLToPath(
  new URL("../../../examples/路由选择入门-混合题库.json", import.meta.url),
);

async function importPractice(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([book, quiz]);
  await expect(dialog.getByRole("button", { name: "开始学习" })).toBeEnabled();
  await dialog.getByRole("button", { name: "开始学习" }).click();

  const practice = page.getByRole("region", { name: "配套练习" });
  const content = practice.getByRole("region", { name: "练习内容" });
  return { practice, content, submit: content.getByRole("button", { name: "提交答案" }) };
}

async function openSecondSection(page: Page, width = 320, height = 568) {
  await page.setViewportSize({ width, height });
  const controls = await importPractice(page);
  await page.getByRole("button", { name: "下一节", exact: true }).click();
  await page.getByRole("button", { name: "练习", exact: true }).click();
  return controls;
}

test("窄屏分别标明本节题序、题库题号和全书掌握进度", async ({ page }) => {
  const { practice, content } = await openSecondSection(page);
  const pager = practice.getByRole("navigation", { name: "本节题目" });
  const jump = content.getByRole("combobox", { name: "跳转到题目" });
  await expect(pager.getByRole("status")).toHaveText("本节 1 / 4");
  await expect(jump).toHaveText("题库第 2 题");
  await expect(practice.getByText("全书已掌握 0 / 5 题")).toBeInViewport({ ratio: 1 });
  await expect(pager).toBeInViewport({ ratio: 1 });
  await pager.getByRole("button", { name: "下一题" }).press("Enter");
  await expect(pager.getByRole("status")).toHaveText("本节 2 / 4");
  await expect(jump).toHaveText("题库第 3 题");
  expect(await practice.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test("深色答对后保留选择和下一题的强调，辅助操作使用次要文字色且能用键盘访问", async ({ page }) => {
  const { practice, content, submit } = await importPractice(page);
  await page.getByRole("button", { name: "深色模式" }).click();
  const answer = content.getByRole("radio", { name: "B 没有更具体的匹配时" });
  await answer.press("Space");
  await submit.press("Enter");
  await expect(content).toContainText("回答正确！");
  await expect(content.locator(":focus-visible")).toHaveCSS("outline-style", "solid");
  const progress = practice.getByText(/已掌握 1 \/ 5 题/);
  const secondary = await progress.evaluate((el) => getComputedStyle(el).color);
  const next = content.getByRole("button", { name: "下一题", exact: true });
  const retry = content.getByRole("button", { name: "再练一次" });
  const read = content.getByRole("button", { name: "回到教材原文" });
  await expect(answer).toBeChecked();
  await expect(answer).not.toHaveCSS("color", secondary);
  await expect(next).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(practice.getByRole("button", { name: "错题回看（0）" })).toHaveCSS(
    "color",
    secondary,
  );
  await expect(retry).toHaveCSS("color", secondary);
  await expect(read).toHaveCSS("color", secondary);
  await expect(page.getByRole("button", { name: "定位到当前题目出处" })).toHaveCSS(
    "color",
    secondary,
  );
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(retry).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(read).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "教材正文" })).toBeFocused();
});

test("窄屏多选判错后同屏核对已选、漏选和参考答案，重答能区分多选项", async ({ page }) => {
  const { content, submit } = await openSecondSection(page);
  await content.getByText("/24 的匹配前缀最长").click();
  await submit.click();
  const feedback = content.getByRole("alert");
  await expect(feedback).toContainText("已选 A，漏选 C");
  await expect(feedback).toBeInViewport({ ratio: 1 });
  await expect(content.getByText("应按路由表顺序选择第一条匹配项")).not.toBeInViewport();
  await expect(content.getByText(/A\s+\/24 的匹配前缀最长\s+C\s+如果删去/)).toBeInViewport({
    ratio: 1,
  });
  const retry = content.getByRole("button", { name: "重新作答" });
  await expect(retry).toBeInViewport({ ratio: 1 });
  await retry.click();
  await expect(content.getByRole("checkbox", { name: "A /24 的匹配前缀最长" })).toBeFocused();
  await content.getByText("应优先选择覆盖地址最多的 /8").click();
  await submit.click();
  await expect(feedback).toContainText("已选 A、B，漏选 C，多选 B");
});

test("窄屏错题详情沿用同一道题的字号、行距和段距，首屏可以重答", async ({ page }) => {
  const { practice, content, submit } = await openSecondSection(page);
  const prompt = content.getByRole("heading", { level: 3 });
  const typography = (el: HTMLElement | SVGElement) => {
    const style = getComputedStyle(el);
    return [style.fontSize, style.lineHeight, style.marginTop, style.marginBottom, el.clientHeight];
  };
  const original = await prompt.evaluate(typography);
  await content.getByText("/24 的匹配前缀最长").click();
  await submit.click();
  await practice.getByRole("button", { name: /错题回看/ }).click();
  await practice.getByRole("button", { name: /第 2 题/ }).click();
  const review = practice.getByRole("region", { name: "错题回看" });
  expect(await review.getByRole("heading", { level: 3 }).evaluate(typography)).toEqual(original);
  await expect(review.getByRole("button", { name: "重新作答" })).toBeInViewport({ ratio: 1 });
  await expect(review.getByRole("button", { name: "回看原文" })).toBeInViewport({ ratio: 1 });
});

test("竖屏论述题能直接提交，横屏只留一行练习工具并保留足够的作答空间", async ({ page }) => {
  const { practice, content } = await openSecondSection(page);
  await content.getByRole("combobox", { name: "跳转到题目" }).click();
  await page.getByRole("option", { name: "第 5 题" }).click();
  const input = content.getByRole("textbox", { name: "我的作答" });
  await input.fill("1. 优先选择 /24。\n2. 如果没有，则检查 /16。");
  const submit = content.getByRole("button", { name: "提交并对照参考答案" });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 480 });
  await expect(input).toBeInViewport({ ratio: 1 });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(practice.getByRole("heading", { name: "配套练习" })).toBeHidden();
  await expect(practice.getByRole("button", { name: /错题回看/ })).toBeInViewport({ ratio: 1 });
  expect(await content.evaluate((el) => el.clientHeight)).toBeGreaterThanOrEqual(180);
  await expect(input).toBeInViewport({ ratio: 1 });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await submit.click();
  await expect(content.getByLabel("自评对照")).toContainText("优先选择 /24");
});

test("键盘单选、点击多选文字后分别判分，下一题跨节同步教材", async ({ page }) => {
  const { practice, content, submit } = await importPractice(page);
  const next = content.getByRole("button", { name: "下一题", exact: true });
  await expect(content).toContainText("单选题");
  await expect(submit).toBeDisabled();
  await content.getByRole("radio", { name: "A 有更具体的匹配时" }).press("Space");
  await page.keyboard.press("ArrowDown");
  await expect(content.getByRole("radio", { name: "B 没有更具体的匹配时" })).toBeChecked();
  await expect(content).not.toContainText("路由器先查找与目的地址匹配的具体路由。");
  await submit.press("Enter");
  await expect(content).toContainText("回答正确！");
  await expect(content).toContainText("路由器先查找与目的地址匹配的具体路由。");
  await next.press("Enter");

  await expect(page.getByRole("article")).toContainText("1.2 最长前缀匹配");
  await expect(content).toContainText("多选题");
  await expect(submit).toBeDisabled();
  await content.getByText("如果删去 /24，应在余下两条路由中选择 /16").click();
  await content.getByText("/24 的匹配前缀最长").click();
  await expect(content.getByRole("checkbox", { name: "A /24 的匹配前缀最长" })).toBeChecked();
  await expect(
    content.getByRole("checkbox", { name: "C 如果删去 /24，应在余下两条路由中选择 /16" }),
  ).toBeChecked();
  await submit.click();
  await expect(content).toContainText("回答正确！");
  await expect(practice).toContainText("已掌握 2 / 5 题");
  await next.click();
  await expect(content).toContainText("填空题");
});

test("窄屏填空重答时锁定正确项并聚焦错项，改对后可继续简答", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { practice, content, submit } = await importPractice(page);
  await page.getByRole("button", { name: "下一节", exact: true }).click();
  await page.getByRole("button", { name: "练习", exact: true }).click();
  await practice.getByRole("button", { name: "下一题", exact: true }).click();
  const first = content.getByRole("textbox", { name: /^第 1 空/ });
  const second = content.getByRole("textbox", { name: /^第 2 空/ });
  await first.fill("最长匹配");
  await expect(submit).toBeDisabled();
  await second.fill("/16");
  await submit.click();
  await expect(content.getByRole("alert")).toContainText("第 2 空回答有误");
  await expect(second).toHaveAttribute("aria-invalid", "true");
  await expect(content).toContainText("参考答案");
  await expect(practice).toContainText("已掌握 0 / 5 题");

  const retry = content.getByRole("button", { name: "重新作答" });
  await expect(retry).toBeInViewport({ ratio: 1 });
  await retry.click();
  await expect(first).toHaveValue("最长匹配");
  await expect(first).not.toBeEditable();
  await expect(second).toBeFocused();
  await content.getByRole("button", { name: "取消重答" }).click();
  await expect(content).toContainText("回答有误");
  await retry.click();
  await second.fill("/24");
  await submit.click();
  await expect(content).toContainText("回答正确！");
  await expect(practice).toContainText("已掌握 1 / 5 题");
  const next = content.getByRole("button", { name: "下一题", exact: true });
  await expect(next).toBeInViewport({ ratio: 1 });
  await next.click();
  await expect(content.getByRole("textbox", { name: "我的作答" })).toBeEditable();
  await expect(content).not.toContainText("它的匹配前缀更长，");
});
