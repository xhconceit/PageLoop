import { expect, type Page, test } from "@playwright/test";

const defaultRoute = {
  section: "1.1 路由表",
  prompt: "默认路由的前缀长度是多少？",
  referenceAnswer: "0",
};
const hostRoute = {
  section: "1.1 路由表",
  prompt: "IPv4 主机路由的前缀长度是多少？",
  referenceAnswer: "32",
};

async function importBook(page: Page, title: string, questions: (typeof defaultRoute)[]) {
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const files = [
    {
      name: `${title}.txt`,
      mimeType: "text/plain",
      buffer: Buffer.from(`${title}\n1.1 路由表\n默认路由的前缀长度为 0。`),
    },
  ];
  if (questions.length) {
    files.push({
      name: "前缀集训.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ questions })),
    });
  }
  await dialog.getByLabel("同时选择教材和题库").setInputFiles(files);
  await dialog.getByRole("button", { name: "开始学习" }).click();
}

async function submitAndAssess(page: Page, answer: string, result: "答对" | "答错") {
  const practice = page.getByRole("region", { name: "配套练习" });
  await practice.getByRole("textbox", { name: "我的作答" }).fill(answer);
  await practice.getByRole("button", { name: "提交并对照参考答案" }).click();
  await practice.getByRole("button", { name: `我${result}了` }).click();
}

test("按资料名和掌握比例切换顺序，区分全部作答、全部答对和重答草稿", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "网络第10册", [defaultRoute]);
  await submitAndAssess(page, "0", "答对");
  await home.click();
  await importBook(page, "网络第2册", [defaultRoute, hostRoute]);
  await submitAndAssess(page, "0", "答对");
  await submitAndAssess(page, "16", "答错");
  await home.click();

  const library = page.getByRole("region", { name: "全部资料" });
  const rows = library.getByRole("option");
  const title = library.getByRole("button", { name: /资料名称排序/ });
  const progress = library.getByRole("button", { name: /练习进度排序/ });
  const filter = library.getByRole("combobox", { name: "筛选练习进度" });
  await expect(rows).toContainText(["网络第2册", "网络第10册"]);
  await expect(rows.first()).toContainText("2 / 2 题");
  await expect(rows.first()).toContainText("已掌握 1");
  await title.press("Enter");
  await expect(title).toHaveAccessibleName(/当前升序/);
  await expect(rows).toContainText(["网络第2册", "网络第10册"]);
  await title.press("Enter");
  await expect(rows).toContainText(["网络第10册", "网络第2册"]);
  await progress.click();
  await expect(progress).toHaveAccessibleName(/当前降序/);
  await expect(rows).toContainText(["网络第10册", "网络第2册"]);
  await progress.click();
  await expect(rows).toContainText(["网络第2册", "网络第10册"]);
  await progress.click();
  await library.getByRole("button", { name: "最近学习优先" }).click();
  await expect(rows).toContainText(["网络第2册", "网络第10册"]);

  await filter.click();
  await page.getByRole("option", { name: "已完成" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("网络第10册");
  await rows.dblclick();
  await page.getByRole("button", { name: "再练一次" }).click();
  await home.click();
  await filter.click();
  await page.getByRole("option", { name: "已完成" }).click();
  await expect(library).toContainText("还没有已完成的资料");
});

test("窄屏下用快捷键联合搜索题库和教材，无题库归入未完成，清除空筛选后可键盘打开", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 840 });
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "网络第10册", [defaultRoute]);
  await home.click();
  await importBook(page, "交换基础", []);
  await home.click();
  const library = page.getByRole("region", { name: "全部资料" });
  const rows = library.getByRole("option");
  const filter = library.getByRole("combobox", { name: "筛选练习进度" });
  const search = library.getByRole("searchbox", { name: "搜索书名或题库" });
  await expect(filter).toBeInViewport({ ratio: 1 });
  await filter.press("Enter");
  await page.getByRole("option", { name: "未完成" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("未添加");
  await expect(filter).toBeFocused();
  await page.keyboard.press("Control+f");
  await expect(search).toBeFocused();
  await search.fill("第１０册  集训");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("网络第10册");
  await search.press("ArrowDown");
  await expect(rows).toBeFocused();
  await page.keyboard.press("Meta+f");
  await expect(search).toBeFocused();
  await page.keyboard.insertText("交换 集训");
  await expect(search).toHaveValue("交换 集训");
  await expect(rows).toHaveCount(0);
  await library.getByRole("button", { name: "清除筛选" }).press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(filter).toHaveText("全部进度");
  await expect(rows).toHaveCount(2);
  await search.fill("第10册");
  await search.press("Enter");
  await expect(page.getByRole("article")).toContainText("1.1 路由表");
});

