import { expect, test } from "@playwright/test";
import { expectIndicatorAligned } from "./expect-indicator-aligned";

test("标签页表中 12 个预览按外观、方向对照选中与禁用状态", async ({ page }) => {
  await page.goto("/");
  const section = page.getByRole("region", { name: "Tabs 标签页", exact: true });
  await expect(section.getByRole("checkbox")).toHaveCount(0);
  await expect(section.getByRole("tablist")).toHaveCount(1);
  await expect(section.getByRole("tablist")).toHaveAccessibleName("文件视图");
  const table = section.getByRole("table", { name: "Tabs 标签页类型对照" });
  const states = ["可用", "部分禁用", "全部禁用"];
  const labels = ["常规", "通知", "隐私"];
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows).toHaveCount(2);
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["TabsList.variant", "Tabs.orientation", "TabsTrigger.disabled"]);
  await expect(table.getByRole("columnheader", { name: "TabsTrigger.disabled", exact: true })).toHaveAttribute("colspan", "3");
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["none", "some", "all"]);
  await expect(table.locator("tbody")).toHaveCount(2);
  await expect(table.getByRole("img")).toHaveCount(12);
  await expect(table.getByRole("tab")).toHaveCount(0);
  for (const variant of ["pill", "rail"]) {
    const body = table.locator("tbody").filter({ has: page.getByText(variant, { exact: true }) });
    await expect(body.getByRole("row")).toHaveCount(2);
    for (const [direction, orientation] of [["横排", "horizontal"], ["竖排", "vertical"]]) {
      const row = body.getByRole("row").filter({ has: page.getByRole("rowheader", { name: orientation, exact: true }) });
      for (const [index, state] of states.entries()) {
        const preview = row.getByRole("cell").nth(index).getByRole("img");
        await expect(preview).toHaveAccessibleName(new RegExp(`${variant} ${direction} ${state}`));
        const list = preview.locator('[data-slot="tabs"][inert] [role="tablist"]');
        await expect(list).toHaveAttribute("data-variant", variant);
        await expect(list).toHaveAttribute("aria-orientation", orientation);
        await expect(list.locator('[role="tab"]')).toHaveText(labels);
        const disabled = state === "全部禁用" ? labels : state === "部分禁用" ? ["通知"] : [];
        await expect(list.locator("button:disabled")).toHaveText(disabled);
        await expect(list.locator('[aria-selected="true"]')).toHaveText(state === "全部禁用" ? [] : ["常规"]);
        await expect(preview).toHaveAccessibleName(state === "全部禁用" ? /无选中项/ : /已选：常规/);
        if (disabled.length) await expect(preview).toHaveAccessibleName(new RegExp(`已禁用：${disabled.join("、")}`));
      }
    }
  }
});

test("文件视图切换选中标签和对应面板，并支持键盘导航", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("tablist", { name: "文件视图" });
  const allFiles = tabs.getByRole("tab", { name: "全部文件" });
  const favorites = tabs.getByRole("tab", { name: "已收藏" });
  const recent = tabs.getByRole("tab", { name: "最近" });
  await expect(tabs.getByRole("tab", { name: "共享" })).toBeDisabled();

  async function expectView(name: string, content: string) {
    const selected = tabs.getByRole("tab", { selected: true });
    const panel = page.getByRole("tabpanel", { name, exact: true });
    await expect(selected).toHaveAccessibleName(name);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(content);
    await expect(selected).toHaveAttribute("aria-controls", (await panel.getAttribute("id"))!);
  }

  await expectView("全部文件", "项目计划、会议记录");
  await favorites.click();
  await expect(favorites).toHaveCSS("outline-style", "none");
  await expectView("已收藏", "项目计划");
  await expect(page.getByRole("tabpanel", { name: "全部文件" })).toBeHidden();
  await recent.click();
  await expectView("最近", "会议记录");

  await recent.press("ArrowLeft");
  await expect(favorites).toBeFocused();
  await expect(favorites).toHaveCSS("outline-style", "solid");
  await favorites.click();
  await expect(favorites).toHaveCSS("outline-style", "none");
  await expectView("已收藏", "项目计划");
  await favorites.press("ArrowRight");
  await expect(recent).toBeFocused();
  await recent.press("ArrowRight");
  await expect(allFiles).toBeFocused();
  await allFiles.press("ArrowLeft");
  await expect(recent).toBeFocused();
  await recent.press("Home");
  await expect(allFiles).toBeFocused();
  await expectView("全部文件", "项目计划、会议记录");
  await allFiles.press("End");
  await expect(recent).toBeFocused();
  await expectView("最近", "会议记录");
  await recent.press("Tab");
  const panel = page.getByRole("tabpanel", { name: "最近" });
  await expect(panel).toBeFocused();
  await panel.press("Tab");
  const previews = page.getByRole("table", { name: "Tabs 标签页类型对照" });
  expect(await previews.evaluate((table) => table.contains(document.activeElement))).toBe(false);
});

