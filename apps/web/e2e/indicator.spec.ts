import { expect, test } from "@playwright/test";
import { expectIndicatorAligned } from "./expect-indicator-aligned";

test("同一字号入口通过鼠标和键盘驱动横竖两个指示器", async ({ page }) => {
  await page.goto("/#indicator-title");
  const section = page.getByRole("region", { name: "Indicator 选中指示器" });
  await expect(section.getByRole("heading", { level: 2 })).toHaveAttribute("id", "indicator-title");
  const table = section.getByRole("table", { name: "Indicator 选中指示器类型对照" });
  await expect(table.getByRole("columnheader")).toHaveText(["orientation", "示例"]);
  const choices = table.getByRole("group", { name: "横排文本字号" });
  const preview = table.getByRole("group", { name: "竖排字号预览" });
  await expect(section.getByRole("button")).toHaveCount(3);
  await expect(preview.getByRole("button")).toHaveCount(0);
  const tracks = [
    { group: choices, orientation: "horizontal", axis: "left", property: "transform, width" },
    { group: preview, orientation: "vertical", axis: "top", property: "transform, height" },
  ] as const;
  const standard = choices.getByRole("button", { name: "标准字号" });
  const small = choices.getByRole("button", { name: "小号" });

  async function expectAligned(name: string) {
    await expect(choices.getByRole("button", { pressed: true })).toHaveAccessibleName(name);
    await expect(preview.locator('[aria-current="true"]')).toHaveText(name);
    for (const { group, orientation } of tracks) {
      const indicator = group.locator('[data-slot="indicator"]');
      await expect(indicator).toHaveAttribute("aria-hidden", "true");
      await expect(indicator).toHaveAttribute("data-orientation", orientation);
      await expectIndicatorAligned(indicator, group.getByText(name, { exact: true }));
    }
  }

  await expectAligned("标准字号");
  await small.click();
  await expectAligned("小号");
  await small.press("Tab");
  await expect(standard).toBeFocused();
  await page.keyboard.press("Space");
  await expectAligned("标准字号");

  for (const { group, property } of tracks) {
    await expect(group.locator('[data-slot="indicator"]')).toHaveCSS("transition-property", property);
  }
  // 两个方向都应经过中间位置；使用轨道内坐标排除页面滚动的影响。
  const moving = tracks.map(({ group, axis }) => group.evaluate(async (track, axis) => {
    const indicator = track.querySelector('[data-slot="indicator"]')!;
    const position = () => indicator.getBoundingClientRect()[axis] - track.getBoundingClientRect()[axis];
    const start = position();
    const end = track.querySelector('[data-selected="false"]')!.getBoundingClientRect()[axis] - track.getBoundingClientRect()[axis];
    for (let frame = 0; frame < 120; frame++) {
      await new Promise(requestAnimationFrame);
      const current = position();
      if (current < start - 1 && current > end + 1) return true;
    }
    return false;
  }, axis));
  await small.click();
  expect(await Promise.all(moving)).toEqual([true, true]);
  await expectAligned("小号");

  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const { group } of tracks) {
    await expect(group.locator('[data-slot="indicator"]')).toHaveCSS("transition-property", "none");
  }
  await choices.getByRole("button", { name: "大号" }).click();
  await expectAligned("大号");
});
