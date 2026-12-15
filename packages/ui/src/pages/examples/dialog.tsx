import { useId, useRef, useState } from "react";
import { Button } from "../../components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../../components/dialog";
import { Input } from "../../components/input";
import { type PropRow, PropsTable } from "./shared/props-table";

const children: PropRow = {
  name: "children",
  type: "ReactNode",
  required: "是",
  description: "子元素或文字",
};
const className: PropRow = {
  name: "className",
  type: "string",
  required: "否",
  description: "补充或覆盖当前元素的样式",
};
const asChild: PropRow = {
  name: "asChild",
  type: "boolean",
  required: "否",
  defaultValue: "false",
  description: "将属性和行为传给唯一的子元素",
};
const actionProps: PropRow[] = [
  children,
  asChild,
  {
    name: "disabled",
    type: "boolean",
    required: "否",
    defaultValue: "false",
    description: "禁用操作，阻止子链接跳转。aria-disabled 也会阻止切换弹窗",
  },
  { name: "aria-label", type: "string", required: "按需", description: "为纯图标按钮提供可读名称" },
  className,
];

const groups = [
  {
    key: "Dialog",
    rows: [
      children,
      { name: "open", type: "boolean", required: "否", description: "由调用方控制开关" },
      {
        name: "defaultOpen",
        type: "boolean",
        required: "否",
        defaultValue: "false",
        description: "非受控时的初始开关，不能与 open 同时使用",
      },
      {
        name: "onOpenChange",
        type: "(open: boolean) => void",
        required: "受控时必填",
        description: "请求打开或关闭时通知调用方",
      },
    ],
  },
  { key: "DialogTrigger", rows: actionProps },
  {
    key: "DialogContent",
    rows: [
      children,
      {
        name: "size",
        type: '"sm" | "md"',
        required: "否",
        defaultValue: "md",
        description: "最大宽度分别为 448px 和 512px",
      },
      {
        name: "aria-describedby",
        type: "string | undefined",
        required: "否",
        defaultValue: "关联描述",
        description: "省略 DialogDescription 时显式传入 undefined",
      },
      {
        name: "onEscapeKeyDown",
        type: "(event: KeyboardEvent) => void",
        required: "否",
        defaultValue: "关闭",
        description: "可用 preventDefault() 拦截 Esc",
      },
      {
        name: "onPointerDownOutside",
        type: "(event: PointerDownOutsideEvent) => void",
        required: "否",
        defaultValue: "关闭",
        description: "可用 preventDefault() 拦截外部按下",
      },
      {
        name: "onOpenAutoFocus",
        type: "(event: Event) => void",
        required: "否",
        defaultValue: "自动聚焦",
        description: "打开时调整初始焦点",
      },
      {
        name: "onCloseAutoFocus",
        type: "(event: Event) => void",
        required: "否",
        defaultValue: "返回触发器",
        description: "关闭时调整焦点去向",
      },
      className,
    ],
  },
  { key: "DialogHeader", rows: [children, className] },
  { key: "DialogTitle", rows: [children, asChild, className] },
  { key: "DialogDescription", rows: [children, asChild, className] },
  { key: "DialogFooter", rows: [children, className] },
  { key: "DialogClose", rows: actionProps },
];

function RenameForm({
  initialName,
  onSave,
}: {
  initialName: string;
  onSave: (name: string) => void;
}) {
  const [draft, setDraft] = useState(initialName);
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const value = draft.trim();
  const invalid = !value;
  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (invalid) {
          input.current?.focus();
          return;
        }
        onSave(value);
      }}
    >
      <div className="text-xs">
        <label className="grid gap-2">
          名称
          <Input
            ref={input}
            name="name"
            required
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
          />
        </label>
        <p id={errorId} className={invalid ? "text-error mt-1" : "invisible mt-1"}>
          请至少输入一个非空白字符。
        </p>
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            取消
          </Button>
        </DialogClose>
        <Button type="submit">保存</Button>
      </DialogFooter>
    </form>
  );
}

function RenameExample() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("阅读笔记");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="secondary">
          重命名
        </Button>
      </DialogTrigger>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>重命名</DialogTitle>
          <DialogDescription>输入新名称，取消将保留原名称。</DialogDescription>
        </DialogHeader>
        <RenameForm
          initialName={name}
          onSave={(value) => {
            setName(value);
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

export function DialogExamples() {
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button type="button">打开弹窗</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>使用提示</DialogTitle>
              <DialogDescription>按 Esc 或点击弹窗外部即可关闭。</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button">知道了</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <RenameExample />
        <Dialog>
          <DialogTrigger disabled asChild>
            <Button type="button" variant="secondary">
              已禁用
            </Button>
          </DialogTrigger>
        </Dialog>
      </div>
      <PropsTable
        label="Dialog Props"
        groups={groups}
        note="Dialog 固定使用模态模式。DialogHeader 和 DialogFooter 透传 div 属性，其余子组件透传对应的 Radix Dialog 属性。DialogContent 内置传送门与遮罩，不开放 asChild 和 forceMount。每个弹窗都应包含 DialogTitle。"
      />
    </>
  );
}
