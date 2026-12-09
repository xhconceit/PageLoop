import { expect, test } from "@playwright/test";
import { expectIndicatorAligned } from "./expect-indicator-aligned";

test("分段选择和表格中 18 种外观、方向与禁用组合都可以直接切换", async ({ page }) => {
  await page.goto("/#segments-title");
  const section = page.getByRole("region", { name: "Segments 分段控件" });
  await expect(section.getByRole("heading", { level: 2 })).toHaveAttribute("id", "segments-title");
  const choices = section.getByRole("group", { name: "时间单位" });
  await expect(choices).toHaveAttribute("data-slot", "segments");
  await expect(choices.locator('button[data-slot="segment"]')).toHaveCount(3);
  await expect(choices.getByRole("button", { name: "日" })).toHaveAttribute("aria-pressed", "true");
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
  const states = ["可用", "部分禁用", "全部禁用"];
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows).toHaveCount(2);
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["variant", "orientation", "子项禁用", "disabled"]);
  await expect(table.getByRole("columnheader", { name: "子项禁用", exact: true })).toHaveAttribute("colspan", "2");
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["none", "some"]);
  await expect(table.locator("tbody")).toHaveCount(3);
  await expect(table.getByRole("img")).toHaveCount(0);
  await expect(table.locator("[inert]")).toHaveCount(0);
  await expect(table.getByRole("group")).toHaveCount(18);

  for (const variant of ["pill", "rail", "toolbar"]) {
    const body = table.locator("tbody").filter({ has: page.getByText(variant, { exact: true }) });
    await expect(body.getByRole("row")).toHaveCount(2);
    for (const [direction, orientation] of [["横排", "horizontal"], ["竖排", "vertical"]]) {
      const row = body.getByRole("row").filter({ has: page.getByRole("rowheader", { name: orientation, exact: true }) });
      for (const [index, state] of states.entries()) {
        const group = row.getByRole("cell").nth(index).getByRole("group", { name: `${variant} ${direction} ${state}`, exact: true });
        await expect(group).toHaveAttribute("data-variant", variant);
        await expect(group).toHaveAttribute("data-orientation", orientation);
        const buttons = group.getByRole("button");
        const labels = await buttons.allTextContents();
        const disabled = state === "全部禁用" ? labels : state === "部分禁用" ? [labels[1]] : [];
        await expect(group.locator("button:disabled")).toHaveText(disabled);
        await expect(group.locator('[aria-pressed="true"]')).toHaveText(state === "全部禁用" ? [] : [labels[0]]);
        if (state === "全部禁用") {
          await expect(group).toHaveAttribute("data-disabled", "");
          await expect(group).toHaveAttribute("aria-disabled", "true");
          continue;
        }
        await expect(group).not.toHaveAttribute("data-disabled");

        // 可用项可以用鼠标切换，禁用项保持不可点。
        const target = buttons.nth(state === "部分禁用" ? 2 : 1);
        await target.click();
        await expect(target).toHaveAttribute("aria-pressed", "true");
        await expect(group.locator('[aria-pressed="true"]')).toHaveCount(1);
        if (state === "部分禁用") {
          await expect(buttons.nth(1)).toBeDisabled();
          await expect(buttons.nth(1)).toHaveAttribute("aria-pressed", "false");
        }
      }
    }
  }

  // 用键盘切换表格里的一组。
  const keyboardGroup = table.getByRole("group", { name: "rail 竖排 可用", exact: true });
  await keyboardGroup.getByRole("button", { name: "布局" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(keyboardGroup.getByRole("button", { name: "字体" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(keyboardGroup.getByRole("button", { pressed: true })).toHaveAccessibleName("字体");
});

test("竖排分段滑块在切换时经过中间位置并对齐，减少动态效果时直接就位", async ({ page }) => {
  await page.goto("/#segments-title");
  const table = page.getByRole("table", { name: "Segments 分段控件" });
  const group = table.getByRole("group", { name: "pill 竖排 可用", exact: true });
  const indicator = group.locator('[data-slot="indicator"]');
  const first = group.getByRole("button", { name: "日" });
  const last = group.getByRole("button", { name: "月" });
  await expect(indicator).toHaveAttribute("aria-hidden", "true");
  await expect(indicator).toHaveAttribute("data-orientation", "vertical");
  await expect(indicator).toHaveCSS("transition-property", "transform, height");
  await expectIndicatorAligned(indicator, first);

  const moving = group.evaluate(async (track) => {
    const pill = track.querySelector('[data-slot="indicator"]')!;
    const position = () => pill.getBoundingClientRect().top - track.getBoundingClientRect().top;
    const start = position();
    const end = track.querySelectorAll("button")[2].getBoundingClientRect().top - track.getBoundingClientRect().top;
    for (let frame = 0; frame < 120; frame++) {
      await new Promise(requestAnimationFrame);
      const current = position();
      if (current > start + 1 && current < end - 1) return true;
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
