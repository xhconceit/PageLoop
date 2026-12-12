import { expect, test } from "@playwright/test";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`进度表在 ${reducedMotion} 下对照两档尺寸、三种进度和两种读数样式`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/components#progress-title");
    const section = page.getByRole("region", { name: "Progress 进度条" });
    const table = section.getByRole("table", { name: "进度条读数" });
    const headerRows = table.locator("thead").getByRole("row");
    await expect(headerRows.first().getByRole("columnheader")).toHaveText([
      "value",
      "showPercentage",
      "size",
    ]);
    await expect(headerRows.last().getByRole("columnheader")).toHaveText(["sm", "md"]);
    await expect(table.getByRole("progressbar")).toHaveCount(12);
    await expect(section.getByRole("button")).toHaveCount(0);

    const transition = reducedMotion === "reduce" ? "none" : "width";
    for (const [name, value] of [
      ["未开始", 0],
      ["进行中", 3],
      ["已完成", 5],
    ] as const) {
      for (const showPercentage of [true, false]) {
        const label = showPercentage ? "显示百分比" : "隐藏百分比";
        for (const size of ["小号", "默认"]) {
          const progress = table.getByRole("progressbar", { name: `${size}${name}（${label}）` });
          await expect(progress).toHaveAttribute("aria-valuenow", String(value));
          await expect(progress).toHaveAttribute("aria-valuemax", "5");
          await expect(progress).toHaveText(showPercentage ? `${value * 20}%` : "");
          const indicator = progress.locator('[data-slot="progress-indicator"]');
          await expect(indicator).toHaveCSS("transition-property", transition);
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
    }
  });
}

test("默认尺寸与小号尺寸分别设置轨道、间隔和百分比字号", async ({ page }) => {
  await page.goto("/components#progress-title");
  for (const [label, size, width, height, gap, fontSize] of [
    ["默认", "md", "110px", "6px", "8px", "11.5px"],
    ["小号", "sm", "38px", "3px", "10px", "13px"],
  ] as const) {
    const progress = page.getByRole("progressbar", { name: `${label}进行中（显示百分比）` });
    await expect(progress).toHaveAttribute("data-size", size);
    await expect(progress).toHaveCSS("column-gap", gap);
    const track = progress.locator('[data-slot="progress-track"]');
    await expect(track).toHaveCSS("width", width);
    await expect(track).toHaveCSS("height", height);
    const percentage = progress.getByText("60%");
    await expect(percentage).toHaveCSS("font-size", fontSize);
    await expect(percentage).toHaveCSS("font-weight", "400");
  }
});
