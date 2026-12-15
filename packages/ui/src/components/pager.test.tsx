import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pager } from "./pager";

describe("Pager", () => {
  it("禁用整组后保留可翻页按钮的焦点，但点击和回车均不能翻页", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    const { rerender } = render(
      <Pager page={1} total={3} aria-disabled="true" onPageChange={onPageChange} />,
    );
    const next = screen.getByRole("button", { name: "下一页" });
    expect(screen.getByRole("button", { name: "上一页" })).toBeDisabled();
    await user.tab();
    expect(next).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.click(next);
    expect(onPageChange).not.toHaveBeenCalled();
    rerender(<Pager page={1} total={3} aria-disabled="false" onPageChange={onPageChange} />);
    await user.keyboard("{Enter}");
    expect(onPageChange).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("首页禁用上一页，末页禁用下一页，点击触发 onPageChange", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();

    const { rerender } = render(<Pager page={1} total={5} onPageChange={onPageChange} />);
    expect(screen.getByRole("status")).toHaveTextContent("1 / 5 页");
    expect(screen.getByRole("button", { name: "上一页" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "下一页" }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    rerender(<Pager page={5} total={5} onPageChange={onPageChange} />);
    expect(screen.getByRole("button", { name: "下一页" })).toBeDisabled();
  });

  it("total 为非正数、小数或非有限数值时展示空状态并禁用两侧按钮", () => {
    const { rerender } = render(
      <Pager page={1} total={-3} labels={{ empty: "暂无题目" }} onPageChange={() => {}} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("暂无题目");
    expect(screen.getByRole("button", { name: "上一页" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "下一页" })).toBeDisabled();

    rerender(<Pager page={1} total={2.5} onPageChange={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("暂无页码");
    expect(screen.getByRole("button", { name: "上一页" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "下一页" })).toBeDisabled();

    rerender(<Pager page={1} total={Number.NaN} onPageChange={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("暂无页码");
  });

  it("page 越界、为小数或 NaN 时自动截断并钳制到有效区间，翻页回调基于钳制后的页码计算", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();

    const { rerender } = render(<Pager page={-2} total={5} onPageChange={onPageChange} />);
    expect(screen.getByRole("status")).toHaveTextContent("1 / 5 页");
    expect(screen.getByRole("button", { name: "上一页" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "下一页" }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);

    rerender(<Pager page={99} total={5} onPageChange={onPageChange} />);
    expect(screen.getByRole("status")).toHaveTextContent("5 / 5 页");
    expect(screen.getByRole("button", { name: "下一页" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "上一页" }));
    expect(onPageChange).toHaveBeenLastCalledWith(4);

    rerender(<Pager page={2.9} total={5} onPageChange={onPageChange} />);
    expect(screen.getByRole("status")).toHaveTextContent("2 / 5 页");
    await user.click(screen.getByRole("button", { name: "下一页" }));
    expect(onPageChange).toHaveBeenLastCalledWith(3);

    rerender(<Pager page={Number.NaN} total={5} onPageChange={onPageChange} />);
    expect(screen.getByRole("status")).toHaveTextContent("1 / 5 页");
  });
});

function Book({ change }: { change: (page: number) => void }) {
  const [page, setPage] = useState(2);
  return (
    <Pager
      repeatOnHold
      page={page}
      total={5}
      onPageChange={(target) => {
        change(target);
        setPage(target);
      }}
    />
  );
}

describe("按住翻页", () => {
  const pointer = { pointerId: 3, pointerType: "touch", isPrimary: true, button: 0 };
  const next = () => screen.getByRole("button", { name: "下一页" });
  const previous = () => screen.getByRole("button", { name: "上一页" });
  const advance = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("短按只翻一次，按住按当前页递增，松开不补翻且不吞掉下一次键盘激活", () => {
    const change = vi.fn();
    render(<Book change={change} />, { reactStrictMode: true });
    fireEvent.pointerDown(previous(), pointer);
    advance(100);
    expect(change).not.toHaveBeenCalled();
    fireEvent.pointerUp(previous(), pointer);
    fireEvent.click(previous(), { detail: 1 });
    fireEvent.pointerDown(next(), pointer);
    advance(450);
    advance(160);
    expect(change.mock.calls).toEqual([[1], [2], [3]]);
    fireEvent.pointerUp(next(), pointer);
    fireEvent.click(next(), { detail: 1 });
    advance(1000);
    expect(screen.getByRole("status")).toHaveTextContent("3 / 5 页");
    fireEvent.click(next(), { detail: 0 });
    expect(change.mock.calls).toEqual([[1], [2], [3], [4]]);
  });

  it("到达首页后不再发送请求，改向翻页不会唤醒旧任务", () => {
    const change = vi.fn();
    render(<Book change={change} />);
    fireEvent.pointerDown(previous(), pointer);
    advance(450);
    expect(previous()).toBeDisabled();
    fireEvent.click(next());
    advance(1500);
    expect(change.mock.calls).toEqual([[1], [2]]);
  });

  it("默认和整组禁用时不连翻，按住时禁用或卸载会立即结束", () => {
    const onPageChange = vi.fn();
    const props = { page: 1, total: 3, onPageChange };
    const view = render(<Pager {...props} />);
    fireEvent.pointerDown(next(), pointer);
    advance(1000);
    fireEvent.pointerUp(next(), pointer);
    view.rerender(<Pager {...props} repeatOnHold />);
    fireEvent.pointerDown(next(), pointer);
    advance(100);
    view.rerender(<Pager {...props} repeatOnHold aria-disabled />);
    advance(1000);
    fireEvent.pointerDown(next(), pointer);
    view.rerender(<Pager {...props} repeatOnHold />);
    advance(1000);
    fireEvent.pointerDown(next(), pointer);
    view.unmount();
    advance(1000);
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("非主指针不参与，触摸取消、切换窗口和切到后台都停止翻页", () => {
    const change = vi.fn();
    render(<Book change={change} />);
    fireEvent.pointerDown(next(), { ...pointer, button: 2 });
    advance(1000);
    fireEvent.pointerDown(next(), { ...pointer, isPrimary: false });
    advance(1000);
    fireEvent.pointerDown(next(), pointer);
    fireEvent.pointerCancel(next(), { ...pointer, pointerId: 4 });
    advance(450);
    fireEvent.pointerCancel(next(), pointer);
    advance(1000);
    fireEvent.pointerDown(next(), pointer);
    fireEvent(window, new Event("blur"));
    advance(1000);
    fireEvent.pointerDown(next(), pointer);
    fireEvent(document, new Event("visibilitychange"));
    advance(1000);
    expect(change.mock.calls).toEqual([[3]]);
  });
});
