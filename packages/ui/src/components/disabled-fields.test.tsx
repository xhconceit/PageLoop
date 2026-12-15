import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Radio } from "./radio";
import { Textarea } from "./textarea";

it("aria-disabled 的文本字段禁止编辑和提交，解除后仍可输入", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const form = (disabled: boolean) => (
    <form aria-label="内容">
      <Input
        aria-label="搜索"
        type="search"
        name="query"
        defaultValue="A"
        aria-disabled={disabled}
        onChange={change}
      />
      <Textarea
        aria-label="笔记"
        name="note"
        defaultValue="B"
        aria-disabled={disabled ? "true" : "false"}
        minRows={2}
        onChange={change}
      />
      <Textarea
        aria-label="备注"
        name="memo"
        defaultValue="C"
        aria-disabled={disabled}
        onChange={change}
      />
    </form>
  );
  const { rerender } = render(form(true));
  const query = screen.getByRole("searchbox", { name: "搜索" });
  const note = screen.getByRole("textbox", { name: "笔记" });
  const memo = screen.getByRole("textbox", { name: "备注" });
  await user.type(query, "1");
  await user.type(note, "2");
  await user.type(memo, "3");
  expect(change).not.toHaveBeenCalled();
  const owner = screen.getByRole<HTMLFormElement>("form", { name: "内容" });
  expect(Array.from(new FormData(owner))).toEqual([]);

  rerender(form(false));
  await user.type(query, "1");
  await user.type(note, "2");
  await user.type(memo, "3");
  expect(change).toHaveBeenCalledTimes(3);
  expect(Object.fromEntries(new FormData(owner))).toEqual({ query: "A1", note: "B2", memo: "C3" });
});

it("aria-disabled 的单选框和复选框禁止切换，Tab 跳到可操作选项", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(
    <>
      <Radio aria-label="单选" aria-disabled onChange={change} />
      <Checkbox aria-label="多选" aria-disabled="true" onChange={change} />
      <Checkbox aria-label="可选" aria-disabled="false" />
    </>,
  );
  const single = screen.getByRole("radio", { name: "单选" });
  const multi = screen.getByRole("checkbox", { name: "多选" });
  await user.click(single);
  await user.click(multi);
  expect(change).not.toHaveBeenCalled();
  expect(single).not.toBeChecked();
  expect(multi).not.toBeChecked();
  await user.tab();
  await user.keyboard("{ }");
  expect(screen.getByRole("checkbox", { name: "可选" })).toBeChecked();
});
