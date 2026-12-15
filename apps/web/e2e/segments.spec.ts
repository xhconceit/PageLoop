import { expect, test } from "@playwright/test";
import { expectIndicatorAligned } from "./expect-indicator-aligned";

test("窄屏分段对照表先展示完整示例，键盘可浏览配置、尺寸和禁用列", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto("/components#segments-title");
  const section = page.getByRole("region", { name: "Segments 分段控件" });
  const table = section.getByRole("table", { name: "Segments 分段控件" });
  const sample = table.getByRole("group", { name: "solid 横排 pill sm" });
  await expect(sample).toBeInViewport({ ratio: 1 });
  await expect(section.getByText("左右滑动查看全部列")).toBeInViewport({ ratio: 1 });
  await sample.getByRole("button", { name: "周" }).click();
  const left = section.getByRole("button", { name: "向左浏览" });
  const right = section.getByRole("button", { name: "向右浏览" });
  await left.press("Enter");
  await expect(table.getByRole("columnheader", { name: "variant" })).toBeInViewport({ ratio: 1 });
  await expect(left).toBeDisabled();
  await expect(left).toBeFocused();
  await right.press("Enter");
  await expect(sample.getByRole("button", { name: "周" })).toHaveAttribute("aria-pressed", "true");
  await expect(sample).toBeInViewport({ ratio: 1 });
  await right.press("Enter");
  await expect(table.getByRole("group", { name: "solid 横排 pill md" })).toBeInViewport({
    ratio: 1,
  });
  await right.press("Enter");
  await expect(table.getByRole("group", { name: "solid 禁用" })).toBeInViewport({ ratio: 1 });
  await expect(right).toBeDisabled();
  await expect(right).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(table).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sample.getByRole("button", { name: "日" })).toBeFocused();
  const month = table
    .getByRole("group", { name: "solid 横排 pill md" })
    .getByRole("button", { name: "月" });
  await month.focus();
  await page.setViewportSize({ width: 320, height: 750 });
  await expect(month).toBeFocused();
  await expect(month).toBeInViewport({ ratio: 1 });
});

