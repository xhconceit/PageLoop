import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentProps, createRef } from "react";
import TextareaAutosize from "react-textarea-autosize";
import { describe, expect, it, vi } from "vitest";
import { Textarea } from "./textarea";

vi.mock("react-textarea-autosize", async (importOriginal) => {
  const { default: Autosize } = await importOriginal<typeof import("react-textarea-autosize")>();
  return { default: vi.fn((props: ComponentProps<typeof Autosize>) => <Autosize {...props} />) };
});

describe("Textarea", () => {
  it("切换高度模式和卸载时分别执行函数 ref 返回的清理函数", () => {
    const detachNative = vi.fn();
    const detachAuto = vi.fn();
    const { rerender, unmount } = render(
      <Textarea aria-label="备注" ref={(node) => (node ? detachNative : undefined)} />,
    );
    rerender(
      <Textarea aria-label="备注" minRows={2} ref={(node) => (node ? detachAuto : undefined)} />,
    );
    expect(detachNative).toHaveBeenCalledTimes(1);
    expect(detachAuto).not.toHaveBeenCalled();
    unmount();
    expect(detachAuto).toHaveBeenCalledTimes(1);
  });

  it("默认模式与自适应模式均支持编辑，并正确转发对象 ref 与函数 ref", async () => {
    const user = userEvent.setup();
    const nativeRef = createRef<HTMLTextAreaElement>();
    let autosizeNode: HTMLTextAreaElement | null = null;

    const { unmount } = render(
      <>
        <Textarea aria-label="普通备注" rows={4} ref={nativeRef} />
        <Textarea
          aria-label="自适应备注"
          minRows={0}
          maxRows={-2}
          ref={(node) => {
            autosizeNode = node;
          }}
        />
      </>,
    );

    const nativeField = screen.getByRole("textbox", { name: "普通备注" });
    const autosizeField = screen.getByRole("textbox", { name: "自适应备注" });
    expect(nativeField).toHaveAttribute("rows", "4");
    expect(nativeRef.current).toBe(nativeField);
    expect(autosizeNode).toBe(autosizeField);

    await user.type(nativeField, "普通备注内容");
    expect(nativeField).toHaveValue("普通备注内容");
    await user.type(autosizeField, "第一行\n第二行");
    expect(autosizeField).toHaveValue("第一行\n第二行");

    unmount();
    expect(nativeRef.current).toBeNull();
    expect(autosizeNode).toBeNull();
  });

  it.each([
    { props: { rows: 3, maxRows: 5 }, min: 3, max: 5 },
    { props: { rows: 8, maxRows: 4 }, min: 4, max: 4 },
    { props: { minRows: 5.8, maxRows: 2.2 }, min: 5, max: 5 },
    { props: { minRows: 2.8, maxRows: 6.8 }, min: 2, max: 6 },
    { props: { minRows: 0, maxRows: -2 }, min: 1, max: undefined },
    { props: { rows: 3, minRows: Infinity, maxRows: NaN }, min: 3, max: undefined },
  ])("输入 $props 时，自适应控件收到行数下限 $min 和上限 $max", ({ props, min, max }) => {
    const autosize = vi.mocked(TextareaAutosize);
    autosize.mockClear();
    render(<Textarea {...props} aria-label="答案" />);

    const limits = autosize.mock.lastCall?.[0];
    expect(limits?.minRows).toBe(min);
    expect(limits?.maxRows).toBe(max);
  });
});
