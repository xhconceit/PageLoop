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
