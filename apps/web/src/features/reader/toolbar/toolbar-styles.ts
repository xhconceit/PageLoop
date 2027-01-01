import { cn } from "@pageloop/ui/lib/utils";

// 原生浮层相对视口定位，各菜单共用阅读工具栏的右边缘。
export const popoverStyle = cn(
  "md-plus:right-49/100 md-plus:mr-13 md-plus:group-data-[collapsed=right]/panes:right-10 fixed inset-auto top-24 right-4 m-0",
  "border-control-border bg-background text-foreground max-h-[60dvh] max-w-9/10 overflow-auto overscroll-contain rounded-xl border p-2 shadow-md",
);

export const toolStyle =
  "h-8.5 min-w-8.5 pointer-coarse:h-10 pointer-coarse:min-w-10 border-0 bg-transparent px-2.5 hover:bg-practice-surface has-[+:popover-open]:bg-accent-soft has-[+:popover-open]:text-brand-accent";
