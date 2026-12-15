import { useState } from "react";
import { Checkbox } from "../../components/checkbox";
import { type PropRow, PropsTable } from "./shared/props-table";

const items = ["教材", "练习", "笔记"] as const;

const checkboxProps: readonly PropRow[] = [
  {
    name: "indeterminate",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: (
      <>
        控制部分选中横线状态（同步原生 DOM <code>indeterminate</code> 属性，常用于全选框）
      </>
    ),
  },
  {
    name: "checked",
    type: "boolean",
    required: "否",
    description: "受控模式下是否勾选。重置表单时保留当前值",
  },
  {
    name: "defaultChecked",
    type: "boolean",
    required: "否",
    description: "非受控模式下初始是否勾选，不能与 checked 同时使用",
  },
  {
    name: "onChange",
    type: "ChangeEventHandler<HTMLInputElement>",
    required: "可编辑且受控时必填",
    description: "勾选状态变化时的回调",
  },
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: (
      <>
        设置 disabled 或 aria-disabled 后，浏览器会跳过该多选框的聚焦和提交。可用{" "}
        <code>&lt;fieldset disabled&gt;</code> 整组禁用
      </>
    ),
  },
  {
    name: "name",
    type: "string",
    required: "否",
    description: "表单提交时同组多选项共用的字段名",
  },
  {
    name: "value",
    type: "string | number",
    required: "否",
    description: "表单提交时该选项对应的值",
  },
  {
    name: "required",
    type: "boolean",
    required: "否",
    defaultValue: <code>false</code>,
    description: "原生必填校验标记",
  },
  {
    name: "aria-invalid",
    type: 'boolean | "true" | "false"',
    required: "否",
    description: "标记校验失败状态，触发错误边框样式",
  },
  {
    name: "aria-describedby",
    type: "string",
    required: "否",
    description: "关联错误提示或辅助说明元素的 ID",
  },
  {
    name: "ref",
    type: "Ref<HTMLInputElement>",
    required: "否",
    description: (
      <>
        获取底层 <code>&lt;input type="checkbox"&gt;</code> 元素引用
      </>
    ),
  },
  {
    name: "className",
    type: "string",
    required: "否",
    description: "附加到多选框控件的样式类名",
  },
];

export function CheckboxExamples() {
  const [selected, setSelected] = useState<readonly string[]>([items[0]]);
  const allChecked = selected.length === items.length;
  const indeterminate = selected.length > 0 && !allChecked;

  function toggleAll() {
    setSelected(allChecked ? [] : [...items]);
  }

  function toggleItem(item: string) {
    setSelected((current) =>
      current.includes(item) ? current.filter((value) => value !== item) : [...current, item],
    );
  }

  return (
    <section aria-labelledby="checkbox-title" className="mb-8">
      <h2 id="checkbox-title" className="text-lg">
        Checkbox 多选框
      </h2>
      <div className="mt-3 flex flex-wrap items-start gap-8 text-xs">
        <div className="flex flex-col gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
            <Checkbox checked={allChecked} indeterminate={indeterminate} onChange={toggleAll} />
            全选
          </label>
          <div className="flex flex-col gap-1.5 ps-5">
            {items.map((item) => (
              <label key={item} className="inline-flex cursor-pointer items-center gap-2">
                <Checkbox
                  name="study-items"
                  value={item}
                  checked={selected.includes(item)}
                  onChange={() => toggleItem(item)}
                />
                {item}
              </label>
            ))}
          </div>
        </div>
        <div className="text-muted-foreground flex flex-col gap-1.5">
          <span className="mb-0.5">禁用</span>
          <label className="inline-flex cursor-not-allowed items-center gap-2">
            <Checkbox disabled />
            未选（禁用）
          </label>
          <label className="inline-flex cursor-not-allowed items-center gap-2">
            <Checkbox defaultChecked disabled />
            已选（禁用）
          </label>
        </div>
      </div>
      <PropsTable
        label="Checkbox Props"
        rows={checkboxProps}
        note={
          <>
            其余原生 <code>&lt;input&gt;</code> 属性透传至复选框元素。
          </>
        }
      />
    </section>
  );
}
