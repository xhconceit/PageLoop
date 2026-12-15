import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Select } from "./select";

function ControlledColor({ onChoose }: { onChoose: (value: string) => void }) {
  const [color, setColor] = useState("red");
  return (
    <form aria-label="调色">
      <Select
        name="color"
        aria-label="颜色"
        value={color}
        onChange={(event) => {
          const next = event.currentTarget.value;
          onChoose(next);
          setColor(next === "green" ? "blue" : next);
        }}
      >
        <option value="red">红色</option>
        <option value="gray" disabled>
          灰色
        </option>
        <option value="green">绿色</option>
        <option value="blue">蓝色</option>
      </Select>
    </form>
  );
}

describe("Select", () => {
  it("受控值缺失时，后备项与禁用项同值仍选中可提交的后备项", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const ref = createRef<HTMLSelectElement>();
    render(
      <form aria-label="调色">
        <Select ref={ref} name="color" aria-label="颜色" value="blue" onChange={onChange}>
          <optgroup label="未开放" disabled>
            <option value="red">未开放的红色</option>
          </optgroup>
          <option value="red">红色</option>
          <option value="green">绿色</option>
        </Select>
      </form>,
    );
    const form = screen.getByRole<HTMLFormElement>("form", { name: "调色" });
    const trigger = screen.getByRole("combobox", { name: "颜色" });
    expect(trigger).toHaveTextContent(/^红色$/);
    expect(ref.current?.selectedIndex).toBe(1);
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "绿色" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveTextContent(/^红色$/);
    expect(ref.current?.selectedIndex).toBe(1);
    expect(new FormData(form).get("color")).toBe("red");
    // 自动填充等操作直接从原生字段发出变更，也应按同一规则回滚。
    const field = ref.current;
    if (!field) {
      throw new Error("未获得原生选择器");
    }
    await user.selectOptions(field, "green");
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(field.selectedIndex).toBe(1);
    expect(new FormData(form).get("color")).toBe("red");
  });

  it("受控值没有匹配项且只剩下禁用分组时不提交分组内的值", () => {
    const ref = createRef<HTMLSelectElement>();
    render(
      <form aria-label="设置">
        <Select ref={ref} aria-label="颜色" name="color" value="blue" onChange={() => {}}>
          <optgroup label="未开放" disabled>
            <option value="green">绿色</option>
          </optgroup>
        </Select>
      </form>,
    );
    const form = screen.getByRole<HTMLFormElement>("form", { name: "设置" });
    expect(screen.getByRole("combobox", { name: "颜色" })).not.toHaveTextContent("绿色");
    expect(ref.current?.selectedIndex).toBe(-1);
    expect(new FormData(form).has("color")).toBe(false);
  });

  it("受控选项被移除后跳过禁用分组，展示和提交同一个可用选项", async () => {
    const onChange = vi.fn();
    const field = (showCurrent: boolean) => (
      <form aria-label="调色">
        <Select aria-label="颜色" name="color" value="blue" onChange={onChange}>
          <optgroup label="未开放" disabled>
            <option value="green">绿色</option>
          </optgroup>
          <option value="red">红色</option>
          {showCurrent ? <option value="blue">蓝色</option> : null}
        </Select>
      </form>
    );
    const { rerender } = render(field(true));
    const trigger = screen.getByRole("combobox", { name: "颜色" });
    const form = screen.getByRole<HTMLFormElement>("form", { name: "调色" });
    expect(trigger).toHaveTextContent("蓝色");
    rerender(field(false));
    await waitFor(() => expect(trigger).toHaveTextContent("红色"));
    expect(new FormData(form).get("color")).toBe("red");
    rerender(field(true));
    await waitFor(() => expect(trigger).toHaveTextContent("蓝色"));
    expect(new FormData(form).get("color")).toBe("blue");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("隐藏选择器时同步关闭弹出的菜单，恢复显示后不丢失先前的选择", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const view = (hidden: boolean) => (
      <Select aria-label="主题" hidden={hidden} onChange={onChange}>
        <option value="light">浅色</option>
        <option value="dark">深色</option>
      </Select>
    );
    const { rerender } = render(view(false));
    await user.tab();
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "深色" })).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledTimes(1);
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "浅色" })).toHaveFocus());
    rerender(view(true));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledTimes(1);
    rerender(view(false));
    expect(screen.getByRole("combobox", { name: "主题" })).toHaveTextContent("深色");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("表单重置后立即更换所属表单，触发器仍反映已重置的非受控值", async () => {
    const user = userEvent.setup();
    const fields = (owner: string) => (
      <>
        <form id="first" aria-label="原设置" />
        <form id="second" aria-label="新设置" />
        <Select name="theme" form={owner} aria-label="主题" defaultValue="light">
          <option value="light">浅色</option>
          <option value="dark">深色</option>
        </Select>
      </>
    );
    const { rerender } = render(fields("first"));
    const trigger = screen.getByRole("combobox", { name: "主题" });
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "深色" }));
    expect(trigger).toHaveTextContent("深色");
    screen.getByRole<HTMLFormElement>("form", { name: "原设置" }).reset();
    rerender(fields("second"));
    const form = screen.getByRole<HTMLFormElement>("form", { name: "新设置" });
    expect(new FormData(form).get("theme")).toBe("light");
    await waitFor(() => expect(trigger).toHaveTextContent("浅色"));
  });

  it("aria-disabled 同时禁用菜单和表单字段，重新启用后能用键盘选择", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const view = (disabled: boolean) => (
      <form aria-label="主题设置">
        <Select name="theme" aria-label="主题" aria-disabled={disabled} onChange={onChange}>
          <option value="light">浅色</option>
          <option value="dark">深色</option>
        </Select>
        <Select name="styles" multiple aria-label="样式" aria-disabled="true" defaultValue={["a"]}>
          <option value="a">高亮</option>
        </Select>
        <button type="button">下一步</button>
      </form>
    );
    const { rerender } = render(view(true));
    const trigger = screen.getByRole("combobox", { name: "主题" });
    const form = screen.getByRole<HTMLFormElement>("form", { name: "主题设置" });
    await user.click(trigger);
    expect(screen.queryByRole("listbox", { name: "" })).not.toBeInTheDocument();
    expect(trigger).toBeDisabled();
    expect(screen.getByRole("listbox", { name: "样式" })).toBeDisabled();
    expect(Array.from(new FormData(form))).toEqual([]);
    await user.tab();
    expect(screen.getByRole("button", { name: "下一步" })).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();

    rerender(view(false));
    await user.tab({ shift: true });
    expect(screen.getByRole("combobox", { name: "主题" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "深色" })).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(new FormData(form).get("theme")).toBe("dark");
  });

  it("菜单展开期间禁用控件会关闭菜单，按 Enter 不会更改选中值", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const view = (disabled: boolean) => (
      <Select aria-label="主题" disabled={disabled} onChange={onChange}>
        <option value="light">浅色</option>
        <option value="dark">深色</option>
      </Select>
    );
    const { rerender } = render(view(false));
    const trigger = screen.getByRole("combobox", { name: "主题" });
    await user.click(trigger);
    await waitFor(() => expect(screen.getByRole("option", { name: "深色" })).toHaveFocus());
    rerender(view(true));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(onChange).not.toHaveBeenCalled();
    const disabledTrigger = screen.getByRole("combobox", { name: "主题" });
    expect(disabledTrigger).toHaveTextContent("浅色");
    expect(disabledTrigger).toBeDisabled();
    rerender(view(false));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("Tab 进出选择器时，焦点和键盘回调来自可见触发器", async () => {
    const user = userEvent.setup();
    const received = vi.fn();
    render(
      <>
        <Select
          aria-label="主题"
          onFocus={(event) => received("focus", event.currentTarget)}
          onKeyDown={(event) => {
            received(event.key, event.currentTarget);
            if (event.key === "ArrowDown") {
              event.preventDefault();
            }
          }}
          onBlur={(event) => received("blur", event.currentTarget)}
        >
          <option value="light">浅色</option>
          <option value="dark">深色</option>
        </Select>
        <button type="button">下一步</button>
      </>,
    );
    const trigger = screen.getByRole("combobox", { name: "主题" });

    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole("button", { name: "下一步" })).toHaveFocus();
    expect(received.mock.calls).toEqual([
      ["focus", trigger],
      ["ArrowDown", trigger],
      ["Tab", trigger],
      ["blur", trigger],
    ]);
  });

  it("更换 form 后仅新表单可重置非受控选项，显示与提交值一致", async () => {
    const user = userEvent.setup();
    const fields = (owner: string) => (
      <>
        <form id="first" aria-label="旧设置">
          <button type="reset">重置旧设置</button>
        </form>
        <form id="second" aria-label="新设置">
          <button type="reset">重置新设置</button>
        </form>
        <Select name="theme" form={owner} aria-label="主题" defaultValue="light">
          <option value="light">浅色</option>
          <option value="dark">深色</option>
        </Select>
      </>
    );
    const { rerender } = render(fields("first"));
    const trigger = screen.getByRole("combobox", { name: "主题" });
    const form = screen.getByRole<HTMLFormElement>("form", { name: "新设置" });

    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "深色" }));
    rerender(fields("second"));
    await user.click(screen.getByRole("button", { name: "重置旧设置" }));
    expect(trigger).toHaveTextContent("深色");
    expect(new FormData(form).get("theme")).toBe("dark");

    await user.click(screen.getByRole("button", { name: "重置新设置" }));
    expect(new FormData(form).get("theme")).toBe("light");
    await waitFor(() => expect(trigger).toHaveTextContent("浅色"));
  });

  it("键盘跳过禁用项，取消不通知，确认只通知一次并提交调用方转换后的值", async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    render(<ControlledColor onChoose={onChoose} />);
    const form = screen.getByRole<HTMLFormElement>("form", { name: "调色" });
    const trigger = screen.getByRole("combobox", { name: "颜色" });

    await user.tab();
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "绿色" })).toHaveFocus());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(onChoose).not.toHaveBeenCalled();
    expect(trigger).toHaveTextContent("红色");
    expect(new FormData(form).get("color")).toBe("red");

    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "绿色" })).toHaveFocus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("green");
    expect(trigger).toHaveTextContent("蓝色");
    expect(new FormData(form).get("color")).toBe("blue");

    act(() => form.reset());
    expect(new FormData(form).get("color")).toBe("blue");
    expect(trigger).toHaveTextContent("蓝色");
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  it("重置后立即提交时，原生列表仍使用当前受控值", () => {
    render(
      <form aria-label="阅读设置">
        <Select name="size" aria-label="字号" size={2} value="large" onChange={() => {}}>
          <option value="small">小</option>
          <option value="large">大</option>
        </Select>
        <Select name="marks" aria-label="标记" multiple value={["a", "b"]} onChange={() => {}}>
          <option value="a">高亮</option>
          <option value="b">下划线</option>
        </Select>
      </form>,
    );
    const form = screen.getByRole<HTMLFormElement>("form", { name: "阅读设置" });

    act(() => form.reset());
    const data = new FormData(form);
    expect(data.get("size")).toBe("large");
    expect(data.getAll("marks")).toEqual(["a", "b"]);
  });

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
