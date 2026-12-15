import { Expander } from "@pageloop/ui/components/expander";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

function buttons(markup: string) {
  const container = markup.match(/<button[^>]*>/g) ?? [];
  return container.map((tag) => ({
    label: tag.match(/aria-label="([^"]*)"/)?.[1],
    expanded: tag.match(/aria-expanded="([^"]*)"/)?.[1],
    controls: tag.match(/aria-controls="([^"]*)"/)?.[1],
  }));
}

describe("Expander controls", () => {
  const controls = { left: "reader-panel", right: "practice-panel" };

  it("禁用分栏控件后，按钮仍可聚焦，但点击和空格不能收起栏位", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <Expander collapsed={null} aria-disabled onCollapsedChange={onChange} />,
    );
    const left = screen.getByRole("button", { name: "向左收起" });
    await user.click(left);
    expect(left).toHaveFocus();
    await user.keyboard("{ }");
    expect(onChange).not.toHaveBeenCalled();
    rerender(<Expander collapsed={null} onCollapsedChange={onChange} />);
    await user.keyboard("{ }");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("left");
  });

  it("两栏都显示时，两个收起按钮分别关联左栏和右栏", () => {
    const markup = renderToStaticMarkup(
      <Expander collapsed={null} onCollapsedChange={() => {}} controls={controls} />,
    );
    expect(buttons(markup)).toEqual([
      { label: "向左收起", expanded: "true", controls: "reader-panel" },
      { label: "向右收起", expanded: "true", controls: "practice-panel" },
    ]);
  });

  it("收起一栏后，恢复按钮关联被收起的那一栏", () => {
    const left = renderToStaticMarkup(
      <Expander collapsed="left" onCollapsedChange={() => {}} controls={controls} />,
    );
    const right = renderToStaticMarkup(
      <Expander collapsed="right" onCollapsedChange={() => {}} controls={controls} />,
    );
    expect(buttons(left)).toEqual([
      { label: "向右恢复双栏", expanded: "false", controls: "reader-panel" },
    ]);
    expect(buttons(right)).toEqual([
      { label: "向左恢复双栏", expanded: "false", controls: "practice-panel" },
    ]);
  });

  it("未传 controls 或只传一侧时，缺省的一侧不输出 aria-controls", () => {
    const none = renderToStaticMarkup(<Expander collapsed={null} onCollapsedChange={() => {}} />);
    const partial = renderToStaticMarkup(
      <Expander
        collapsed={null}
        onCollapsedChange={() => {}}
        controls={{ right: "practice-panel" }}
      />,
    );
    expect(buttons(none).map((item) => item.controls)).toEqual([undefined, undefined]);
    expect(buttons(partial).map((item) => item.controls)).toEqual([undefined, "practice-panel"]);
  });
});
