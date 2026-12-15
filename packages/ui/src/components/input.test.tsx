import { Input } from "@pageloop/ui/components/input";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

describe("Input", () => {
  it("隐藏再显示非受控搜索框时，保留已输入的值和表单内容", async () => {
    const user = userEvent.setup();
    const field = (hidden: boolean) => (
      <form aria-label="资料库">
        <Input name="query" type="search" hidden={hidden} aria-label="搜索" />
      </form>
    );
    const { rerender } = render(field(false));
    const form = screen.getByRole<HTMLFormElement>("form", { name: "资料库" });
    await user.type(screen.getByRole("searchbox", { name: "搜索" }), "路由");
    rerender(field(true));
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(new FormData(form).get("query")).toBe("路由");
    rerender(field(false));
    expect(screen.getByRole("searchbox", { name: "搜索" })).toHaveValue("路由");
  });

  it("普通输入框将 className 和 style 直接作用在 input 上", () => {
    const markup = renderToStaticMarkup(
      <Input className="mt-3 w-64" style={{ maxWidth: "12rem" }} aria-label="姓名" />,
    );
    expect(markup).toMatch(/^<input\b/);
    expect(markup).toContain('data-slot="input"');
    expect(markup).toContain("mt-3");
    expect(markup).toContain("w-64");
    expect(markup).not.toContain("w-full");
    expect(markup).toContain("max-width:12rem");
  });

  it("搜索框将 className 和 style 作用在外层容器，避免布局类与图标错位", () => {
    const markup = renderToStaticMarkup(
      <Input type="search" className="mt-3 w-64" style={{ maxWidth: "16rem" }} aria-label="搜索" />,
    );
    const outerTag = markup.match(/^<span[^>]*>/)?.[0] ?? "";
    const innerInputTag = markup.match(/<input[^>]*>/)?.[0] ?? "";

    expect(outerTag).toContain('data-slot="input"');
    expect(outerTag).toContain("mt-3");
    expect(outerTag).toContain("w-64");
    expect(outerTag).not.toContain("w-full");
    expect(outerTag).toContain("max-width:16rem");

    expect(innerInputTag).toContain('type="search"');
    expect(innerInputTag).toContain('aria-label="搜索"');
    expect(innerInputTag).not.toContain("mt-3");
    expect(innerInputTag).not.toContain("w-64");
    expect(innerInputTag).not.toContain("max-width");
  });

  it('搜索框传入 className="hidden" 时隐藏外层容器，hidden 属性直接隐藏 input', () => {
    const byClass = renderToStaticMarkup(
      <Input type="search" className="hidden" aria-label="搜索" />,
    );
    const outerTag = byClass.match(/^<span[^>]*>/)?.[0] ?? "";
    expect(outerTag).toContain("hidden");
    expect(outerTag).not.toMatch(/\bflex\b/);

    const byProp = renderToStaticMarkup(<Input type="search" hidden aria-label="搜索" />);
    expect(byProp).toMatch(/^<span\b[^>]* hidden=""/);
    expect(byProp).toMatch(/<input\b[^>]* hidden=""/);
    expect(byProp).not.toContain("<svg");
  });

  it("点击搜索框外层容器或图标时将焦点转发至内部输入框，禁用时不转发焦点", () => {
    const { container, rerender } = render(<Input type="search" aria-label="搜索关键词" />);
    const searchbox = screen.getByRole("searchbox", { name: "搜索关键词" });
    const wrapper = container.querySelector('[data-slot="input"]');
    const icon = container.querySelector("svg");
    if (!(wrapper instanceof HTMLElement) || !(icon instanceof SVGElement)) {
      throw new Error("缺少搜索框外层容器或搜索图标");
    }

    const downOnIcon = fireEvent.mouseDown(icon);
    expect(downOnIcon).toBe(false);
    expect(searchbox).toHaveFocus();

    searchbox.blur();
    expect(searchbox).not.toHaveFocus();

    const downOnInput = fireEvent.mouseDown(searchbox);
    expect(downOnInput).toBe(true);

    rerender(<Input type="search" disabled aria-label="搜索关键词" />);
    searchbox.blur();
    const downWhenDisabled = fireEvent.mouseDown(wrapper);
    expect(downWhenDisabled).toBe(true);
    expect(searchbox).not.toHaveFocus();
  });
});
