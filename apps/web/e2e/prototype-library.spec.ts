import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

for (const width of [1280, 375]) {
  test(`原型资料库在 ${width}px 下将移除教材菜单紧贴更多操作按钮下方并靠右对齐`, async ({
    page,
  }) => {
    // 原型与正式版分开发布，直接加载仓库中的静态文件，无需另启预览服务。
    await page.route("/prototype/**", (route) => {
      const { pathname } = new URL(route.request().url());
      return route.fulfill({
        path: fileURLToPath(new URL(`../../..${pathname}`, import.meta.url)),
      });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/prototype/index.html?preview=1");
    await expect(page.getByRole("heading", { name: "资料库" })).toBeVisible();
    await page.getByRole("button", { name: /界面调试与设备框切换/ }).click();
    await page.getByRole("button", { name: "已有数据" }).click();

    const more = page.getByRole("button", { name: "更多操作" });
    await more.click();
    const remove = page.getByRole("button", { name: "移除教材" });
    await expect(remove).toBeVisible();
    const trigger = await more.boundingBox();
    const popover = page.locator(":popover-open").filter({ has: remove });
    const menu = await popover.boundingBox();
    if (!trigger || !menu) {
      throw new Error("更多操作按钮和移除教材菜单应同时可见");
    }
    expect(menu.y - (trigger.y + trigger.height)).toBeCloseTo(4, 0);
    expect(menu.x + menu.width).toBeCloseTo(trigger.x + trigger.width, 0);

    await page.keyboard.press("ArrowDown");
    await expect(remove).toBeFocused();
    expect(await popover.boundingBox()).toEqual(menu);
  });
}
