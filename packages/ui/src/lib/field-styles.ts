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
