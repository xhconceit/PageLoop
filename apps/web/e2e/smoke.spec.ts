import { expect, test } from "@playwright/test";

test("空资料库的书本插画能加载并随窗口缩放", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const book = page.getByRole("region", { name: "从一本教材开始" }).locator("img");
  await expect(book).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() => book.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(book).toHaveCSS("width", "264px");
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(book).toHaveCSS("width", "186px");
  await expect(book).toBeInViewport({ ratio: 1 });
});

test("从资料库进入教材和题库导入界面，导入教材前禁用题库按钮", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "导入学习资料" }).press("Enter");
  await expect(page).toHaveTitle("PageLoop");
  await expect(page.getByRole("heading", { level: 1, name: "教材阅读" })).toBeVisible();
  await expect(page.getByRole("button", { name: "导入教材 TXT", exact: true })).toBeVisible();
  const quizImport = page.getByRole("button", { name: "导入题库 JSON", exact: true });
  await expect(quizImport).toBeVisible();
  await expect(quizImport).toBeDisabled();
  await expect(
    page.getByRole("main").getByText("先导入 TXT 教材，再导入配套的 JSON 题库。"),
  ).toBeVisible();
});

test("访问未知路径时回退到资料库首页", async ({ page }) => {
  await page.goto("/not-found");
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "资料库",
    }),
  ).toBeVisible();
});

test("默认窗口首屏可见分栏显隐控件，直达链接在首次加载后定位到标题", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/components");
  await expect(
    page.getByRole("heading", { level: 1, name: "基础组件", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("group", { name: "分栏显隐控件", exact: true })).toBeInViewport({
    ratio: 1,
  });

  await page.goto("about:blank");
  await page.goto("/components#pager-title");
  await expect
    .poll(() =>
      page
        .locator("#pager-title")
        .evaluate((heading) => Math.abs(heading.getBoundingClientRect().top)),
    )
    .toBeLessThanOrEqual(1);
});

test("组件目录按用途分组，每个中英文链接跳转到对应示例", async ({ page }) => {
  await page.goto("/components");
  const directory = page.getByRole("navigation", { name: "组件目录" });
  await expect(directory).toBeVisible();

  const headings = await page.locator("main section h2[id]").evaluateAll((elements) =>
    elements.map((heading) => ({
      name: heading.textContent?.trim(),
      hash: `#${heading.id}`,
    })),
  );
  await expect(directory.getByRole("heading", { level: 2 })).toHaveText([
    "导航",
    "反馈",
    "信息展示",
    "表单",
    "操作",
  ]);
  const directoryLinks = await directory.getByRole("link").evaluateAll((elements) =>
    elements.map((link) => ({
      name: link.textContent?.trim().replace(/\s+/g, " "),
      hash: link.getAttribute("href"),
    })),
  );
  expect(directoryLinks).toEqual(headings);
  for (const { name, hash } of headings) {
    const link = directory.locator(`a[href="${hash}"]`);
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName(name);
  }

  const groups = {
    表单: "Input 输入框",
    导航: "Expander 分栏显隐控件",
    反馈: "Banner 反馈横幅",
    操作: "Button 按钮",
    信息展示: "Badge 徽标",
  };
  for (const [group, name] of Object.entries(groups)) {
    const list = directory.getByRole("list", { name: group, exact: true });
    await expect(list.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await directory.getByRole("link", { name: "Button 按钮", exact: true }).click();
  await expect(page).toHaveURL(/\/components#button-title$/);
  const buttonHeading = page.getByRole("heading", { name: "Button 按钮" });
  await expect
    .poll(() => buttonHeading.evaluate((heading) => Math.abs(heading.getBoundingClientRect().top)))
    .toBeLessThanOrEqual(1);
});

test("窄屏目录支持键盘展开、Escape 收起回焦与跳转后收起", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/components");
  const directory = page.getByRole("navigation", { name: "组件目录" });
  const toggle = directory.getByRole("button", { name: "组件目录" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const link = directory.getByRole("link", { name: "Input 输入框", exact: true });
  await expect(link).toBeVisible();

  await link.focus();
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await expect(link).toBeHidden();

  await toggle.press("Enter");
  await expect(link).toBeVisible();
  await link.press("Enter");
  await expect(page).toHaveURL(/\/components#input-title$/);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(link).toBeHidden();
  await expect(page.getByRole("heading", { name: "Input 输入框" })).toBeInViewport({ ratio: 1 });
});
