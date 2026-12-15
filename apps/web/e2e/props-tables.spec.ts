import { expect, test } from "@playwright/test";

const expectedComponentProps = [
  {
    region: "Expander 分栏显隐控件",
    table: "Expander Props",
    props: ["collapsed", "onCollapsedChange", "controls", "aria-label", "className"],
  },
  {
    region: "Segments 分段控件",
    table: "Segments Props",
    props: [
      "Segments.value",
      "Segments.defaultValue",
      "Segments.onValueChange",
      "Segments.variant",
      "Segments.size",
      "Segments.shape",
      "Segments.orientation",
      "Segments.disabled",
      "Segments.asChild",
      "Segments.role",
      "Segments.aria-label",
      "Segments.aria-labelledby",
      "Segments.aria-orientation",
      "Segments.children",
      "Segments.className",
      "Segment.asChild",
      "Segment.type",
      "Segment.disabled",
      "Segment.value",
      "Segment.onClick",
      "Segment.children",
      "Segment.className",
    ],
  },
  {
    region: "Tabs 标签页",
    table: "Tabs Props",
    props: [
      "Tabs.defaultValue",
      "Tabs.value",
      "Tabs.onValueChange",
      "Tabs.orientation",
      "Tabs.dir",
      "Tabs.activationMode",
      "Tabs.asChild",
      "Tabs.children",
      "Tabs.className",
      "TabsList.variant",
      "TabsList.size",
      "TabsList.shape",
      "TabsList.aria-label",
      "TabsList.aria-labelledby",
      "TabsList.loop",
      "TabsList.asChild",
      "TabsList.children",
      "TabsList.className",
      "TabsTrigger.value",
      "TabsTrigger.disabled",
      "TabsTrigger.asChild",
      "TabsTrigger.children",
      "TabsTrigger.className",
      "TabsContent.value",
      "TabsContent.forceMount",
      "TabsContent.asChild",
      "TabsContent.children",
      "TabsContent.className",
    ],
  },
  {
    region: "Pager 页码分页器",
    table: "Pager Props",
    props: [
      "page",
      "total",
      "onPageChange",
      "repeatOnHold",
      "labels",
      "aria-label",
      "aria-labelledby",
      "className",
    ],
  },
  {
    region: "Progress 进度条",
    table: "Progress Props",
    props: ["value", "max", "size", "showPercentage", "aria-label", "aria-labelledby", "className"],
  },
  {
    region: "Banner 反馈横幅",
    table: "Banner Props",
    props: ["variant", "children", "role", "className"],
  },
  {
    region: "Badge 徽标",
    table: "Badge Props",
    props: ["children", "variant", "className"],
  },
  {
    region: "Icon 图标",
    table: "Icon Props",
    props: [
      "name",
      "size",
      "strokeWidth",
      "aria-label",
      "aria-labelledby",
      "aria-hidden",
      "className",
    ],
  },
  {
    region: "Checkbox 多选框",
    table: "Checkbox Props",
    props: [
      "indeterminate",
      "checked",
      "defaultChecked",
      "onChange",
      "disabled",
      "name",
      "value",
      "required",
      "aria-invalid",
      "aria-describedby",
      "ref",
      "className",
    ],
  },
  {
    region: "Radio 单选框",
    table: "Radio Props",
    props: [
      "name",
      "value",
      "checked",
      "defaultChecked",
      "onChange",
      "disabled",
      "required",
      "aria-invalid",
      "aria-describedby",
      "className",
    ],
  },
  {
    region: "Textarea 多行文本域",
    table: "Textarea Props",
    props: [
      "minRows",
      "maxRows",
      "rows",
      "value",
      "defaultValue",
      "onChange",
      "placeholder",
      "readOnly",
      "disabled",
      "required",
      "aria-invalid",
      "aria-describedby",
      "style",
      "ref",
      "className",
    ],
  },
  {
    region: "Select 下拉选择器",
    table: "Select Props",
    props: [
      "Select.children",
      "Select.multiple",
      "Select.size",
      "Select.value",
      "Select.defaultValue",
      "Select.onChange",
      "Select.onFocus",
      "Select.onBlur",
      "Select.onKeyDown",
      "Select.disabled",
      "Select.required",
      "Select.name",
      "Select.form",
      "Select.dir",
      "Select.id",
      "Select.aria-label",
      "Select.aria-labelledby",
      "Select.aria-invalid",
      "Select.aria-describedby",
      "Select.ref",
      "Select.className",
      "option.disabled",
    ],
  },
  {
    region: "Input 输入框",
    table: "Input Props",
    props: [
      "type",
      "value",
      "defaultValue",
      "onChange",
      "placeholder",
      "inputMode",
      "readOnly",
      "disabled",
      "hidden",
      "aria-label",
      "aria-invalid",
      "aria-describedby",
      "className",
    ],
  },
  {
    region: "Dialog 弹窗",
    table: "Dialog Props",
    props: [
      "Dialog.children",
      "Dialog.open",
      "Dialog.defaultOpen",
      "Dialog.onOpenChange",
      "DialogTrigger.children",
      "DialogTrigger.asChild",
      "DialogTrigger.disabled",
      "DialogTrigger.aria-label",
      "DialogTrigger.className",
      "DialogContent.children",
      "DialogContent.size",
      "DialogContent.aria-describedby",
      "DialogContent.onEscapeKeyDown",
      "DialogContent.onPointerDownOutside",
      "DialogContent.onOpenAutoFocus",
      "DialogContent.onCloseAutoFocus",
      "DialogContent.className",
      "DialogHeader.children",
      "DialogHeader.className",
      "DialogTitle.children",
      "DialogTitle.asChild",
      "DialogTitle.className",
      "DialogDescription.children",
      "DialogDescription.asChild",
      "DialogDescription.className",
      "DialogFooter.children",
      "DialogFooter.className",
      "DialogClose.children",
      "DialogClose.asChild",
      "DialogClose.disabled",
      "DialogClose.aria-label",
      "DialogClose.className",
    ],
  },
  {
    region: "Button 按钮",
    table: "Button Props",
    props: [
      "variant",
      "size",
      "shape",
      "asChild",
      "type",
      "disabled",
      "aria-disabled",
      "aria-pressed",
      "aria-label",
      "onClick",
      "children",
      "className",
    ],
  },
];

