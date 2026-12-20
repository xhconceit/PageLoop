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

async function importBook(
  page: Page,
  title: string,
  questions: (typeof defaultRoute)[],
  section = defaultRoute.section,
) {
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const files = [
    {
      name: `${title}.txt`,
      mimeType: "text/plain",
      buffer: Buffer.from(`${title}\n${section}\n默认路由的前缀长度为 0。`),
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

test("后退和前进按教材编号恢复对应的标题、练习和独立草稿", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await importBook(page, "教材甲", [defaultRoute]);
  await answer.fill("甲的草稿");
  await home.click();
  await importBook(page, "教材乙", [hostRoute]);
  await answer.fill("乙的草稿");
  await page.goBack();
  await expect(page.getByRole("option").first()).toContainText("教材乙");
  await page.goBack();
  await expect(page.getByRole("banner")).toContainText("教材甲");
  await expect(page).toHaveURL("/reader/1");
  await expect(page.getByText(defaultRoute.prompt)).toBeVisible();
  await expect(answer).toHaveValue("甲的草稿");
  await answer.fill("甲的新草稿");
  await page.goForward();
  await expect(page.getByRole("option").first()).toContainText("教材乙");
  await page.goForward();
  await expect(page).toHaveURL("/reader/2");
  await expect(page.getByRole("banner")).toContainText("教材乙");
  await expect(answer).toHaveValue("乙的草稿");
  await home.click();
  await page.getByRole("button", { name: "移除教材" }).click();
  await page.getByRole("button", { name: "确认移除" }).click();
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("教材甲");
  await page.goBack();
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(answer).toHaveValue("甲的新草稿");
});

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
  const progress = library.getByRole("button", { name: /掌握进度排序/ });
  const filter = library.getByRole("combobox", { name: "筛选掌握进度" });
  await expect(rows).toContainText(["网络第2册", "网络第10册"]);
  await expect(rows.first()).toContainText("已作答 2 题");
  await expect(rows.first()).toContainText("已掌握 1 / 2 题");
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
  await page.getByRole("option", { name: "全部掌握" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("网络第10册");
  await rows.dblclick();
  await page.getByRole("button", { name: "再练一次" }).click();
  await home.click();
  await expect(filter).toHaveText("全部掌握");
  await expect(library.getByRole("searchbox")).toBeFocused();
  await expect(library).toContainText("还没有全部掌握的资料");
});

test("窄屏下用快捷键联合搜索题库和教材，无题库归入仍需练习，清除空筛选后可键盘打开", async ({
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
  const filter = library.getByRole("combobox", { name: "筛选掌握进度" });
  const search = library.getByRole("searchbox", { name: "搜索书名或题库" });
  await expect(filter).toBeInViewport({ ratio: 1 });
  await filter.press("Enter");
  await page.getByRole("option", { name: "仍需练习" }).click();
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

test("题库校验报错后双击其他资料，列表保持原位并打开目标教材", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "路由基础", [defaultRoute]);
  await home.click();
  await importBook(page, "交换入门", []);
  await home.click();
  await importBook(page, "网络复习", [hostRoute]);
  await home.click();
  const target = page.getByRole("option", { name: /路由基础/ });
  const targetTop = () => target.evaluate((row) => row.getBoundingClientRect().top);
  const before = await targetTop();
  await page.getByLabel("选择 JSON 题库").setInputFiles({
    name: "小节缺失.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ questions: [{ ...hostRoute, section: "" }] })),
  });
  await expect(page.getByRole("alert")).toContainText("第 1 题：字段 section 应填写非空字符串");
  expect(await targetTop()).toBe(before);
  await target.dblclick();
  await expect(page.getByRole("banner")).toContainText("路由基础");
  await expect(page.getByRole("article")).toContainText("1.1 路由表");
  await expect(page.getByRole("heading", { name: defaultRoute.prompt })).toBeVisible();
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

test("导入快捷键更新窗口标题，移除确认期间不再打开导入弹窗", async ({ page }) => {
  await page.goto("/");
  const banner = page.getByRole("banner");
  const back = banner.getByRole("link", { name: "返回资料库首页" });
  await page.keyboard.press("Control+o");
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await expect(dialog).toBeVisible();
  await expect(page.getByText("PageLoop · 导入学习资料", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeFocused();
  await expect(banner).toContainText("PageLoop · 资料库");

  await importBook(page, "网络基础", []);
  await expect(banner).toContainText("网络基础");
  await back.click();
  await expect(banner).toContainText("PageLoop · 资料库");
  await expect(back).toBeHidden();

  const remove = page.getByRole("button", { name: "移除教材" });
  await remove.click();
  const confirmation = page.getByRole("dialog", { name: "确认移除教材？" });
  await expect(confirmation).toContainText("网络基础");
  await page.keyboard.press("Meta+o");
  await expect(dialog).toBeHidden();
  await confirmation.getByRole("button", { name: "取消" }).click();
  await expect(remove).toBeFocused();
  await page.keyboard.press("Meta+o");
  await expect(dialog).toBeVisible();
});

test("在确认移除按钮上按 Escape 取消，退场中的回车不会删除教材", async ({ page }) => {
  await page.goto("/");
  await importBook(page, "网络基础", []);
  await page.getByRole("link", { name: "首页" }).click();
  const remove = page.getByRole("button", { name: "移除教材" });
  await remove.press("Enter");
  await expect(page.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "确认移除" })).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("网络基础");
  await expect(remove).toBeFocused();
});

test("筛选中移除预览的同名教材，保留另一本的记录并可再次导入", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "计算机网络", [defaultRoute]);
  await home.click();
  await importBook(page, "计算机网络", [hostRoute]);
  await submitAndAssess(page, "32", "答对");
  await home.click();
  await page.getByRole("searchbox").fill("#1");
  const selected = page.getByRole("region", { name: "所选资料" });
  const remove = selected.getByRole("button", { name: "移除教材" });
  await remove.press("Enter");
  const dialog = page.getByRole("dialog", { name: "确认移除教材？" });
  await expect(dialog).toContainText("#1 · 计算机网络");
  await expect(dialog).toContainText("前缀集训.json");
  await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await remove.press("Enter");
  await dialog.getByRole("button", { name: "确认移除" }).press("Enter");
  const recent = page.getByRole("region", { name: "最近学习" });
  await expect(recent).toContainText("已掌握 1 / 1 题");
  await expect(recent.getByRole("link", { name: "继续阅读与做题" })).toBeFocused();
  await expect(page.getByRole("searchbox")).toHaveCount(0);

  await importBook(page, "计算机网络", []);
  await home.click();
  await expect(page.getByRole("searchbox")).toHaveValue("");
  const rows = page.getByRole("listbox").getByRole("option");
  await expect(rows).toContainText(["#3 · 计算机网络", "#2 · 计算机网络"]);
  await expect(rows.last()).toContainText("已作答 1 题");
});

test("移除搜索结果中的唯一一本后，可以清空搜索查看其余教材", async ({ page }) => {
  await page.goto("/");
  for (const name of ["网络基础", "路由选择", "交换技术"]) {
    await importBook(page, name, []);
    await page.getByRole("link", { name: "首页" }).click();
  }
  const search = page.getByRole("searchbox");
  await search.fill("交换");
  await page.getByRole("button", { name: "移除教材" }).click();
  await page.getByRole("button", { name: "确认移除" }).click();
  await expect(search).toBeFocused();
  await expect(page.getByText("没有找到匹配的教材或题库")).toBeVisible();
  await search.press("Escape");
  await expect(page.getByRole("listbox").getByRole("option")).toContainText([
    "路由选择",
    "网络基础",
  ]);
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("路由选择");
});

test("移除最后一本教材返回空资料库，再次导入从头开始", async ({ page }) => {
  await page.goto("/");
  await importBook(page, "网络基础", [defaultRoute]);
  await submitAndAssess(page, "0", "答对");
  await page.getByRole("link", { name: "首页" }).click();
  await page.getByRole("button", { name: "移除教材" }).click();
  const dialog = page.getByRole("dialog", { name: "确认移除教材？" });
  await expect(dialog).toContainText("原始文件");
  await dialog.getByRole("button", { name: "确认移除" }).click();
  await expect(page.getByRole("heading", { name: "从一本教材开始" })).toBeVisible();
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeFocused();
  await importBook(page, "网络基础", [defaultRoute]);
  await expect(page.getByRole("textbox", { name: "我的作答" })).toHaveValue("");
});

test("通过配套文件卡片添加题库后，焦点保留在可继续操作的更换按钮", async ({ page }) => {
  await page.goto("/");
  await importBook(page, "网络基础", []);
  await page.getByRole("link", { name: "首页" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /添加配套题库/ }).press("Enter");
  await (await chooser).setFiles({
    name: "新版练习.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ questions: [hostRoute] })),
  });
  await expect(page.getByRole("button", { name: /新版练习\.json/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "更换题库" })).toBeFocused();
});

test("单本教材用键盘再次阅读后，返回资料库时聚焦继续阅读入口", async ({ page }) => {
  await page.goto("/");
  await importBook(page, "网络基础", []);
  const home = page.getByRole("link", { name: "首页" });
  await home.click();
  const resume = page.getByRole("link", { name: "继续阅读", exact: true });
  await resume.press("Enter");
  await home.press("Enter");
  await expect(resume).toBeFocused();
});

test("更换未作答的题库后原资料不再匹配搜索，焦点回到搜索框", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "其他教材", []);
  await home.click();
  await importBook(page, "网络基础", [defaultRoute]);
  await home.click();
  const search = page.getByRole("searchbox");
  await search.fill("前缀集训");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "更换题库" }).press("Enter");
  await (await chooser).setFiles({
    name: "新版练习.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ questions: [hostRoute] })),
  });
  await expect(page.getByText("没有找到匹配的教材或题库")).toBeVisible();
  await expect(search).toBeFocused();
});

