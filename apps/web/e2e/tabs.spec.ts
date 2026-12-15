import { expect, test } from "@playwright/test";
import { expectIndicatorAligned } from "./expect-indicator-aligned";

test("窄屏标签对照表可横向浏览，方向键仍切换标签，放宽后回到完整表头", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto("/components#tabs-title");
  const section = page.getByRole("region", { name: "Tabs 标签页", exact: true });
  const first = section.getByRole("tablist", { name: "solid 横排 pill sm" });
  await expect(first).toBeInViewport({ ratio: 1 });
  await first.getByRole("tab", { name: "常规" }).press("ArrowRight");
  await expect(first.getByRole("tab", { name: "通知" })).toBeFocused();
  const next = section.getByRole("button", { name: "向右浏览" });
  await next.click();
  await expect(section.getByRole("tablist", { name: "solid 横排 pill md" })).toBeInViewport({
    ratio: 1,
  });
  await expect(next).toBeDisabled();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(next).toBeHidden();
  await expect(section.getByRole("columnheader", { name: "variant" })).toBeInViewport({ ratio: 1 });
  await expect(first.getByRole("tab", { name: "通知" })).toHaveAttribute("aria-selected", "true");
});

test("标签页表中 24 组按外观、方向、形状与尺寸对照，并可直接切换", async ({ page }) => {
  await page.goto("/components");
  const section = page.getByRole("region", { name: "Tabs 标签页", exact: true });
  await expect(section.getByRole("checkbox")).toHaveCount(0);
  await expect(section.getByRole("tablist")).toHaveCount(25);
  await expect(section.getByRole("tablist", { name: "标签页示例" })).toHaveCount(1);
  const table = section.getByRole("table", { name: "Tabs 标签页类型对照" });
  const labels = ["常规", "通知", "隐私"];
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows).toHaveCount(2);
  await expect(headerRows.first().getByRole("columnheader")).toHaveText([
    "variant",
    "orientation",
    "shape",
    "size",
  ]);
  await expect(table.getByRole("columnheader", { name: "size", exact: true })).toHaveAttribute(
    "colspan",
    "2",
  );
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["sm", "md"]);
  await expect(table.locator("tbody")).toHaveCount(3);
  await expect(table.getByRole("img")).toHaveCount(0);
  await expect(table.locator("[inert]")).toHaveCount(0);
  await expect(table.getByRole("tablist")).toHaveCount(24);

  for (const variant of ["solid", "outline", "elevated"] as const) {
    const body = table.locator("tbody").filter({ has: page.getByText(variant, { exact: true }) });
    await expect(body.getByRole("row")).toHaveCount(4);
    for (const [direction, orientation] of [
      ["横排", "horizontal"],
      ["竖排", "vertical"],
    ] as const) {
      for (const shape of ["pill", "rect"] as const) {
        for (const size of ["sm", "md"] as const) {
          const name = `${variant} ${direction} ${shape} ${size}`;
          const list = body.getByRole("tablist", { name, exact: true });
          await expect(list).toHaveAttribute("data-variant", variant);
          await expect(list).toHaveAttribute("aria-orientation", orientation);
          await expect(list).toHaveAttribute("data-shape", shape);
          await expect(list).toHaveAttribute("data-size", size);
          await expect(list.getByRole("tab")).toHaveText(labels);
          await expect(list.locator("button:disabled")).toHaveCount(0);
          await expect(list.locator('[aria-selected="true"]')).toHaveText(["常规"]);

          const target = list.getByRole("tab", { name: "隐私" });
          await target.click();
          await expect(target).toHaveAttribute("aria-selected", "true");
          await expect(list.locator('[aria-selected="true"]')).toHaveCount(1);
          const cell = body.getByRole("cell").filter({
            has: page.getByRole("tablist", { name, exact: true }),
          });
          const panel = cell.getByRole("tabpanel", { name: "隐私" });
          await expect(panel).toBeVisible();
          const id = await panel.getAttribute("id");
          if (!id) {
            throw new Error("对照表中的隐私面板缺少 id");
          }
          await expect(target).toHaveAttribute("aria-controls", id);
        }
      }
    }
  }
});

