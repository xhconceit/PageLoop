import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Radio } from "./radio";
import { Textarea } from "./textarea";

function EditableForm() {
  const [text, setText] = useState("初始");
  const [note, setNote] = useState("内容");
  const [count, setCount] = useState("1");
  const [checked, setChecked] = useState(false);
  const [mode, setMode] = useState("a");
  return (
    <form aria-label="设置">
      <Input
        name="text"
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        aria-label="标题"
      />
      <Textarea
        name="note"
        value={note}
        onChange={(event) => setNote(event.currentTarget.value)}
        aria-label="备注"
      />
      <Checkbox
        name="checked"
        checked={checked}
        onChange={(event) => setChecked(event.currentTarget.checked)}
        aria-label="全选"
      />
      <Radio
        name="mode"
        checked={mode === "a"}
        value="a"
        onChange={(event) => setMode(event.currentTarget.value)}
        aria-label="甲"
      />
      <Radio
        name="mode"
        checked={mode === "b"}
        value="b"
        onChange={(event) => setMode(event.currentTarget.value)}
        aria-label="乙"
      />
      <Input
        name="count"
        type="number"
        value={count}
        onChange={(event) => setCount(event.currentTarget.value)}
        aria-label="数量"
      />
    </form>
  );
}

describe("表单重置", () => {
  it("重置时受控字段仍提交当前编辑值，包括仍有焦点的数字输入框", async () => {
    const user = userEvent.setup();
    render(<EditableForm />);
    await user.type(screen.getByRole("textbox", { name: "标题" }), "新");
    await user.type(screen.getByRole("textbox", { name: "备注" }), "新");
    await user.click(screen.getByRole("checkbox", { name: "全选" }));
    await user.click(screen.getByRole("radio", { name: "乙" }));
    await user.type(screen.getByRole("spinbutton"), "2");
    const form = screen.getByRole<HTMLFormElement>("form", { name: "设置" });
    form.reset();
    expect(Object.fromEntries(new FormData(form))).toEqual({
      text: "初始新",
      note: "内容新",
      checked: "on",
      mode: "b",
      count: "12",
    });
  });
});