test("确认更换题库后原资料不再匹配搜索，焦点回到搜索框", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "其他教材", []);
  await home.click();
  await importBook(page, "网络基础", [defaultRoute]);
  await page.getByRole("textbox", { name: "我的作答" }).fill("有草稿");
  await home.click();
  const search = page.getByRole("searchbox");
  await search.fill("前缀集训");
  await page.getByLabel("选择 JSON 题库").setInputFiles({
    name: "新版练习.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ questions: [hostRoute] })),
  });
  await page.getByRole("button", { name: "确认更换" }).press("Enter");
  await expect(page.getByText("没有找到匹配的教材或题库")).toBeVisible();
  await expect(search).toBeFocused();
  await search.press("Escape");
  await expect(page.getByRole("button", { name: /新版练习\.json/ })).toBeVisible();
});

test("长列表选书后就地打开，返回保持搜索、排序、筛选和滚动位置", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 560 });
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  for (let i = 1; i <= 7; i++) {
    await importBook(page, `网络第${i}册`, [defaultRoute]);
    await home.click();
  }
  const catalog = page.getByRole("region", { name: "全部资料" });
  const search = catalog.getByRole("searchbox");
  await search.fill("网络");
  const sort = catalog.getByRole("button", { name: /资料名称排序/ });
  await sort.click();
  const filter = catalog.getByRole("combobox");
  await filter.click();
  await page.getByRole("option", { name: "仍需练习" }).click();
  const row = catalog.getByRole("option", { name: /网络第6册/ });
  await row.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await row.click();
  await expect(row).toBeInViewport({ ratio: 1 });
  const actions = page.getByRole("group", { name: "所选资料操作" });
  const open = actions.getByRole("link", { name: "打开", exact: true });
  await expect(open).toBeInViewport({ ratio: 1 });
  await expect(actions).toContainText("网络第6册");
  await expect(actions.getByRole("link", { name: "练习" })).toBeInViewport({ ratio: 1 });
  await expect(actions.getByRole("link", { name: "笔记" })).toBeInViewport({ ratio: 1 });
  const top = () => row.evaluate((element) => element.getBoundingClientRect().top);
  const before = await top();
  await open.click();
  await expect(page.getByRole("banner")).toContainText("网络第6册");
  await home.click();
  await expect(search).toHaveValue("网络");
  await expect(filter).toHaveText("仍需练习");
  await expect(sort).toHaveAccessibleName(/当前升序/);
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport({ ratio: 1 });
  await expect.poll(top).toBeCloseTo(before, 0);
});

