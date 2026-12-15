import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./dialog";
import { Select } from "./select";

describe("Dialog", () => {
  it("弹窗内按 Escape 先取消下拉选择并恢复焦点，再次按键才关闭弹窗", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Dialog>
        <DialogTrigger>打开设置</DialogTrigger>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>设置</DialogTitle>
          <Select aria-label="配色" onChange={onChange}>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
          </Select>
        </DialogContent>
      </Dialog>,
    );
    const open = screen.getByRole("button", { name: "打开设置" });
    await user.tab();
    await user.keyboard("{Enter}");
    const trigger = screen.getByRole("combobox", { name: "配色" });
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "深色" })).toHaveFocus());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveTextContent("浅色");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(open).toHaveFocus());
  });

  it("禁用的弹窗操作不会通过键盘或子链接触发", async () => {
    const user = userEvent.setup();
    const example = (disabled: boolean) => (
      <Dialog>
        <DialogTrigger aria-disabled={disabled}>编辑</DialogTrigger>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>资料</DialogTitle>
          <DialogClose disabled asChild>
            <a href="#library">返回</a>
          </DialogClose>
        </DialogContent>
      </Dialog>
    );
    const { rerender } = render(example(true));
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(example(false));
    await user.click(screen.getByRole("button", { name: "编辑" }));
    await user.click(screen.getByRole("link", { name: "返回" }));
    expect(screen.getByRole("dialog", { name: "资料" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("通过组合按钮打开默认弹窗，关联标题和描述，点击关闭后移除弹窗", async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button>打开</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>提示</DialogTitle>
          <DialogDescription>更改已保存。</DialogDescription>
          <DialogClose asChild>
            <Button>关闭</Button>
          </DialogClose>
        </DialogContent>
      </Dialog>,
    );
    const trigger = screen.getByRole("button", { name: "打开" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "提示" });
    expect(dialog).toHaveAccessibleDescription("更改已保存。");
    expect(dialog).toHaveAttribute("data-size", "md");
    await user.click(screen.getByRole("button", { name: "关闭" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("受控模式下只通知关闭请求，直到调用方更新 open", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const content = (
      <DialogContent size="sm" aria-describedby={undefined}>
        <DialogTitle>编辑</DialogTitle>
        <DialogClose>取消</DialogClose>
      </DialogContent>
    );
    const { rerender } = render(
      <Dialog open onOpenChange={onOpenChange}>
        {content}
      </Dialog>,
    );
    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.getByRole("dialog", { name: "编辑" })).toHaveAttribute("data-size", "sm");
    rerender(
      <Dialog open={false} onOpenChange={onOpenChange}>
        {content}
      </Dialog>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("初始打开后可阻止 Esc 和外部点击，仍可显式关闭", async () => {
    const user = userEvent.setup();
    render(
      <Dialog defaultOpen>
        <DialogContent
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <DialogTitle>编辑</DialogTitle>
          <DialogClose>取消</DialogClose>
        </DialogContent>
      </Dialog>,
    );
    await user.keyboard("{Escape}");
    const dialog = screen.getByRole("dialog");
    const overlay = dialog.parentElement;
    if (!overlay) {
      throw new Error("未找到弹窗遮罩");
    }
    await user.click(overlay);
    expect(dialog).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(dialog).not.toBeInTheDocument();
  });
});
