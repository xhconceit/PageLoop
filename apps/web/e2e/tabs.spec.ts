import { expect, test, type Locator } from "@playwright/test";

test("学习视图切换选中标签和对应面板，并支持键盘导航", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("tablist", { name: "学习视图" });
  const workspace = tabs.getByRole("tab", { name: "学习工作区" });
  const library = tabs.getByRole("tab", { name: "资料库" });
  const notes = tabs.getByRole("tab", { name: "笔记" });

  async function expectView(name: string, content: string) {
    const selected = tabs.getByRole("tab", { selected: true });
    const panel = page.getByRole("tabpanel", { name, exact: true });
    await expect(selected).toHaveAccessibleName(name);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(content);
    await expect(selected).toHaveAttribute("aria-controls", (await panel.getAttribute("id"))!);
  }

  await expectView("学习工作区", "正在学习《路由选择入门》");
  await library.click();
  await expect(library).toHaveCSS("outline-style", "none");
  await expectView("资料库", "已关联 2 道配套练习题");
  await expect(page.getByRole("tabpanel", { name: "学习工作区" })).toBeHidden();
  await notes.click();
  await expectView("笔记", "/24");

  await notes.press("ArrowLeft");
  await expect(library).toBeFocused();
  await expect(library).toHaveCSS("outline-style", "solid");
  await library.click();
  await expect(library).toHaveCSS("outline-style", "none");
  await expectView("资料库", "已关联 2 道配套练习题");
  await library.press("ArrowRight");
  await expect(notes).toBeFocused();
  await notes.press("Home");
  await expect(workspace).toBeFocused();
  await expectView("学习工作区", "正在学习《路由选择入门》");
  await workspace.press("End");
  await expect(notes).toBeFocused();
  await expectView("笔记", "/24");
  await notes.press("Tab");
  await expect(page.getByRole("tabpanel", { name: "笔记" })).toBeFocused();
});

async function expectIndicatorAligned(indicator: Locator, tab: Locator) {
  await expect.poll(async () => {
    const [pill, target] = await Promise.all([indicator.boundingBox(), tab.boundingBox()]);
    if (!pill || !target) return Infinity;
    return Math.max(
      Math.abs(pill.x - target.x), Math.abs(pill.y - target.y),
      Math.abs(pill.width - target.width), Math.abs(pill.height - target.height),
    );
  }).toBeLessThanOrEqual(1);
}

test("375px 宽度下按下、释放和键盘切换标签时高度稳定", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto("/");
  const tabs = page.getByRole("tablist", { name: "学习视图" });
  const library = tabs.getByRole("tab", { name: "资料库" });
  const notes = tabs.getByRole("tab", { name: "笔记" });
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

  await library.hover();
  await page.mouse.down();
  await expect(library).toHaveAttribute("aria-selected", "true");
  await expectStable();
  await page.mouse.up();
  await expectStable();
  await library.press("ArrowRight");
  await expect(notes).toHaveAttribute("aria-selected", "true");
  await expectStable();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  const behavior = reducedMotion === "reduce" ? "直接对齐新标签" : "滑动并缩放至新标签";
  test(`选中胶囊在 ${reducedMotion} 时${behavior}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/");
    const tabs = page.getByRole("tablist", { name: "学习视图" });
    const workspace = tabs.getByRole("tab", { name: "学习工作区" });
    const notes = tabs.getByRole("tab", { name: "笔记" });
    const indicator = tabs.locator('[data-slot="tabs-indicator"]');
    await tabs.scrollIntoViewIfNeeded();
    await expectIndicatorAligned(indicator, workspace);
    const start = (await indicator.boundingBox())!;

    const target = (await notes.boundingBox())!;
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

    await notes.click();
    await expect(notes).toHaveAttribute("aria-selected", "true");
    const hasPausedTransition = () => indicator.evaluate((element) =>
      element.getAnimations().some((animation) => animation.playState === "paused"));
    if (reducedMotion === "no-preference") {
      await expect.poll(hasPausedTransition).toBe(true);
      const middle = (await indicator.boundingBox())!;
      const target = (await notes.boundingBox())!;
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
      await workspace.click();
      const frames = await returning;
      expect(Math.max(...frames)).toBeLessThanOrEqual(middle.x + 1);
      expect(frames.some((x) => x > start.x + 1 && x < middle.x - 1)).toBe(true);
      await expectIndicatorAligned(indicator, workspace);
    } else {
      await expectIndicatorAligned(indicator, notes);
    }
    expect(await hasPausedTransition()).toBe(false);
  });
}