test("rail 预览的滑块对齐选中标签，点击和尝试聚焦均不会激活预览项", async ({ page }) => {
  await page.goto("/");
  const table = page.getByRole("table", { name: "Tabs 标签页类型对照" });
  for (const direction of ["横排", "竖排"]) {
    const preview = table.getByRole("img", { name: new RegExp(`rail ${direction} 可用`) });
    const selected = preview.locator('[role="tab"][aria-selected="true"]');
    const second = preview.locator('[role="tab"]').filter({ hasText: "通知" });
    const indicator = preview.locator('[data-slot="tabs-indicator"]');
    await expectIndicatorAligned(indicator, selected);
    await second.click({ force: true });
    await second.evaluate((tab) => (tab as HTMLElement).focus());
    await expect(second).not.toBeFocused();
    await expect(second).toHaveAttribute("aria-selected", "false");
    await expect(selected).toHaveText("常规");
    await expectIndicatorAligned(indicator, selected);
  }
});

test("375px 宽度下按下、释放和键盘切换标签时高度稳定", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto("/");
  const tabs = page.getByRole("tablist", { name: "文件视图" });
  const favorites = tabs.getByRole("tab", { name: "已收藏" });
  const recent = tabs.getByRole("tab", { name: "最近" });
  const indicator = tabs.locator('[data-slot="tabs-indicator"]');
  await expectIndicatorAligned(indicator, tabs.getByRole("tab", { selected: true }));

  const measure = () => tabs.evaluate((list) => {
    const track = list.getBoundingClientRect();
    const pill = list.querySelector('[data-slot="tabs-indicator"]')!.getBoundingClientRect();
    const card = list.closest('[data-slot="tabs"]')!.parentElement!.getBoundingClientRect();
    return { listHeight: track.height, pillTop: pill.top - track.top, pillHeight: pill.height, cardHeight: card.height };
  });
  const initial = await measure();
  async function expectStable() {
    const current = await measure();
    for (const key of ["listHeight", "pillTop", "pillHeight", "cardHeight"] as const) {
      expect(current[key], key).toBeCloseTo(initial[key], 1);
    }
  }

  await favorites.hover();
  await page.mouse.down();
  await expect(favorites).toHaveAttribute("aria-selected", "true");
  await expectStable();
  await page.mouse.up();
  await expectStable();
  await favorites.press("ArrowRight");
  await expect(recent).toHaveAttribute("aria-selected", "true");
  await expectStable();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  const behavior = reducedMotion === "reduce" ? "直接对齐新标签" : "滑动并缩放至新标签";
  test(`选中胶囊在 ${reducedMotion} 时${behavior}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/");
    const tabs = page.getByRole("tablist", { name: "文件视图" });
    const allFiles = tabs.getByRole("tab", { name: "全部文件" });
    const recent = tabs.getByRole("tab", { name: "最近" });
    const indicator = tabs.locator('[data-slot="tabs-indicator"]');
    await tabs.scrollIntoViewIfNeeded();
    await expectIndicatorAligned(indicator, allFiles);
    const start = (await indicator.boundingBox())!;

    const target = (await recent.boundingBox())!;
    // 在胶囊真正经过中点的渲染帧暂停，然后从这个位置点击折返。
    await indicator.evaluate((element, midpoint) => {
      element.addEventListener("transitionrun", () => {
        function observe() {
          const running = element.getAnimations();
          if (!running.length) return;
          if (element.getBoundingClientRect().x < midpoint) {
            requestAnimationFrame(observe);
            return;
          }
          running.forEach((animation) => animation.pause());
        }
        requestAnimationFrame(observe);
      }, { once: true });
    }, (start.x + target.x) / 2);

    await recent.click();
    await expect(recent).toHaveAttribute("aria-selected", "true");
    const hasPausedTransition = () => indicator.evaluate((element) =>
      element.getAnimations().some((animation) => animation.playState === "paused"));
    if (reducedMotion === "no-preference") {
      await expect.poll(hasPausedTransition).toBe(true);
      const middle = (await indicator.boundingBox())!;
      const target = (await recent.boundingBox())!;
      expect(middle.x).toBeGreaterThan(start.x);
      expect(middle.x).toBeLessThan(target.x);
      expect(middle.width).toBeLessThan(start.width);
      expect(middle.width).toBeGreaterThan(target.width);
      const returning = indicator.evaluate(async (element, homeX) => {
        const positions: number[] = [];
        do {
          await new Promise(requestAnimationFrame);
          positions.push(element.getBoundingClientRect().x);
        } while (positions.at(-1)! > homeX + 1 && positions.length < 120);
        return positions;
      }, start.x);
      await allFiles.click();
      const frames = await returning;
      expect(Math.max(...frames)).toBeLessThanOrEqual(middle.x + 1);
      expect(frames.some((x) => x > start.x + 1 && x < middle.x - 1)).toBe(true);
      await expectIndicatorAligned(indicator, allFiles);
    } else {
      await expectIndicatorAligned(indicator, recent);
    }
    expect(await hasPausedTransition()).toBe(false);
  });
}
