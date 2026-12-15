import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("aria-disabled 拦截激活键，但仍将 Escape 交给调用方的捕获回调", async () => {
    const user = userEvent.setup();
    const keys: string[] = [];
    render(
      <Button
        aria-disabled
        onKeyDownCapture={(event) => keys.push(`down:${event.key}`)}
        onKeyUpCapture={(event) => keys.push(`up:${event.key}`)}
      >
        确定
      </Button>,
    );
    await user.tab();
    await user.keyboard("{Enter}{ }{Escape}");
    expect(keys).toEqual(["up:Tab", "down:Escape", "up:Escape"]);
  });

  it("默认输出 primary/md/rect 属性，支持鼠标点击和键盘激活", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button type="button" onClick={onClick}>
        保存
      </Button>,
    );

    const button = screen.getByRole("button", { name: "保存" });
    expect(button).toHaveAttribute("data-variant", "primary");
    expect(button).toHaveAttribute("data-size", "md");
    expect(button).toHaveAttribute("data-shape", "rect");

    await user.click(button);
    await user.keyboard("{Enter}{ }");
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("aria-disabled 保持按钮可聚焦，同时拦截点击、中键与回车/空格激活", async () => {
    const user = userEvent.setup();
    const onParentClick = vi.fn();
    const onClick = vi.fn();

    const { container } = render(
      <Button type="button" aria-disabled="true" onClick={onClick}>
        提交
      </Button>,
    );
    container.addEventListener("click", onParentClick);
    container.addEventListener("auxclick", onParentClick);

    const button = screen.getByRole("button", { name: "提交" });
    expect(button).toHaveAttribute("aria-disabled", "true");

    await user.tab();
    expect(button).toHaveFocus();

    await user.keyboard("{Enter}{ }");
    await user.click(button);
    await user.pointer({ keys: "[MouseMiddle]", target: button });

    expect(onClick).not.toHaveBeenCalled();
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("asChild 搭配 disabled 渲染链接时移除 href、设为不可聚焦并阻止激活", async () => {
    const user = userEvent.setup();
    const onParentClick = vi.fn();
    const onLinkClick = vi.fn();

    const { container } = render(
      <Button asChild variant="link" disabled>
        <a href="#details">查看详情</a>
      </Button>,
    );

    const link = screen.getByRole("link", { name: "查看详情" });
    link.addEventListener("click", onLinkClick);
    container.addEventListener("click", onParentClick);
    container.addEventListener("auxclick", onParentClick);

    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
    expect(link).toHaveAttribute("tabindex", "-1");

    await user.tab();
    expect(link).not.toHaveFocus();

    fireEvent.click(link);
    fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    fireEvent.keyDown(link, { key: "Enter" });
    fireEvent.keyUp(link, { key: " " });

    expect(onLinkClick).not.toHaveBeenCalled();
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("asChild 搭配 aria-disabled 渲染链接时保留键盘聚焦能力但拦截激活", async () => {
    const user = userEvent.setup();
    const onLinkClick = vi.fn();

    render(
      <Button asChild variant="link">
        <a href="#details" aria-disabled="true">
          稍后开放
        </a>
      </Button>,
    );

    const link = screen.getByRole("link", { name: "稍后开放" });
    link.addEventListener("click", onLinkClick);

    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
    expect(link).toHaveAttribute("tabindex", "0");

    await user.tab();
    expect(link).toHaveFocus();

    await user.keyboard("{Enter}{ }");
    await user.click(link);
    expect(onLinkClick).not.toHaveBeenCalled();
  });

  it("asChild 搭配 disabled 渲染原生 button 子元素时同步原生 disabled 属性", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button asChild disabled>
        <button type="button" onClick={onClick}>
          下一步
        </button>
      </Button>,
    );

    const button = screen.getByRole("button", { name: "下一步" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