test("点击标签会切换对应面板，并支持键盘导航", async ({ page }) => {
  await page.goto("/components");
  const tabs = page.getByRole("tablist", { name: "标签页示例" });
  const basic = tabs.getByRole("tab", { name: "基本信息" });
  const details = tabs.getByRole("tab", { name: "详情" });
  const preview = tabs.getByRole("tab", { name: "预览" });
  await expect(tabs.getByRole("tab", { name: "禁用" })).toBeDisabled();

  async function expectView(name: string, content: string) {
    const selected = tabs.getByRole("tab", { selected: true });
    const panel = page.getByRole("tabpanel", { name, exact: true });
    await expect(selected).toHaveAccessibleName(name);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(content);
    const panelId = await panel.getAttribute("id");
    if (!panelId) {
      throw new Error(`标签面板 ${name} 缺少 id`);
    }
    await expect(selected).toHaveAttribute("aria-controls", panelId);
  }

  await expectView("基本信息", "基本信息面板");
  await details.click();
  await expect(details).toHaveCSS("outline-style", "none");
  await expectView("详情", "详情面板");
  await expect(page.getByRole("tabpanel", { name: "基本信息" })).toBeHidden();
  await preview.click();
  await expectView("预览", "预览面板");

  await preview.press("ArrowLeft");
  await expect(details).toBeFocused();
  await expect(details).toHaveCSS("outline-style", "solid");
  await details.click();
  await expect(details).toHaveCSS("outline-style", "none");
  await expectView("详情", "详情面板");
  await details.press("ArrowRight");
  await expect(preview).toBeFocused();
  await preview.press("ArrowRight");
  await expect(basic).toBeFocused();
  await basic.press("ArrowLeft");
  await expect(preview).toBeFocused();
  await preview.press("Home");
  await expect(basic).toBeFocused();
  await expectView("基本信息", "基本信息面板");
  await basic.press("End");
  await expect(preview).toBeFocused();
  await expectView("预览", "预览面板");
  await preview.press("Tab");
  const panel = page.getByRole("tabpanel", { name: "预览" });
  await expect(panel).toBeFocused();
});

test("outline rect sm 表中的滑块跟随点击和方向键切换到新标签", async ({ page }) => {
  await page.goto("/components");
  const table = page.getByRole("table", { name: "Tabs 标签页类型对照" });
  for (const [direction, nextKey] of [
    ["横排", "ArrowRight"],
    ["竖排", "ArrowDown"],
  ] as const) {
    const list = table.getByRole("tablist", { name: `outline ${direction} rect sm`, exact: true });
    const selected = list.locator('[role="tab"][aria-selected="true"]');
    const indicator = list.locator('[data-slot="tabs-indicator"]');
    await expectIndicatorAligned(indicator, selected);
    await list.getByRole("tab", { name: "通知" }).click();
    await expect(selected).toHaveText("通知");
    await expectIndicatorAligned(indicator, selected);
    await page.keyboard.press(nextKey);
    await expect(selected).toHaveText("隐私");
    await expectIndicatorAligned(indicator, selected);
  }
});

test("375px 宽度下按下、释放和键盘切换标签时高度稳定", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto("/components");
  const tabs = page.getByRole("tablist", { name: "标签页示例" });
  const details = tabs.getByRole("tab", { name: "详情" });
  const preview = tabs.getByRole("tab", { name: "预览" });
  const indicator = tabs.locator('[data-slot="tabs-indicator"]');
  await expectIndicatorAligned(indicator, tabs.getByRole("tab", { selected: true }));

  const measure = () =>
    tabs.evaluate((list) => {
      const track = list.getBoundingClientRect();
      const pill = list.querySelector('[data-slot="tabs-indicator"]')?.getBoundingClientRect();
      const tabsRoot = list.closest('[data-slot="tabs"]')?.getBoundingClientRect();
      if (!pill || !tabsRoot) {
        throw new Error("缺少 tabs 指示条或根容器");
      }
      return {
        listHeight: track.height,
        pillTop: pill.top - track.top,
        pillHeight: pill.height,
        tabsHeight: tabsRoot.height,
      };
    });

  const initial = await measure();
  async function expectStable() {
    const current = await measure();
    for (const key of ["listHeight", "pillTop", "pillHeight", "tabsHeight"] as const) {
      expect(current[key], key).toBeCloseTo(initial[key], 1);
    }
  }

  await details.hover();
  await page.mouse.down();
  await expect(details).toHaveAttribute("aria-selected", "true");
  await expectStable();
  await page.mouse.up();
  await expectStable();
  await details.press("ArrowRight");
  await expect(preview).toHaveAttribute("aria-selected", "true");
  await expectStable();
});