test("分段选择和表格中 27 组外观、方向、形状、尺寸与禁用组合都可以直接切换", async ({ page }) => {
  await page.goto("/components#segments-title");
  const section = page.getByRole("region", { name: "Segments 分段控件" });
  await expect(section.getByRole("heading", { level: 2 })).toHaveAttribute("id", "segments-title");
  const choices = section.getByRole("group", { name: "时间单位" });
  await expect(choices).toHaveAttribute("data-slot", "segments");
  await expect(choices).toHaveAttribute("data-variant", "solid");
  await expect(choices).toHaveAttribute("data-size", "md");
  await expect(choices).toHaveAttribute("data-shape", "pill");
  await expect(choices.locator('button[data-slot="segment"]')).toHaveCount(4);
  await expect(choices.getByRole("button", { name: "日" })).toHaveAttribute("aria-pressed", "true");
  await expect(choices.getByRole("button", { name: "年" })).toBeDisabled();
  const week = choices.getByRole("button", { name: "周" });
  await week.click();
  await expect(week).toHaveAttribute("aria-pressed", "true");
  await week.press("Tab");
  const month = choices.getByRole("button", { name: "月" });
  await expect(month).toBeFocused();
  await page.keyboard.press("Space");
  await expect(choices.getByRole("button", { pressed: true })).toHaveAccessibleName("月");
  // 再次激活当前项不会取消选中。
  await page.keyboard.press("Space");
  await expect(choices.getByRole("button", { pressed: true })).toHaveAccessibleName("月");
  await expect(choices.locator('[data-slot="indicator"]')).toBeVisible();

  const table = section.getByRole("table", { name: "Segments 分段控件" });
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows).toHaveCount(2);
  await expect(headerRows.first().getByRole("columnheader")).toHaveText([
    "variant",
    "orientation",
    "shape",
    "size",
    "disabled",
  ]);
  await expect(table.getByRole("columnheader", { name: "size", exact: true })).toHaveAttribute(
    "colspan",
    "2",
  );
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["sm", "md"]);
  await expect(table.locator("tbody")).toHaveCount(3);
  await expect(table.getByRole("img")).toHaveCount(0);
  await expect(table.locator("[inert]")).toHaveCount(0);
  await expect(table.getByRole("group")).toHaveCount(27);

  for (const [variant, labels] of [
    ["solid", ["日", "周", "月"]],
    ["outline", ["布局", "颜色", "字体"]],
    ["elevated", ["选择", "画笔", "橡皮", "文本"]],
  ] as const) {
    const body = table.locator("tbody").filter({ has: page.getByText(variant, { exact: true }) });
    await expect(body.getByRole("row")).toHaveCount(4);
    for (const [direction, orientation] of [
      ["横排", "horizontal"],
      ["竖排", "vertical"],
    ] as const) {
      for (const shape of ["pill", "rect"] as const) {
        for (const size of ["sm", "md"] as const) {
          const group = body.getByRole("group", {
            name: `${variant} ${direction} ${shape} ${size}`,
            exact: true,
          });
          await expect(group).toHaveAttribute("data-variant", variant);
          await expect(group).toHaveAttribute("data-orientation", orientation);
          await expect(group).toHaveAttribute("data-shape", shape);
          await expect(group).toHaveAttribute("data-size", size);
          await expect(group).not.toHaveAttribute("data-disabled");
          const buttons = group.getByRole("button");
          await expect(buttons).toHaveText(labels);
          await expect(group.locator("button:disabled")).toHaveCount(0);
          await expect(group.locator('[aria-pressed="true"]')).toHaveText([labels[0]]);

          const target = buttons.nth(1);
          await target.click();
          await expect(target).toHaveAttribute("aria-pressed", "true");
          await expect(group.locator('[aria-pressed="true"]')).toHaveCount(1);
        }
      }
    }

    const disabledGroup = body.getByRole("group", { name: `${variant} 禁用`, exact: true });
    await expect(disabledGroup).toHaveAttribute("data-variant", variant);
    await expect(disabledGroup).toHaveAttribute("data-disabled", "");
    await expect(disabledGroup).toHaveAttribute("aria-disabled", "true");
    await expect(disabledGroup.locator('[aria-pressed="true"]')).toHaveCount(0);
  }

  // 验证 size 与 shape 的实际视觉尺寸和圆角区分。
  const smGroup = table.getByRole("group", { name: "solid 横排 pill sm", exact: true });
  const mdGroup = table.getByRole("group", { name: "solid 横排 pill md", exact: true });
  const rectGroup = table.getByRole("group", { name: "solid 横排 rect md", exact: true });
  const smBox = await smGroup.boundingBox();
  const mdBox = await mdGroup.boundingBox();
  if (!smBox || !mdBox) {
    throw new Error("缺少 sm 或 md 分段控件尺寸");
  }
  expect(smBox.height).toBeLessThan(mdBox.height);
  const radius = await mdGroup.evaluate((el) =>
    Number.parseFloat(getComputedStyle(el).borderTopLeftRadius),
  );
  expect(radius).toBeGreaterThanOrEqual(mdBox.height / 2);
  await expect(rectGroup).toHaveCSS("border-top-left-radius", "10px");
  await expect(rectGroup.locator('[data-slot="indicator"]')).toHaveCSS(
    "border-top-left-radius",
    "8px",
  );

  // 用键盘切换表格里的一组。
  const keyboardGroup = table.getByRole("group", { name: "outline 竖排 rect sm", exact: true });
  await keyboardGroup.getByRole("button", { name: "布局" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(keyboardGroup.getByRole("button", { name: "字体" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(keyboardGroup.getByRole("button", { pressed: true })).toHaveAccessibleName("字体");
});

test("竖排分段滑块在切换时经过中间位置并对齐，减少动态效果时直接就位", async ({ page }) => {
  await page.goto("/components#segments-title");
  const table = page.getByRole("table", { name: "Segments 分段控件" });
  const group = table.getByRole("group", { name: "solid 竖排 pill md", exact: true });
  const indicator = group.locator('[data-slot="indicator"]');
  const first = group.getByRole("button", { name: "日" });
  const last = group.getByRole("button", { name: "月" });
  await expect(indicator).toHaveAttribute("aria-hidden", "true");
  await expect(indicator).toHaveAttribute("data-orientation", "vertical");
  await expect(indicator).toHaveCSS("transition-property", "transform, height");
  await expectIndicatorAligned(indicator, first);

  const moving = group.evaluate(async (track) => {
    const pill = track.querySelector('[data-slot="indicator"]');
    const target = track.querySelectorAll("button")[2];
    if (!pill || !target) {
      throw new Error("缺少分段滑块指示器或目标按钮");
    }
    const position = () => pill.getBoundingClientRect().top - track.getBoundingClientRect().top;
    const start = position();
    const end = target.getBoundingClientRect().top - track.getBoundingClientRect().top;
    for (let frame = 0; frame < 120; frame++) {
      await new Promise(requestAnimationFrame);
      const current = position();
      if (current > start + 1 && current < end - 1) {
        return true;
      }
    }
    return false;
  });
  await last.click();
  expect(await moving).toBe(true);
  await expectIndicatorAligned(indicator, last);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(indicator).toHaveCSS("transition-property", "none");
  await first.click();
  await expectIndicatorAligned(indicator, first);
});