test("资料单击预览、键盘选择与双击打开相互独立，配套文件跟随当前选择", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "路由基础", [defaultRoute]);
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await answer.fill("默认路由草稿");
  await home.click();
  await importBook(page, "交换入门", []);
  await home.click();
  const shelf = page.getByRole("region", { name: "全部资料" });
  const preview = page.getByRole("region", { name: "所选资料" });
  const recent = page.getByRole("region", { name: "最近学习" });
  const files = page.getByRole("region", { name: "当前教材配套文件" });
  const first = shelf.getByText("交换入门", { exact: true });
  const second = shelf.getByText("路由基础", { exact: true });
  await second.click();
  await expect(page).toHaveURL("/");
  await expect(preview).toContainText("有作答草稿");
  await expect(files).toContainText("路由基础.txt");
  await expect(shelf.getByRole("option", { selected: true })).toContainText("路由基础");
  await expect(shelf.getByRole("option")).toContainText(["交换入门", "路由基础"]);
  await page.keyboard.press("ArrowUp");
  await expect(recent).toContainText("交换入门");
  await expect(files).toContainText("添加配套题库");
  await page.keyboard.press("End");
  await expect(shelf.getByRole("option", { name: /路由基础/ })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(shelf.getByRole("option", { name: /交换入门/ })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(preview).toContainText("路由基础");
  await first.click();
  await second.dblclick();
  await expect(answer).toHaveValue("默认路由草稿");
  await home.click();
  await expect(shelf.getByRole("option").first()).toBeFocused();
  await expect(recent).toContainText("路由基础");
  await first.click();
  await preview.getByRole("link", { name: "查看笔记" }).click();
  await expect(page.getByRole("banner")).toContainText("交换入门");
  await expect(page.getByRole("region", { name: "笔记", exact: true })).toBeVisible();
});

test("窄屏从无题库资料双击另一行，能直接继续该书的草稿", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "网络原理", [defaultRoute]);
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await answer.fill("未提交的草稿");
  await home.click();
  await importBook(page, "交换入门", []);
  await home.click();
  await page.setViewportSize({ width: 768, height: 840 });
  const row = page.getByRole("option", { name: /网络原理/ });
  await row.dblclick();
  await expect(answer).toHaveValue("未提交的草稿");
});

test("从筛选结果给非最近学习的资料添加题库，原书的作答保持不变", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "单独教材", []);
  await home.click();
  await importBook(page, "配套教材", [defaultRoute]);
  await submitAndAssess(page, "0", "答对");
  await home.click();
  const search = page.getByRole("searchbox");
  await search.fill("单独教材");
  const files = page.getByRole("region", { name: "当前教材配套文件" });
  await expect(files).toContainText("单独教材.txt");
  await page.getByLabel("选择 JSON 题库").setInputFiles({
    name: "主机路由.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ questions: [hostRoute] })),
  });
  await expect(files).toContainText("主机路由.json");
  await search.press("Escape");
  await expect(files).toContainText("前缀集训.json");
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("已作答 1 / 1");
  await search.fill("单独教材");
  await page.getByRole("link", { name: "进入练习" }).click();
  await expect(page.getByRole("heading", { name: hostRoute.prompt })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "我的作答" })).toHaveValue("");
});

test("导入快捷键、窗口标题与帮助弹窗跟随资料库状态", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+o");
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await expect(dialog).toBeVisible();
  await expect(page.getByText("PageLoop · 导入学习资料", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeFocused();
  await expect(page.getByRole("banner")).toContainText("PageLoop · 资料库");
  const help = page.getByRole("button", { name: "使用帮助" });
  await help.click();
  const guide = page.getByRole("dialog", { name: "使用帮助" });
  await expect(guide).toContainText("双击");
  await page.keyboard.press("Meta+o");
  await expect(dialog).toBeHidden();
  await guide.getByRole("button", { name: "回到资料库" }).click();
  await expect(help).toBeFocused();
  await page.keyboard.press("Meta+o");
  await expect(dialog).toBeVisible();
});
