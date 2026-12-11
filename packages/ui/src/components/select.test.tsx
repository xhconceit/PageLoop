import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { Select } from "./select";

describe("Select", () => {
  it("传入 multiple 或 size > 1 时渲染为可见原生列表框", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Select aria-label="章节多选" multiple defaultValue={["1.1"]}>
        <option value="1.1">1.1 默认路由</option>
        <option value="1.2">1.2 最长前缀匹配</option>
      </Select>,
    );

    const multiList = screen.getByRole<HTMLSelectElement>("listbox", { name: "章节多选" });
    expect(multiList).toHaveAttribute("multiple");
    await user.selectOptions(multiList, ["1.2"]);
    expect(Array.from(multiList.selectedOptions, (opt) => opt.value)).toEqual(["1.1", "1.2"]);

    rerender(
      <Select aria-label="章节列表" size={3} defaultValue="1.2">
        <option value="1.1">1.1 默认路由</option>
        <option value="1.2">1.2 最长前缀匹配</option>
      </Select>,
    );
    const sizedList = screen.getByRole<HTMLSelectElement>("listbox", { name: "章节列表" });
    expect(sizedList).toHaveAttribute("size", "3");
    expect(sizedList).toHaveValue("1.2");
  });

  it("支持 optgroup 分组、过滤隐藏项与当前已选项，无其他选项时提示暂无其他选项", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Select aria-label="路由类型" defaultValue="default">
        <optgroup label="仅含当前项">
          <option value="default">默认路由</option>
        </optgroup>
        <optgroup label="静态与动态">
          <option value="static">静态路由</option>
          <option value="ospf">OSPF</option>
          <option value="secret" hidden>
            隐藏路由
          </option>
        </optgroup>
        <optgroup label="隐藏分组" hidden>
          <option value="rip">RIP</option>
        </optgroup>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "路由类型" });
    expect(trigger).toHaveTextContent("默认路由");

    await user.click(trigger);

    const menu = await screen.findByRole("listbox");
    expect(menu).toHaveTextContent("静态与动态");
    expect(menu).not.toHaveTextContent("仅含当前项");
    expect(menu).not.toHaveTextContent("隐藏分组");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "静态路由",
      "OSPF",
    ]);

    await user.keyboard("{Escape}");

    rerender(
      <Select aria-label="路由类型" defaultValue="only">
        <option value="only">唯一选项</option>
      </Select>,
    );
    await user.click(screen.getByRole("combobox", { name: "路由类型" }));
    expect(await screen.findByRole("listbox")).toHaveTextContent("暂无其他选项");
  });

  it("动态增删或修改 option 时自动同步触发器文案与候选菜单", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Select aria-label="动态章节" defaultValue="a">
        <option value="a">初版标题</option>
        <option value="b">第二项</option>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "动态章节" });
    expect(trigger).toHaveTextContent("初版标题");

    rerender(
      <Select aria-label="动态章节" defaultValue="a">
        <option value="a">修订后标题</option>
        <option value="b">第二项</option>
        <option value="c">新增第三项</option>
      </Select>,
    );
    await waitFor(() => {
      expect(trigger).toHaveTextContent("修订后标题");
    });

    await user.click(trigger);
    await screen.findByRole("listbox");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "第二项",
      "新增第三项",
    ]);

    rerender(
      <Select aria-label="动态章节" defaultValue="a">
        <option value="a">修订后标题</option>
        <option value="b">第二项</option>
      </Select>,
    );
    await waitFor(() => {
      expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["第二项"]);
    });
  });

  it("受控模式下调用方拒绝更新时，触发器和底层 select 回滚至受控值", async () => {
    const user = userEvent.setup();
    const received: string[] = [];
    const selectRef = createRef<HTMLSelectElement>();

    render(
      <Select
        ref={selectRef}
        aria-label="锁定颜色"
        value="red"
        onChange={(event) => {
          received.push(event.currentTarget.value);
        }}
      >
        <option value="red">红色</option>
        <option value="green">绿色</option>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "锁定颜色" });
    expect(trigger).toHaveTextContent("红色");

    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "绿色" }));

    expect(received).toEqual(["green"]);
    expect(selectRef.current?.value).toBe("red");
    expect(trigger).toHaveTextContent("红色");
  });

  it("关联表单触发 reset 后，非受控恢复默认值，受控保留当前受控值", async () => {
    const user = userEvent.setup();
    const uncontrolledRef = createRef<HTMLSelectElement>();
    const controlledRef = createRef<HTMLSelectElement>();

    render(
      <form data-testid="settings-form">
        <Select ref={uncontrolledRef} aria-label="非受控主题" defaultValue="light">
          <option value="light">浅色</option>
          <option value="dark">深色</option>
        </Select>
        <Select ref={controlledRef} aria-label="受控语言" value="zh" onChange={() => {}}>
          <option value="en">English</option>
          <option value="zh">中文</option>
        </Select>
      </form>,
    );

    const uncontrolledTrigger = screen.getByRole("combobox", { name: "非受控主题" });
    const controlledTrigger = screen.getByRole("combobox", { name: "受控语言" });

    await user.click(uncontrolledTrigger);
    await user.click(await screen.findByRole("option", { name: "深色" }));
    expect(uncontrolledTrigger).toHaveTextContent("深色");
    expect(uncontrolledRef.current?.value).toBe("dark");

    const form = screen.getByTestId<HTMLFormElement>("settings-form");
    act(() => {
      form.reset();
    });

    await waitFor(() => {
      expect(uncontrolledTrigger).toHaveTextContent("浅色");
      expect(uncontrolledRef.current?.value).toBe("light");
      expect(controlledTrigger).toHaveTextContent("中文");
      expect(controlledRef.current?.value).toBe("zh");
    });
  });

  it("支持函数 ref 并能将底层 select 的焦点转发至可见触发按钮", () => {
    let selectNode: HTMLSelectElement | null = null;
    const onFocus = vi.fn();

    const { unmount } = render(
      <Select
        aria-label="焦点转发"
        defaultValue="1"
        onFocus={onFocus}
        ref={(node) => {
          selectNode = node;
        }}
      >
        <option value="1">选项一</option>
        <option value="2">选项二</option>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "焦点转发" });
    if (!selectNode) {
      throw new Error("未获取到原生 select 引用");
    }
    const nativeSelect: HTMLSelectElement = selectNode;
    act(() => {
      nativeSelect.focus();
    });
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();

    unmount();
    expect(selectNode).toBeNull();
  });
});
