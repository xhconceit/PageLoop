import { expect, test } from "@playwright/test";

for (const [position, direction, reverse] of [
  ["left", "左", "右"],
  ["right", "右", "左"],
] as const) {
  test(`向${direction}收起后仅反向按钮占满胶囊，点击可恢复`, async ({ page }) => {
    await page.goto("/#expander-title");
    const table = page.getByRole("table", { name: "分栏视图状态" });
    const controls = table.getByRole("group", { name: "分栏显隐控件 第 1 行", exact: true });
    const headers = table.getByRole("rowheader");
    const buttons = controls.getByRole("button");
    const left = controls.getByRole("button", { name: "向左收起" });
    const right = controls.getByRole("button", { name: "向右收起" });
    const [capsule, top, bottom] = await Promise.all([
      controls.boundingBox(), left.boundingBox(), right.boundingBox(),
    ]);
    if (!capsule || !top || !bottom) throw new Error("中间位置应显示胶囊和两个按钮");
    expect(bottom.y).toBeGreaterThan(top.y + top.height);
    const reverseIcon = controls.getByRole("button", { name: `向${reverse}收起` }).locator("svg");
    const reverseArrow = await reverseIcon.innerHTML();
    await controls.getByRole("button", { name: `向${direction}收起` }).click();

    await expect(buttons).toHaveCount(1);
    const restore = controls.getByRole("button", { name: `向${reverse}恢复双栏` });
    await expect(restore).toBeVisible();
    await expect(restore).toHaveCSS("transition-duration", "0.42s");
    await expect(restore).toHaveCSS("transition-timing-function", /^linear\(/);
    expect(await restore.locator("svg").innerHTML()).toBe(reverseArrow);
    const passedIntermediate = await restore.evaluate(async (button, startHeight) => {
      for (let frame = 0; frame < 60; frame++) {
        await new Promise(requestAnimationFrame);
        const height = button.getBoundingClientRect().height;
        if (height > startHeight + 1 && height < 66 - 1) return true;
      }
      return false;
    }, top.height);
    expect(passedIntermediate).toBe(true);
    await expect.poll(async () => (await controls.boundingBox())?.width ?? 0).toBeCloseTo(38);
    await expect.poll(async () => (await controls.boundingBox())?.height ?? 0).toBeCloseTo(76);
    const [singleCapsule, singleButton] = await Promise.all([controls.boundingBox(), restore.boundingBox()]);
    if (!singleCapsule || !singleButton) throw new Error("收起后应显示胶囊和恢复按钮");
    expect(singleCapsule.width).toBeGreaterThan(capsule.width);
    expect(singleCapsule.height).toBeGreaterThan(capsule.height);
    expect(singleButton.width).toBeGreaterThan(top.width);
    expect(singleButton.height).toBeCloseTo(singleCapsule.height - 10);
    if (position === "left") {
      await expect(headers).toHaveText(["left", "right"]);
      await expect(headers.first()).toHaveJSProperty("rowSpan", 2);
    } else {
      await expect(headers).toHaveText(["right", "left", "right"]);
    }
    await restore.click();
    await expect(buttons).toHaveCount(2);
    await expect.poll(async () => (await controls.boundingBox())?.width ?? 0).toBeCloseTo(capsule.width);
    await expect.poll(async () => (await controls.boundingBox())?.height ?? 0).toBeCloseTo(capsule.height);
    await expect(headers).toHaveText(["center", "left", "right"]);
    await expect(headers.first()).toHaveJSProperty("rowSpan", 1);
  });
}

test("用键盘向两侧收起和恢复时，焦点始终留在可操作按钮上", async ({ page }) => {
  await page.goto("/#expander-title");
  await page.getByRole("button", { name: "深色模式" }).click();
  const controls = page.getByRole("group", { name: "分栏显隐控件 第 1 行", exact: true });
  await controls.getByRole("button", { name: "向左收起" }).focus();
  await page.keyboard.press("Tab");
  await expect(controls.getByRole("button", { name: "向右收起" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(controls.getByRole("button", { name: "向左恢复双栏" })).toBeFocused();
  await expect(controls.locator("button:focus-visible")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Space");
  await expect(controls.getByRole("button")).toHaveCount(2);
  await expect(controls.locator("button:focus")).toHaveCount(1);

  await controls.getByRole("button", { name: "向左收起" }).press("Space");
  await expect(controls.getByRole("button", { name: "向右恢复双栏" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(controls.getByRole("button")).toHaveCount(2);
  await expect(controls.locator("button:focus")).toHaveCount(1);
});

test("窄屏示例表按三个位置各展示一个可操作的控件", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#expander-title");
  const section = page.getByRole("region", { name: "Expander 分栏显隐控件" });
  const table = section.getByRole("table", { name: "分栏视图状态" });
  await expect(table.getByRole("columnheader")).toHaveText(["position", "示例"]);
  await expect(table.getByRole("rowheader")).toHaveText(["center", "left", "right"]);
  await expect(table.getByRole("img")).toHaveCount(0);
  await expect(table.locator("[inert]")).toHaveCount(0);
  for (const [index, position] of ["center", "left", "right"].entries()) {
    const row = table.locator("tbody tr").nth(index);
    const cell = row.getByRole("cell");
    const controls = cell.getByRole("group", { name: `分栏显隐控件 第 ${index + 1} 行`, exact: true });
    await expect(controls).toHaveCount(1);
    await expect(cell).toHaveText("");
    await expect(cell.locator("section, video")).toHaveCount(0);
    await expect(row.getByRole("button")).toHaveCount(position === "center" ? 2 : 1);
  }
  const controls = table.getByRole("group", { name: "分栏显隐控件 第 1 行", exact: true });
  await expect(controls).toBeInViewport();
  await expect(controls.getByRole("button", { name: "向右收起" })).toHaveCSS("transition-property", "none");
  await controls.getByRole("button", { name: "向右收起" }).click();
  await controls.getByRole("button", { name: "向左恢复双栏" }).click();
  await expect(controls.getByRole("button")).toHaveCount(2);

  // left 行可以恢复双栏，position 列同步更新。
  const leftRow = table.locator("tbody tr").nth(1);
  await leftRow.getByRole("button", { name: "向右恢复双栏" }).click();
  await expect(leftRow.getByRole("button")).toHaveCount(2);
  await expect(table.getByRole("rowheader")).toHaveText(["center", "right"]);
  await expect(table.getByRole("rowheader").first()).toHaveJSProperty("rowSpan", 2);
});