test("每个组件示例分区都通过表格展示完整的 Props 说明", async ({ page }) => {
  await page.goto("/components");

  await expect(page.locator("main section:has(> h2[id])")).toHaveCount(
    expectedComponentProps.length,
  );

  for (const { region, table: tableName, props } of expectedComponentProps) {
    const section = page.getByRole("region", { name: region, exact: true });
    const propsTable = section.getByRole("table", { name: tableName, exact: true });
    await expect(propsTable).toBeAttached();
    await expect(propsTable.locator("thead").getByRole("columnheader")).toHaveText([
      "Prop",
      "类型",
      "必填",
      "默认值",
      "说明",
    ]);
    // 复合组件按子组件分组：组标题显示组件名，Prop 列只写 prop 名，这里拼成「组件.prop」对照。
    const listed = await propsTable.locator("tbody").evaluateAll((bodies) =>
      bodies.flatMap((body) => {
        const group = body.querySelector('th[scope="rowgroup"]')?.textContent?.trim();
        return Array.from(body.querySelectorAll('th[scope="row"]'), (cell) => {
          const name = cell.textContent?.trim();
          return group ? `${group}.${name}` : name;
        });
      }),
    );
    expect(listed).toEqual(props);
    const groupNames = await propsTable.locator('th[scope="rowgroup"]').allTextContents();
    const propNames = await propsTable.locator('th[scope="row"]').allTextContents();
    expect(
      propNames.filter((name) => groupNames.some((group) => name.startsWith(`${group}.`))),
    ).toEqual([]);
  }

  await expect(
    page.getByRole("table", { name: "Segments Props" }).locator('th[scope="rowgroup"]'),
  ).toHaveText(["Segments", "Segment"]);
  await expect(
    page.getByRole("table", { name: "Tabs Props" }).locator('th[scope="rowgroup"]'),
  ).toHaveText(["Tabs", "TabsList", "TabsTrigger", "TabsContent"]);
  await expect(
    page.getByRole("table", { name: "Select Props" }).locator('th[scope="rowgroup"]'),
  ).toHaveText(["Select", "option"]);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "深色模式" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});
