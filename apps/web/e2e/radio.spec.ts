import { expect, test } from "@playwright/test";

test("排序必选、方向键切换和禁用在同一组单选框中生效", async ({ page }) => {
  await page.goto("/");
  const order = page.getByRole("group", { name: "排序方式（必选）" });
  const byName = order.getByRole("radio", { name: "按名称" });
  const byDate = order.getByRole("radio", { name: "按修改时间" });

  const hint = order.getByText("请选择排序方式。");
  const hintHeight = () => hint.evaluate((el) => el.getBoundingClientRect().height);
  await expect(byName).toHaveAccessibleDescription("请选择排序方式。");
  const initialHeight = await hintHeight();
  expect(initialHeight).toBeGreaterThan(0);
  await order.getByText("按名称", { exact: true }).click();
  await expect(byName).toBeChecked();
  await expect(byName).toHaveAccessibleDescription("");
  await expect(hint).toBeHidden();
  expect(await hintHeight()).toBe(initialHeight);

  await byName.press("ArrowDown");
  await expect(byDate).toBeChecked();
  await expect(byDate).toHaveCSS("outline-style", "solid");
  await byDate.click();
  await expect(byDate).toBeChecked();
  await expect(byDate).toBeFocused();
  await expect(byDate).toHaveCSS("outline-style", "none");
  await page.keyboard.press("ArrowDown");
  await expect(byName).toBeChecked();
  await expect(byName).toHaveCSS("outline-style", "solid");
  await expect(order.getByRole("radio", { name: "手动排序" })).toBeDisabled();
  const table = page.getByRole("table", { name: "Radio 单选框" });
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows.first().getByRole("columnheader")).toHaveText(["Radio.disabled", "fieldset.disabled"]);
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(["none (preview)", "some"]);
  const [preview, partial, disabled] = await table.getByRole("cell").all();
  await expect(preview.locator("input:disabled")).toHaveCount(0);
  await expect(preview.locator("input:checked")).toHaveCount(1);
  await expect(partial.getByRole("radio", { disabled: true })).toHaveCount(1);
  await expect(disabled.getByRole("radio", { disabled: true })).toHaveCount(3);
  await expect(disabled.getByRole("radio", { name: "按名称" })).toBeChecked();
  await expect(disabled.getByRole("radio", { name: "按修改时间" })).not.toBeChecked();
});
