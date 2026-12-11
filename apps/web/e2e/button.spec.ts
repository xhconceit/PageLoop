import { expect, test } from "@playwright/test";

test("按钮表直接展示四档尺寸、三种形状和各外观的禁用示例，链接可跳回表头", async ({ page }) => {
  await page.goto("/components#button-title");
  const section = page.getByRole("region", { name: "Button 按钮", exact: true });
  const table = section.getByRole("table", { name: "Button 按钮", exact: true });
  const variants = ["primary", "ink", "secondary", "danger", "tool", "link"];
  const shapes = ["rect", "pill", "circle"];
  const sizes = ["xs", "sm", "md", "lg"];
  await expect(section.getByRole("checkbox")).toHaveCount(0);
  await expect(section.locator("output")).toHaveCount(0);
  const headerRows = table.locator("thead").getByRole("row");
  await expect(headerRows).toHaveCount(2);
  await expect(headerRows.first().getByRole("columnheader")).toHaveText([
    "variant",
    "shape",
    "size",
    "disabled",
  ]);
  await expect(
    headerRows.first().getByRole("columnheader", { name: "size", exact: true }),
  ).toHaveAttribute("colspan", String(sizes.length));
  await expect(headerRows.last().getByRole("columnheader")).toHaveText(sizes);
  const bodies = table.locator("tbody");
  await expect(bodies).toHaveCount(variants.length);

  for (const variant of variants) {
    const body = bodies.filter({ has: page.getByText(variant, { exact: true }) });
    const rows = body.getByRole("row");
    await expect(rows).toHaveCount(shapes.length);
    const samples = await rows.evaluateAll((elements) =>
      elements.map((row) =>
        Array.from(row.querySelectorAll<HTMLElement>('[data-slot="button"]'), (item) => ({
          key: [item.dataset.variant, item.dataset.shape, item.dataset.size].join("/"),
          disabled: item.matches(':disabled, [aria-disabled="true"]'),
        })),
      ),
    );
    expect(
      samples.map((row) => row.filter((item) => !item.disabled).map((item) => item.key)),
    ).toEqual(shapes.map((shape) => sizes.map((size) => [variant, shape, size].join("/"))));
    expect(
      samples
        .flat()
        .filter((item) => item.disabled)
        .map((item) => item.key),
    ).toEqual([`${variant}/rect/md`]);

    const buttons = body
      .getByRole("button", { name: /\S/, disabled: false })
      .and(body.locator('button[type="button"]'));
    await expect(buttons).toHaveCount(shapes.length * sizes.length - (variant === "link" ? 1 : 0));
    const lastCells = body.locator("td:last-child");
    const disabledControl =
      variant === "link"
        ? lastCells.getByRole("link", { disabled: true })
        : lastCells.locator("button:disabled");
    await expect(disabledControl).toHaveCount(1);
  }

  const sizeLink = table.getByRole("link", { name: "查看尺寸", exact: true, disabled: false });
  await expect(sizeLink).toHaveAttribute("data-variant", "link");
  await expect(sizeLink).toHaveAttribute("data-shape", "rect");
  await expect(sizeLink).toHaveAttribute("data-size", "md");
  await expect(sizeLink).toHaveAttribute("href", "#sizes");
  await sizeLink.press("Enter");
  await expect(page).toHaveURL(/\/components#sizes$/);
  await expect(table.locator("thead")).toBeInViewport();
});

test("键盘聚焦按钮后点击会收起描边，再用键盘激活会恢复描边", async ({ page }) => {
  await page.goto("/components");
  const toggle = page.getByRole("button", { name: "深色模式" });
  await expect(toggle).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "solid");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "none");

  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(toggle).toHaveCSS("outline-style", "solid");
});
