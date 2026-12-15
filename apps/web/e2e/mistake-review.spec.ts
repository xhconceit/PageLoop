import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const example = (file: string) =>
  fileURLToPath(new URL(`../../../examples/路由选择入门${file}`, import.meta.url));

async function start(page: Page, book: string, quiz: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([example(book), example(quiz)]);
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const practice = page.getByRole("region", { name: "配套练习" });
  return {
    practice,
    mistakes: practice.getByRole("button", { name: /错题回看/ }),
    review: practice.getByRole("region", { name: "错题回看" }),
    content: practice.getByRole("region", { name: "练习内容" }),
    reader: page.getByRole("region", { name: "教材正文" }),
    home: page.getByRole("link", { name: "首页" }),
  };
}

test("回看多次答错的选择题，跨节定位唯一摘录并返回原题订正，保留其他题草稿", async ({ page }) => {
  const { practice, mistakes, review, content, reader, home } = await start(
    page,
    ".txt",
    "-混合题库.json",
  );
  const submit = content.getByRole("button", { name: "提交答案" });
  await content.getByRole("radio", { name: /A 有更具体/ }).check();
  await submit.click();
  await content.getByRole("button", { name: "回看原文" }).click();
  await expect(reader).toBeFocused();
  await expect(page.getByRole("button", { name: /回第 1 题/ })).toBeVisible();
  await content.getByRole("button", { name: "重新作答" }).click();
  await expect(page.getByRole("button", { name: /回第 1 题/ })).toBeHidden();
  await content.getByRole("radio", { name: /C 路由表/ }).check();
  await submit.click();
  await practice.getByRole("button", { name: "下一节练习" }).click();
  const draft = content.getByRole("checkbox", { name: /前缀最长/ });
  await draft.check();
  await home.click();
  const recent = page.getByRole("region", { name: "最近学习" });
  await expect(recent).toContainText("有作答草稿");
  await recent.getByRole("link", { name: "待订正 1 题" }).press("Enter");
  await expect(review.getByRole("listitem")).toHaveCount(1);
  await review.getByRole("button", { name: /第 1 题/ }).press("Enter");
  await expect(review.getByRole("heading")).toBeFocused();
  await expect(review).toContainText("C 路由表中有两条以上路由时");
  await expect(review).toContainText("B 没有更具体的匹配时");
  await expect(review).toContainText("路由器先查找与目的地址匹配的具体路由");
  await review.getByText(/历史作答/).press("Enter");
  await expect(review.getByRole("listitem")).toContainText("A 有更具体的匹配时");
  await expect(reader).toContainText("1.2 最长前缀匹配");
  await review.getByRole("button", { name: "回看原文" }).press("Enter");
  await expect(reader).toBeFocused();
  await expect(reader).toContainText("1.1 默认路由");
  await expect
    .poll(() => page.evaluate(() => Array.from(CSS.highlights.get("note-source") ?? [], String)))
    .toEqual(["当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。"]);
  await page.getByRole("button", { name: "下一节", exact: true }).click();
  await page.getByRole("button", { name: /回第 1 题/ }).press("Enter");
  await expect(reader).toContainText("1.1 默认路由");
  await expect(content.getByRole("radio", { name: /C 路由表/ })).toBeChecked();
  await content.getByRole("radio", { name: /B 没有更具体/ }).check();
  await submit.click();
  await mistakes.click();
  await expect(review).toContainText("暂无错题");
  await practice.getByRole("button", { name: "返回练习" }).click();
  await practice.getByRole("button", { name: "下一节练习" }).click();
  await expect(draft).toBeChecked();
});

