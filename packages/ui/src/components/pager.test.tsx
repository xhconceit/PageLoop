import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Pager } from "./pager";

afterEach(cleanup);

describe("Pager", () => {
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
});