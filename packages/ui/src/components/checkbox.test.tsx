import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./checkbox";
import { Radio } from "./radio";

describe("Checkbox", () => {
  it("函数 ref 第一次收到复选框时就能读取部分选中状态", () => {
    const read = vi.fn();
    render(
      <Checkbox
        aria-label="全选"
        indeterminate
        ref={(input) => {
          if (input) {
            read(input.indeterminate);
          }
        }}
      />,
    );
    expect(read).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("重置表单时，受控勾选和单选仍提交当前值，非受控勾选恢复默认", async () => {
    const user = userEvent.setup();
    const choose = vi.fn();
    const form = (selected: boolean) => (
      <form aria-label="偏好">
        <Checkbox name="remember" checked={selected} onChange={choose} aria-label="记住" />
        <Checkbox name="hints" defaultChecked aria-label="提示" />
        <Radio name="mode" value="a" checked={!selected} onChange={choose} aria-label="甲" />
        <Radio name="mode" value="b" checked={selected} onChange={choose} aria-label="乙" />
        <button type="reset">重置</button>
      </form>
    );
    const { rerender } = render(form(false));
    await user.click(screen.getByRole("checkbox", { name: "提示" }));
    rerender(form(true));
    await user.click(screen.getByRole("button", { name: "重置" }));
    const submitted = new FormData(screen.getByRole<HTMLFormElement>("form", { name: "偏好" }));
    expect(submitted.has("remember")).toBe(true);
    expect(submitted.get("mode")).toBe("b");
    expect(submitted.has("hints")).toBe(true);
    expect(choose).not.toHaveBeenCalled();
  });

  it("受控 indeterminate 在调用方未更新 prop 前点击仍保持部分选中状态", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <Checkbox aria-label="全选" checked={false} indeterminate onChange={onChange} />,
    );
    const checkbox = screen.getByRole<HTMLInputElement>("checkbox", { name: "全选" });
    expect(checkbox.indeterminate).toBe(true);

    await user.click(checkbox);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(checkbox.indeterminate).toBe(true);

    rerender(<Checkbox aria-label="全选" checked indeterminate={false} onChange={onChange} />);
    expect(checkbox.indeterminate).toBe(false);
    expect(checkbox).toBeChecked();
  });

  it("支持对象 ref 与函数 ref 转发至底层复选框元素", () => {
    const objectRef = createRef<HTMLInputElement>();
    let callbackNode: HTMLInputElement | null = null;

    const { unmount } = render(
      <>
        <Checkbox aria-label="对象引用" ref={objectRef} />
        <Checkbox
          aria-label="函数引用"
          ref={(node) => {
            callbackNode = node;
          }}
        />
      </>,
    );

    expect(objectRef.current).toBe(screen.getByRole("checkbox", { name: "对象引用" }));
    expect(callbackNode).toBe(screen.getByRole("checkbox", { name: "函数引用" }));

    unmount();
    expect(objectRef.current).toBeNull();
    expect(callbackNode).toBeNull();
  });
});
