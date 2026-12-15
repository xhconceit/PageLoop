import { Segment, Segments } from "@pageloop/ui/components/segments";
import { Tabs, TabsList, TabsTrigger } from "@pageloop/ui/components/tabs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

describe("Segments", () => {
  it("单击受控标签时只请求一次切换，调用方拒绝后可用键盘再次请求", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(
      <Tabs value="日" onValueChange={select}>
        <TabsList aria-label="周期">
          <TabsTrigger value="日">日</TabsTrigger>
          <TabsTrigger value="周">周</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    const week = screen.getByRole("tab", { name: "周" });
    await user.click(week);
    expect(week).toHaveFocus();
    expect(select).toHaveBeenCalledExactlyOnceWith("周");
    expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName("日");
    select.mockClear();
    await user.keyboard("{Enter}");
    expect(select).toHaveBeenCalledExactlyOnceWith("周");
  });

  it("整组标签禁用时，鼠标和键盘都不会切换到其他标签", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(
      <Tabs defaultValue="日" aria-disabled onValueChange={select}>
        <TabsList aria-label="周期">
          <TabsTrigger value="日">日</TabsTrigger>
          <TabsTrigger value="周">周</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    await user.click(screen.getByRole("tab", { name: "周" }));
    await user.keyboard("{ArrowRight}");
    expect(select).not.toHaveBeenCalled();
    expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName("日");
  });

  it("TabsList 禁用时也拦截以链接作为子元素的标签操作", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(
      <Tabs defaultValue="日" onValueChange={select}>
        <TabsList aria-label="周期" aria-disabled>
          <TabsTrigger value="日">日</TabsTrigger>
          <TabsTrigger value="周" asChild>
            <a href="#week">周</a>
          </TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    await user.click(screen.getByRole("tab", { name: "周" }));
    expect(select).not.toHaveBeenCalled();
    expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName("日");
  });

  it("TabsTrigger 复用带禁用状态的子元素时，点击和方向键都不能切换到禁用项", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(
      <Tabs defaultValue="日" onValueChange={select}>
        <TabsList aria-label="周期">
          <TabsTrigger value="日">日</TabsTrigger>
          <TabsTrigger value="周" asChild>
            <button type="button" aria-disabled>
              周
            </button>
          </TabsTrigger>
          <TabsTrigger value="月">月</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    await user.click(screen.getByRole("tab", { name: "周" }));
    expect(select).not.toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: "日" }));
    await user.keyboard("{ArrowRight}");
    expect(await screen.findByRole("tab", { name: "月", selected: true })).toHaveFocus();
    expect(select).toHaveBeenCalledExactlyOnceWith("月");
  });

  it("标签页把 aria-disabled 项排除在点击和方向键切换之外", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(
      <Tabs defaultValue="日" onValueChange={select}>
        <TabsList aria-label="周期">
          <TabsTrigger value="日">日</TabsTrigger>
          <TabsTrigger value="周" aria-disabled>
            周
          </TabsTrigger>
          <TabsTrigger value="月">月</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    await user.click(screen.getByRole("tab", { name: "周" }));
    expect(select).not.toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: "日" }));
    await user.keyboard("{ArrowRight}");
    expect(await screen.findByRole("tab", { name: "月", selected: true })).toHaveFocus();
    expect(select).toHaveBeenCalledExactlyOnceWith("月");
  });

  it("Segments 的 asChild 容器禁用时，组内的分段项也无法操作", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(
      <Segments defaultValue="日" onValueChange={select} asChild>
        <div aria-disabled="true">
          <Segment value="日">日</Segment>
          <Segment value="周">周</Segment>
        </div>
      </Segments>,
    );
    await user.click(screen.getByRole("button", { name: "周" }));
    expect(select).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { pressed: true })).toHaveAccessibleName("日");
  });

  it("禁用分段的子链接不能通过点击或键盘激活", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    const visit = vi.fn();
    render(
      <Segments defaultValue="日" onValueChange={select}>
        <Segment value="日">日</Segment>
        <Segment value="周" asChild disabled>
          <a href="#week">周</a>
        </Segment>
        <Segment value="月" aria-disabled onClick={visit}>
          月
        </Segment>
      </Segments>,
    );

    const week = screen.getByRole("link", { name: "周" });
    week.addEventListener("click", visit);
    await user.click(week);
    expect(visit).not.toHaveBeenCalled();
    expect(week).not.toHaveAttribute("href");
    const month = screen.getByRole("button", { name: "月" });
    await user.click(month);
    expect(month).toHaveFocus();
    await user.keyboard("{Enter}{ }");
    expect(visit).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { pressed: true })).toHaveAccessibleName("日");
  });

  it("默认使用 solid、md 与 pill", () => {
    const markup = renderToStaticMarkup(
      <Segments defaultValue="日" role="group" aria-label="周期">
        <Segment value="日">日</Segment>
        <Segment value="周">周</Segment>
      </Segments>,
    );
    expect(markup).toContain('data-variant="solid"');
    expect(markup).toContain('data-size="md"');
    expect(markup).toContain('data-shape="pill"');
    expect(markup).toContain("rounded-full");
    expect(markup).toContain("text-xs");
  });

  it("支持独立组合 variant、size 与 shape", () => {
    const markup = renderToStaticMarkup(
      <Segments
        variant="elevated"
        size="sm"
        shape="rect"
        defaultValue="画笔"
        role="group"
        aria-label="工具"
      >
        <Segment value="画笔">画笔</Segment>
        <Segment value="橡皮">橡皮</Segment>
      </Segments>,
    );
    expect(markup).toContain('data-variant="elevated"');
    expect(markup).toContain('data-size="sm"');
    expect(markup).toContain('data-shape="rect"');
    expect(markup).toContain("rounded-md");
    expect(markup).toContain("rounded-sm");
    expect(markup).toContain("text-xxs");
    expect(markup).not.toContain("rounded-full");
  });

  it("TabsList 透传 variant、size 与 shape 到 Segments", () => {
    const markup = renderToStaticMarkup(
      <Tabs defaultValue="练习" orientation="vertical">
        <TabsList variant="outline" size="sm" shape="rect" aria-label="侧栏">
          <TabsTrigger value="练习">练习</TabsTrigger>
          <TabsTrigger value="笔记">笔记</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(markup).toContain('data-slot="tabs-list"');
    expect(markup).toContain('data-variant="outline"');
    expect(markup).toContain('data-size="sm"');
    expect(markup).toContain('data-shape="rect"');
    expect(markup).toContain("text-xxs");
    expect(markup).toContain("rounded-sm");
  });

  it("仅在激活其他可用项且未调用 preventDefault 时触发 onValueChange", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    const { rerender } = render(
      <Segments defaultValue="日" onValueChange={onValueChange} role="group" aria-label="周期">
        <Segment value="日">日</Segment>
        <Segment value="周">周</Segment>
        <Segment
          value="月"
          onClick={(event) => {
            event.preventDefault();
          }}
        >
          月
        </Segment>
        <Segment value="年" disabled>
          年
        </Segment>
      </Segments>,
    );

    await user.click(screen.getByRole("button", { name: "日" }));
    await user.click(screen.getByRole("button", { name: "月" }));
    await user.click(screen.getByRole("button", { name: "年" }));
    expect(onValueChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "周" }));
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith("周");

    rerender(
      <Segments
        disabled
        defaultValue="日"
        onValueChange={onValueChange}
        role="group"
        aria-label="周期"
      >
        <Segment value="日">日</Segment>
        <Segment value="周">周</Segment>
      </Segments>,
    );
    const day = screen.getByRole("button", { name: "日", pressed: false });
    await user.click(day);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(day).toBeDisabled();
    expect(screen.getByRole("button", { pressed: true })).toHaveAccessibleName("周");
  });
});
