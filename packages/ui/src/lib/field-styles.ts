// 表单字段共用的排版、轮廓与交互状态。
export const fieldStyles = [
  "w-full min-w-0 rounded-md px-3 font-sans text-xs font-normal",
  "border border-control-border bg-background text-foreground scheme-light dark:scheme-dark",
  // 错误字段在获得焦点时保留错误色。
  "focus:outline-hidden focus:border-brand-accent focus:ring-3 focus:ring-brand-accent/14",
  "field-invalid:border-error field-invalid:text-error field-invalid:focus:ring-error/14",
  "disabled:cursor-not-allowed disabled:bg-field-disabled disabled:text-field-disabled-foreground",
];

export const singleLineFieldStyles = [
  ...fieldStyles,
  "h-8.75 py-0 dark:h-8.25 dark:rounded-sm",
];

export const textEntryStateStyles =
  "[&[readonly]]:bg-field-disabled placeholder:text-muted-foreground disabled:placeholder:text-field-disabled-foreground";

// Radio 和 Checkbox 共用尺寸、选中色、键盘焦点及校验反馈。
export const choiceControlStyles = [
  "size-4 shrink-0 cursor-pointer appearance-none border border-muted-foreground/75 align-middle text-brand-accent",
  "checked:border-current checked:bg-current enabled:hover:border-current",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent",
  "field-invalid:border-error field-invalid:text-error field-invalid:focus-visible:outline-error",
  "disabled:cursor-not-allowed disabled:border-field-disabled-foreground disabled:text-field-disabled-foreground",
  "forced-colors:appearance-auto",
];