test("全宽回看错题后重答仍只显示练习，主动回看原文时恢复双栏", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 650 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { mistakes, review, content, reader } = await start(page, ".txt", "-混合题库.json");
  const choice = content.getByRole("radio", { name: /A 有更具体/ });
  await choice.press("Space");
  await content.getByRole("button", { name: "提交答案" }).press("Enter");
  await mistakes.press("Enter");
  await expect(review.getByRole("heading", { name: /错题列表/ })).toBeFocused();
  await expect(review.getByRole("heading", { name: /错题列表/ })).toHaveCSS(
    "outline-style",
    "solid",
  );
  await review.getByRole("button", { name: /第 1 题/ }).press("Enter");
  await expect(review.getByRole("heading")).toBeFocused();
  await page.getByRole("button", { name: "向左收起" }).press("Enter");
  await expect(reader).toBeHidden();

  await review.getByRole("button", { name: "重新作答" }).press("Enter");
  await expect(content.getByRole("heading")).toBeFocused();
  await expect(choice).toBeChecked();
  await expect(reader).toBeHidden();
  await expect(page.getByRole("button", { name: "向右恢复双栏" })).toBeVisible();

  await content.getByRole("button", { name: "回看原文" }).press("Enter");
  await expect(reader).toBeFocused();
  await expect(reader).toContainText("1.1 默认路由");
  await expect(content.getByRole("button", { name: "取消重答" })).toBeVisible();
});

test("窄屏回看简答错题，没有摘录时定位小节，返回重答可取消并保留原自评", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 650 });
  const { practice, review, content, reader, home } = await start(page, ".txt", ".json");
  await page.getByRole("button", { name: "下一节", exact: true }).click();
  await page.getByRole("button", { name: "练习", exact: true }).click();
  const answer = content.getByRole("textbox", { name: "我的作答" });
  await answer.fill("选 /16，因为它覆盖的地址更多。");
  await content.getByRole("button", { name: "提交并对照参考答案" }).click();
  await content.getByRole("button", { name: "我答错了" }).click();
  await page.keyboard.press("Escape");
  await home.click();
  await page.getByRole("link", { name: "待订正 1 题" }).click();
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await expect(drawer).toBeVisible();
  await review.getByRole("button", { name: /第 2 题/ }).click();
  await expect(review).toContainText("选 /16，因为它覆盖的地址更多。");
  await expect(review).toContainText("选择 /24，因为它的匹配前缀更长。");
  await review.getByRole("button", { name: "回看原文" }).click();
  await expect(drawer).toBeHidden();
  await expect(reader).toBeFocused();
  await expect(reader).toContainText("路由器优先选择前缀最长的那一条");
  await expect(page.getByText("本题未提供原文摘录。已定位到本节开头。")).toBeVisible();
  await page.getByRole("button", { name: /回第 2 题/ }).click();
  await expect(answer).toHaveValue("选 /16，因为它覆盖的地址更多。");
  await expect(content.getByRole("heading")).toBeFocused();
  await answer.fill("改写中");
  await practice.getByRole("button", { name: /错题回看/ }).click();
  await review.getByRole("button", { name: /第 2 题/ }).click();
  await review.getByRole("button", { name: "继续作答" }).click();
  await expect(answer).toHaveValue("改写中");
  await content.getByRole("button", { name: "取消重答" }).click();
  await expect(content.getByLabel("自评对照")).toContainText("选 /16，因为它覆盖的地址更多。");
  await expect(content.getByRole("status")).toHaveText("答错");
});

test("PDF 错题从另一页回看时，在文字层就绪后标出摘录并能返回同页的原题号", async ({ page }) => {
  const { practice, mistakes, review, content, reader } = await start(
    page,
    ".pdf",
    "-混合题库.json",
  );
  await practice.getByRole("button", { name: "下一页练习" }).click();
  await practice.getByRole("button", { name: "下一题", exact: true }).click();
  await content.getByRole("textbox", { name: /第 1 空/ }).fill("最长匹配");
  await content.getByRole("textbox", { name: /第 2 空/ }).fill("/16");
  await content.getByRole("button", { name: "提交答案" }).click();
  await practice.getByRole("button", { name: "上一页练习" }).click();
  await mistakes.click();
  await review.getByRole("button", { name: /第 3 题/ }).click();
  await expect(review).toContainText("第 2 空 /16");
  await review.getByRole("button", { name: "回看原文" }).click();
  await expect(reader.getByRole("figure", { name: "PDF 原版第 2 页" })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(CSS.highlights.get("note-source") ?? [], String)
          .join("")
          .replace(/\s/g, ""),
      ),
    )
    .toContain("路由器优先选择前缀最长的那一条");
  await page.getByRole("button", { name: /回第 3 题/ }).click();
  await expect(content.getByRole("textbox", { name: /第 1 空/ })).not.toBeEditable();
  await expect(content.getByRole("textbox", { name: /第 2 空/ })).toHaveValue("/16");
});
