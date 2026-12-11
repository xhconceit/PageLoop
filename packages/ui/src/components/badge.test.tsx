import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge } from "./badge";

describe("Badge", () => {
  it("默认使用 neutral 外观，并按 variant 输出对应语义属性与透传属性", () => {
    render(
      <>
        <Badge>草稿</Badge>
        <Badge variant="accent">进行中</Badge>
        <Badge variant="success">答对</Badge>
        <Badge variant="error" aria-label="错题标记">
          答错
        </Badge>
      </>,
    );

    expect(screen.getByText("草稿")).toHaveAttribute("data-variant", "neutral");
    expect(screen.getByText("进行中")).toHaveAttribute("data-variant", "accent");
    expect(screen.getByText("答对")).toHaveAttribute("data-variant", "success");
    const errorBadge = screen.getByLabelText("错题标记");
    expect(errorBadge).toHaveAttribute("data-slot", "badge");
    expect(errorBadge).toHaveAttribute("data-variant", "error");
  });
});
