import { expect, test } from "@playwright/test";

test("键盘翻至首尾时焦点停在页码，连续回车不会反向翻页", async ({ page }) => {
  await page.goto("/components#pager-title");
  const pager = page.getByRole("navigation", { name: "默认分页" });
  const previous = pager.getByRole("button", { name: "上一页" });
  const next = pager.getByRole("button", { name: "下一页" });
  const status = pager.getByRole("status");
  await next.press("Enter");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("5 / 5 页");
  await expect(status).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("5 / 5 页");
  await page.keyboard.press("Shift+Tab");
  await expect(previous).toBeFocused();
  for (let step = 0; step < 4; step++) {
    await page.keyboard.press("Space");
  }
  await expect(status).toHaveText("1 / 5 页");
  await expect(status).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
});

test("分页器展示默认文案、自定义文案与空状态，鼠标和键盘可翻页并在首尾禁用", async ({ page }) => {
  await page.goto("/components#pager-title");
  const section = page.getByRole("region", { name: "Pager 页码分页器" });
  await expect(section.getByRole("navigation")).toHaveCount(3);

  const pager = section.getByRole("navigation", { name: "默认分页", exact: true });
  const previous = pager.getByRole("button", { name: "上一页" });
  const next = pager.getByRole("button", { name: "下一页" });
  const status = pager.getByRole("status");
  await expect(status).toHaveText("3 / 5 页");
  await previous.press("Space");
  await expect(status).toHaveText("2 / 5 页");
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("3 / 5 页");
  await previous.click();
  await previous.click();
  await expect(status).toHaveText("1 / 5 页");
  await expect(previous).toBeDisabled();
  for (let click = 0; click < 4; click++) {
    await next.click();
  }
  await expect(status).toHaveText("5 / 5 页");
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(next).toBeEnabled();

  const custom = section.getByRole("navigation", { name: "自定义文案分页", exact: true });
  await expect(custom.getByRole("status")).toHaveText("第 1 / 5 项");
  await expect(custom.getByRole("button", { name: "上一项" })).toBeDisabled();
  await custom.getByRole("button", { name: "下一项" }).click();
  await expect(custom.getByRole("status")).toHaveText("第 2 / 5 项");
  await expect(custom.getByRole("button", { name: "上一项" })).toBeEnabled();

  const empty = section.getByRole("navigation", { name: "空状态分页", exact: true });
  await expect(empty.getByRole("status")).toHaveText("暂无页码");
  await expect(empty.getByRole("button", { name: "上一页" })).toBeDisabled();
  await expect(empty.getByRole("button", { name: "下一页" })).toBeDisabled();
});