test("从搜索结果进入教材后返回窄屏资料库，焦点和搜索结果可见", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "考试 · 路由入门", [defaultRoute]);
  await home.click();
  await importBook(page, "其他资料", []);
  await home.click();
  const search = page.getByRole("searchbox");
  await search.fill("考试");
  await search.press("Enter");
  await expect(page.getByRole("banner")).toContainText("考试 · 路由入门");
  await home.click();
  await expect(search).toHaveValue("考试");
  const row = page.getByRole("option");
  await expect(row).toHaveCount(1);
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport({ ratio: 1 });
});

test("没有匹配结果时隐藏其他资料的操作，清空搜索后恢复", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/");
  await importBook(page, "数学", []);
  await page.getByRole("link", { name: "首页" }).click();
  await importBook(page, "网络", [defaultRoute]);
  await page.getByRole("link", { name: "首页" }).click();
  const search = page.getByRole("searchbox");
  await search.fill("未找到");
  await expect(page.getByRole("region", { name: "当前教材配套文件" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "更换题库" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "查看笔记" })).toHaveCount(0);
  const clear = page.getByRole("button", { name: "清空搜索" });
  await expect(clear).toBeInViewport({ ratio: 1 });
  await clear.press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("网络");
  await expect(page.getByRole("option").first()).toBeInViewport({ ratio: 1 });
  const filter = page.getByRole("combobox");
  await filter.click();
  await page.getByRole("option", { name: "全部掌握" }).click();
  await expect(page.getByRole("link", { name: "查看笔记" })).toHaveCount(0);
  await filter.click();
  await page.getByRole("option", { name: "全部进度" }).click();
  await expect(filter).toBeFocused();
  await expect(filter).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("option").first()).toBeInViewport({ ratio: 1 });
});

