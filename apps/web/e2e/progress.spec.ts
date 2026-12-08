import { expect, test } from "@playwright/test";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`章节掌握度在 ${reducedMotion} 下更新填充和读数`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/");
    const progress = page.getByRole("progressbar", { name: "章节掌握度" });
    const indicator = progress.locator('[data-slot="progress-indicator"]');
    const fraction = () => indicator.evaluate((element) =>
      element.getBoundingClientRect().width / element.parentElement!.getBoundingClientRect().width);
    await expect.poll(fraction).toBeCloseTo(0.68, 3);

    for (const [name, value] of [["标记为已掌握", 100], ["恢复到 68%", 68]] as const) {
      if (reducedMotion === "no-preference") {
        // 在过渡中点读取实际宽度，避免依赖测试机的帧速率。
        await indicator.evaluate((element) => {
          element.addEventListener("transitionrun", () => {
            const [animation] = element.getAnimations();
            animation.pause();
            animation.currentTime = Number(animation.effect!.getTiming().duration) / 2;
          }, { once: true });
        });
      }

      const button = page.getByRole("button", { name, exact: true });
      if (value === 100) await button.click();
      else await button.press("Enter");
      await expect(progress).toHaveText(`${value}%`);
      await expect(progress).toHaveAttribute("aria-valuenow", String(value));

      if (reducedMotion === "no-preference") {
        await expect.poll(() => indicator.evaluate((element) =>
          element.getAnimations().some((animation) => animation.playState === "paused"))).toBe(true);
        const middle = await fraction();
        expect(middle).toBeGreaterThan(0.68);
        expect(middle).toBeLessThan(1);
        await indicator.evaluate((element) => element.getAnimations().forEach((animation) => animation.finish()));
      } else {
        expect(await indicator.evaluate((element) => element.getAnimations().length)).toBe(0);
      }
      expect(await fraction()).toBeCloseTo(value / 100, 3);
    }
  });
}
