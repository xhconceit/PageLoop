import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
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
