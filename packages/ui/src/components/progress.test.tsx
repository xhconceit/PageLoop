import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Progress } from "./progress";

describe("Progress", () => {
  it("默认以 100 为上限并显示四舍五入后的整数百分比，showPercentage 为 false 时隐藏读数", () => {
    const { rerender } = render(<Progress value={1} max={3} aria-label="章节进度" />);
    const bar = screen.getByRole("progressbar", { name: "章节进度" });
    expect(bar).toHaveAttribute("aria-valuenow", "1");
    expect(bar).toHaveAttribute("aria-valuemax", "3");
    expect(bar).toHaveTextContent("33%");

    rerender(<Progress value={2} max={3} aria-label="章节进度" />);
    expect(screen.getByRole("progressbar", { name: "章节进度" })).toHaveTextContent("67%");

    rerender(<Progress value={42} showPercentage={false} aria-label="章节进度" />);
    const hiddenLabelBar = screen.getByRole("progressbar", { name: "章节进度" });
    expect(hiddenLabelBar).toHaveAttribute("aria-valuenow", "42");
    expect(hiddenLabelBar).toHaveAttribute("aria-valuemax", "100");
    expect(hiddenLabelBar).toHaveTextContent("");
  });

  it("value 越界或非有限时钳制在 [0, max]，max 非正数或非有限时回退为 100", () => {
    const { rerender } = render(<Progress value={-15} max={50} aria-label="学习进度" />);
    const bar = screen.getByRole("progressbar", { name: "学习进度" });
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "50");
    expect(bar).toHaveTextContent("0%");

    rerender(<Progress value={80} max={50} aria-label="学习进度" />);
    expect(bar).toHaveAttribute("aria-valuenow", "50");
    expect(bar).toHaveTextContent("100%");

    rerender(<Progress value={Number.NaN} max={0} aria-label="学习进度" />);
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveTextContent("0%");

    rerender(<Progress value={25} max={Number.POSITIVE_INFINITY} aria-label="学习进度" />);
    expect(bar).toHaveAttribute("aria-valuenow", "25");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveTextContent("25%");
  });
});
