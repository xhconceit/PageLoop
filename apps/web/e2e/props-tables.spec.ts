import { expect, test } from "@playwright/test";

const expectedComponentProps = [
  {
    region: "Expander 分栏显隐控件",
    table: "Expander Props",
    props: ["view", "onViewChange", "firstPane", "secondPane", "aria-label", "className"],
  },
  {
    region: "Segments 分段控件",
    table: "Segments Props",
    props: [
      "Segments.activeSelector", "Segments.variant", "Segments.orientation", "Segments.indicatorSlot",
      "Segments.asChild", "Segments.role", "Segments.aria-label", "Segments.aria-labelledby",
      "Segments.aria-orientation", "Segments.children", "Segments.className",
      "Segment.asChild", "Segment.type", "Segment.disabled", "Segment.aria-pressed",
      "Segment.onClick", "Segment.children", "Segment.className",
    ],
  },
  {
    region: "Tabs 标签页",
    table: "Tabs Props",
    props: [
      "Tabs.defaultValue", "Tabs.value", "Tabs.onValueChange", "Tabs.orientation",
      "Tabs.dir", "Tabs.activationMode", "Tabs.asChild", "Tabs.children", "Tabs.className",
      "TabsList.variant", "TabsList.aria-label", "TabsList.aria-labelledby", "TabsList.loop",
      "TabsList.asChild", "TabsList.children", "TabsList.className",
      "TabsTrigger.value", "TabsTrigger.disabled", "TabsTrigger.asChild",
      "TabsTrigger.children", "TabsTrigger.className",
      "TabsContent.value", "TabsContent.forceMount", "TabsContent.asChild",
      "TabsContent.children", "TabsContent.className",
    ],
  },
  {
    region: "Indicator 选中指示器",
    table: "Indicator Props",
    props: ["activeSelector", "orientation", "className"],
  },
  {
    region: "Pager 页码分页器",
    table: "Pager Props",
    props: ["page", "total", "onPageChange", "labels", "aria-label", "aria-labelledby", "className"],
  },
  {
    region: "Progress 进度条",
    table: "Progress Props",
    props: ["value", "max", "showPercentage", "aria-label", "aria-labelledby", "className"],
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
    region: "Checkbox 多选框",
    table: "Checkbox Props",
    props: [
      "indeterminate", "checked", "defaultChecked", "onChange", "disabled",
      "name", "value", "required", "aria-invalid", "aria-describedby", "ref", "className",
    ],
  },
  {
    region: "Radio 单选框",
    table: "Radio Props",
    props: [
      "name", "value", "checked", "defaultChecked", "onChange", "disabled",
      "required", "aria-invalid", "aria-describedby", "className",
    ],
  },
  {
    region: "Textarea 多行文本域",
    table: "Textarea Props",
    props: [
      "minRows", "maxRows", "rows", "value", "defaultValue", "onChange",
      "placeholder", "readOnly", "disabled", "required", "aria-invalid",
      "aria-describedby", "style", "ref", "className",
    ],
  },
  {
    region: "Select 下拉选择器",
    table: "Select Props",
    props: [
      "children", "multiple", "size", "value", "defaultValue", "onChange",
      "disabled", "required", "form", "dir", "id", "aria-label",
      "aria-labelledby", "aria-invalid", "aria-describedby", "ref", "className",
      "option.disabled",
    ],
  },
  {
    region: "Input 输入框",
    table: "Input Props",
    props: [
      "type", "value", "defaultValue", "onChange", "placeholder", "inputMode",
      "readOnly", "disabled", "hidden", "aria-label", "aria-invalid",
      "aria-describedby", "className",
    ],
  },
  {
    region: "Button 按钮",
    table: "Button Props",
    props: [
      "variant", "size", "shape", "asChild", "type", "disabled",
      "aria-disabled", "aria-pressed", "aria-label", "onClick", "children", "className",
    ],
  },
];

test("每个组件示例分区都通过表格展示完整的 Props 说明", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("main section:has(> h2[id])")).toHaveCount(expectedComponentProps.length);

  for (const { region, table: tableName, props } of expectedComponentProps) {
    const section = page.getByRole("region", { name: region, exact: true });
    const propsTable = section.getByRole("table", { name: tableName, exact: true });
    await expect(propsTable).toBeAttached();
    await expect(propsTable.locator("thead").getByRole("columnheader")).toHaveText([
      "Prop", "类型", "必填", "默认值", "说明",
    ]);
    await expect(propsTable.locator("tbody").getByRole("rowheader")).toHaveText(props);
  }

  await expect(page.getByRole("table", { name: "Segments Props" }).locator("tbody")).toHaveCount(2);
  await expect(page.getByRole("table", { name: "Tabs Props" }).locator("tbody")).toHaveCount(4);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "深色模式" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});
