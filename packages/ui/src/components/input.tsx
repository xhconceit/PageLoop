import type { ComponentProps } from "react";
import { Search } from "lucide-react";
import { cn } from "../lib/utils";

const inputStyles = [
  // 单行布局：高度和内边距按主题间距单位计算。
  "w-full min-w-0 h-8.75 px-3 py-0 dark:h-8.25",
  // 两种主题共用输入字号和字重，圆角分别使用中档和小档。
  "rounded-md dark:rounded-sm font-sans text-xs font-normal",
  // 底色、边框与占位文案。
  "border border-control-border bg-background text-foreground placeholder:text-muted-foreground",
  "scheme-light dark:scheme-dark",
  // 聚焦与校验，错误字段在编辑时保留红色轮廓。
  "focus:outline-hidden focus:border-brand-accent focus:ring-3 focus:ring-brand-accent/14",
  "field-invalid:border-error field-invalid:text-error field-invalid:focus:ring-error/14",
  // 只读字段仍可选择文字，禁用字段使用较淡的文字与禁止指针。
  "[&[readonly]]:bg-field-disabled disabled:cursor-not-allowed disabled:bg-field-disabled",
  "disabled:text-field-disabled-foreground disabled:placeholder:text-field-disabled-foreground",
];

function Input({ type = "text", className, ...props }: ComponentProps<"input">) {
  const isSearch = type === "search";
  const input = (
    <input
      {...props}
      type={type}
      data-slot="input"
      className={cn(inputStyles, isSearch && "peer ps-7.5", className)}
    />
  );

  if (!isSearch || props.hidden) return input;

  return (
    <span className="relative flex min-w-0 items-center">
      {input}
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-2.5 size-3.5 text-muted-foreground peer-disabled:text-field-disabled-foreground"
      />
    </span>
  );
}

export { Input };
