import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./checkbox";

describe("Checkbox", () => {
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