test("选中胶囊在 no-preference 时滑动并缩放至新标签", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/components");
  const tabs = page.getByRole("tablist", { name: "标签页示例" });
  const basic = tabs.getByRole("tab", { name: "基本信息" });
  const preview = tabs.getByRole("tab", { name: "预览" });
  const indicator = tabs.locator('[data-slot="tabs-indicator"]');
  await tabs.scrollIntoViewIfNeeded();
  await expectIndicatorAligned(indicator, basic);
  const start = await indicator.boundingBox();
  const target = await preview.boundingBox();
  if (!start || !target) {
    throw new Error("缺少标签或指示条边界尺寸");
  }

  // 在胶囊真正经过中点的渲染帧暂停，然后从这个位置点击折返。
  await indicator.evaluate(
    (element, midpoint) => {
      element.addEventListener(
        "transitionrun",
        () => {
          function observe() {
            const running = element.getAnimations();
            if (!running.length) {
              return;
            }
            if (element.getBoundingClientRect().x < midpoint) {
              requestAnimationFrame(observe);
              return;
            }
            for (const animation of running) {
              animation.pause();
            }
          }
          requestAnimationFrame(observe);
        },
        { once: true },
      );
    },
    (start.x + target.x) / 2,
  );

  await preview.click();
  await expect(preview).toHaveAttribute("aria-selected", "true");
  const hasPausedTransition = () =>
    indicator.evaluate((element) =>
      element.getAnimations().some((animation) => animation.playState === "paused"),
    );
  await expect.poll(hasPausedTransition).toBe(true);
  const middle = await indicator.boundingBox();
  const previewBox = await preview.boundingBox();
  if (!middle || !previewBox) {
    throw new Error("缺少动画中点时的标签或指示条边界尺寸");
  }
  expect(middle.x).toBeGreaterThan(start.x);
  expect(middle.x).toBeLessThan(previewBox.x);
  expect(middle.width).toBeLessThan(start.width);
  expect(middle.width).toBeGreaterThan(previewBox.width);

  const returning = indicator.evaluate(async (element, homeX) => {
    const positions: number[] = [];
    let currentX = Number.POSITIVE_INFINITY;
    while (currentX > homeX + 1 && positions.length < 120) {
      await new Promise(requestAnimationFrame);
      currentX = element.getBoundingClientRect().x;
      positions.push(currentX);
    }
    return positions;
  }, start.x);
  await basic.click();
  const frames = await returning;
  expect(Math.max(...frames)).toBeLessThanOrEqual(middle.x + 1);
  expect(frames.some((x) => x > start.x + 1 && x < middle.x - 1)).toBe(true);
  await expectIndicatorAligned(indicator, basic);
  expect(await hasPausedTransition()).toBe(false);
});

test("选中胶囊在 reduce 时直接对齐新标签", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/components");
  const tabs = page.getByRole("tablist", { name: "标签页示例" });
  const basic = tabs.getByRole("tab", { name: "基本信息" });
  const preview = tabs.getByRole("tab", { name: "预览" });
  const indicator = tabs.locator('[data-slot="tabs-indicator"]');
  await tabs.scrollIntoViewIfNeeded();
  await expectIndicatorAligned(indicator, basic);

  const transitions = await indicator.evaluateHandle((element: HTMLElement) => {
    const properties: string[] = [];
    element.addEventListener("transitionrun", (event) => properties.push(event.propertyName));
    return properties;
  });
  await preview.click();
  await expect(preview).toHaveAttribute("aria-selected", "true");
  await expectIndicatorAligned(indicator, preview);
  expect(await transitions.jsonValue()).toEqual([]);
});
