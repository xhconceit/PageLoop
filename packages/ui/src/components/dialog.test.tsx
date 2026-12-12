import { render, screen } from "@testing-library/react";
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

describe("Dialog", () => {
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
