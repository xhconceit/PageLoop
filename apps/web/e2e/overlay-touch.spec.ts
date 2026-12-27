import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page, test } from "@playwright/test";

test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

async function openBook(page: Page, format: "txt" | "pdf" = "txt") {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).tap();
  await page
    .getByLabel("教材文件", { exact: true })
    .setInputFiles(
      fileURLToPath(new URL(`../../../examples/路由选择入门.${format}`, import.meta.url)),
    );
  await page.getByRole("button", { name: "开始学习" }).tap();
  await expect(page.getByRole("region", { name: "教材正文" })).toBeVisible();
}

// 直接在屏幕上点按，保留浏览器将触点调整到邻近控件的行为。
async function tapGap(layer: Locator, action: Locator, side: "left" | "top") {
  const point = await action.evaluate((element, edge) => {
    const rect = element.getBoundingClientRect();
    return {
      x: Math.round(edge === "left" ? rect.left - 3 : rect.left + rect.width / 2),
      y: Math.round(edge === "top" ? rect.top - 3 : rect.top + rect.height / 2),
    };
  }, side);
  const insideGap = await layer.evaluate((element, { x, y }) => {
    const hit = document.elementFromPoint(x, y);
    return (
      element.contains(hit) && !hit?.closest('button, a, input, label, summary, [role="option"]')
    );
  }, point);
  expect(insideGap).toBe(true);
  await layer.page().touchscreen.tap(point.x, point.y);
  await expect(layer).toBeVisible();
}

test("点按题库示例旁的空白不展开，点示例正文不收起导入弹窗", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).tap();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const summary = dialog.getByText("查看题库格式示例");
  const example = dialog.getByText(/section 可填教材/);
  await tapGap(dialog, summary, "left");
  await expect(example).toBeHidden();
  await summary.tap();
  await example.tap();
  await expect(example).toBeVisible();
});

test("点按移除按钮旁的空白保留教材，点中按钮才移除", async ({ page }) => {
  await openBook(page);
  await page.getByRole("link", { name: "首页" }).tap();
  await page.getByRole("button", { name: "移除教材" }).tap();
  const dialog = page.getByRole("dialog", { name: "确认移除教材？" });
  const confirm = dialog.getByRole("button", { name: "确认移除" });
  await tapGap(dialog, confirm, "left");
  await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
  await confirm.tap();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "移除教材" })).toBeHidden();
});

test("点按下拉列表内边距或禁用项不选中，点中可用项才收起", async ({ page }) => {
  await page.goto("/components#select-title");
  const color = page.getByRole("combobox", { name: "颜色（必选）" });
  await color.tap();
  const menu = page.getByRole("listbox");
  const green = menu.getByRole("option", { name: "绿色" });
  await tapGap(menu, green, "left");
  await menu.getByRole("option", { name: "灰色（禁用）" }).tap({ force: true });
  await expect(menu).toBeVisible();
  await green.tap();
  await expect(menu).toBeHidden();
  await expect(color).toHaveText("绿色");
});

test("点按目录标题下沿不跳转，点中小节才切换", async ({ page }) => {
  await openBook(page);
  await page.getByRole("button", { name: "下一节", exact: true }).tap();
  const title = page.getByRole("article").getByRole("heading");
  await expect(title).toHaveText("1.2 最长前缀匹配");
  await page.getByRole("button", { name: "目录", exact: true }).tap();
  const menu = page.getByRole("navigation", { name: "小节目录" });
  const first = menu.getByRole("button", { name: "1.1 默认路由" });
  await tapGap(menu, first, "top");
  await expect(title).toHaveText("1.2 最长前缀匹配");
  await first.tap();
  await expect(menu).toBeHidden();
  await expect(title).toHaveText("1.1 默认路由");
});

test("点按夜间纸张上方留白不切换，标签和复选框都能切换", async ({ page }) => {
  await openBook(page, "pdf");
  await page.getByRole("button", { name: "PDF 显示方式" }).tap();
  const menu = page.getByRole("group", { name: "PDF 显示方式" });
  const night = menu.getByRole("checkbox", { name: "夜间纸张" });
  await tapGap(menu, menu.locator("label").filter({ hasText: "夜间纸张" }), "top");
  await expect(night).not.toBeChecked();
  await menu.getByText("夜间纸张").tap();
  await expect(night).toBeChecked();
  await night.tap();
  await expect(night).not.toBeChecked();
});

test("点按标注栏留白保留选区，点中高亮才标记正文", async ({ page }) => {
  await openBook(page);
  const article = page.getByRole("article");
  await article.getByText(/当目的地址/).selectText();
  const tools = page.getByRole("group", { name: "阅读标注" });
  const highlight = tools.getByRole("button", { name: "高亮" });
  await tapGap(tools, highlight, "left");
  await expect(article.locator("mark")).toHaveCount(0);
  await highlight.tap();
  await expect(tools).toBeHidden();
  await expect(article.locator("mark")).toContainText("当目的地址");
});