test("只有教材时以继续阅读为主，单节教材显示当前位置", async ({ page }) => {
  await page.goto("/");
  await importBook(page, "网络", []);
  await page.getByRole("link", { name: "首页" }).click();
  const recent = page.getByRole("region", { name: "最近学习" });
  await expect(recent.getByRole("link", { name: "继续阅读", exact: true })).toBeVisible();
  await expect(recent.getByRole("button", { name: "添加题库" })).toBeVisible();
  await expect(recent).toContainText("第 1 / 1 节");
  await expect(page.getByRole("region", { name: "全部资料" })).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("100%");
});

test("中等窗口的长小节标题可完整显示两行，切换教材时列表不移位", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 800 });
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  const section = "2.3.4 网络层中的互联网协议、路由选择算法和网络地址转换技术";
  await importBook(page, "网络原理", [], section);
  await home.click();
  await importBook(page, "路由基础", []);
  await home.click();
  const row = page.getByRole("option", { name: /网络原理/ });
  const top = () => row.evaluate((el) => el.getBoundingClientRect().top);
  const before = await top();
  await row.click();
  const heading = page.getByRole("heading", { name: section });
  await expect(heading).toBeVisible();
  const title = await heading.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      lines: range.getClientRects().length,
      fits: el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
    };
  });
  expect(title).toEqual({ lines: 2, fits: true });
  await expect.poll(top).toBeCloseTo(before, 0);
});

test("同名资料、预览和复用菜单以相同的固定编号区分", async ({ page }) => {
  await page.goto("/");
  const home = page.getByRole("link", { name: "首页" });
  await importBook(page, "计算机网络", [defaultRoute]);
  await home.click();
  await importBook(page, "计算机网络", [hostRoute]);
  await home.click();
  const rows = page.getByRole("listbox", { name: "学习资料列表" }).getByRole("option");
  await expect(rows).toContainText(["#2 · 计算机网络", "#1 · 计算机网络"]);
  await rows.last().press("Enter");
  await expect(page.getByRole("heading", { name: defaultRoute.prompt })).toBeVisible();
  await home.click();
  await expect(rows).toContainText(["#1 · 计算机网络", "#2 · 计算机网络"]);
  await expect(page.getByRole("region", { name: "最近学习" })).toContainText("#1 · 计算机网络");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  await page.getByRole("combobox", { name: "选择已有教材" }).click();
  await expect(
    page.getByRole("option", { name: /#1 · 计算机网络 · 计算机网络.txt/ }),
  ).toBeVisible();
});
