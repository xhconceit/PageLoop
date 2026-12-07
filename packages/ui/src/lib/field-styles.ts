// Input 和 Select 共用的单行尺寸、排版和主题状态。
export const singleLineFieldStyles = [
  "w-full min-w-0 h-8.75 px-3 py-0 dark:h-8.25",
  "rounded-md dark:rounded-sm font-sans text-xs font-normal",
  "border border-control-border bg-background text-foreground scheme-light dark:scheme-dark",
  // 错误字段在获得焦点时保留错误色。
  "focus:outline-hidden focus:border-brand-accent focus:ring-3 focus:ring-brand-accent/14",
  "field-invalid:border-error field-invalid:text-error field-invalid:focus:ring-error/14",
  "disabled:cursor-not-allowed disabled:bg-field-disabled disabled:text-field-disabled-foreground",
];
