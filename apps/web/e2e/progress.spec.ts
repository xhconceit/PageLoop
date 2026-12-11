import { expect, test } from "@playwright/test";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`进度表在 ${reducedMotion} 下直接展示三种进度和两种读数样式`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/components#progress-title");
    const section = page.getByRole("region", { name: "Progress 进度条" });
    const table = section.getByRole("table", { name: "进度条读数" });
    const headerRows = table.locator("thead").getByRole("row");
    await expect(headerRows.first().getByRole("columnheader")).toHaveText([
      "value",
      "showPercentage",
    ]);
    await expect(headerRows.last().getByRole("columnheader")).toHaveText(["true", "false"]);
    await expect(table.getByRole("progressbar")).toHaveCount(6);
    await expect(section.getByRole("button")).toHaveCount(0);

    for (const [name, value] of [
      ["未开始", 0],
      ["进行中", 3],
      ["已完成", 5],
    ] as const) {
      const row = table
        .getByRole("row")
        .filter({ has: page.getByRole("rowheader", { name: String(value), exact: true }) });
      for (const showPercentage of [true, false]) {
        const label = showPercentage ? "显示百分比" : "隐藏百分比";
        const progress = row.getByRole("progressbar", { name: `${name}（${label}）` });
        await expect(progress).toHaveAttribute("aria-valuenow", String(value));
        await expect(progress).toHaveAttribute("aria-valuemax", "5");
        await expect(progress).toHaveText(showPercentage ? `${value * 20}%` : "");
        const indicator = progress.locator('[data-slot="progress-indicator"]');
        await expect(indicator).toHaveCSS(
          "transition-property",
          reducedMotion === "reduce" ? "none" : "width",
        );
        await expect
          .poll(() =>
            indicator.evaluate((element) => {
              const parent = element.parentElement;
              if (!parent) {
                throw new Error("progress indicator 缺少父级轨道元素");
              }
              return element.getBoundingClientRect().width / parent.getBoundingClientRect().width;
            }),
          )
          .toBeCloseTo(value / 5, 2);
      }
    }
  });
}
