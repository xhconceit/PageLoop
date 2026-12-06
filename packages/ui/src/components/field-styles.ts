export const fieldStyles = [
  "w-full min-w-0 border border-control-border bg-background text-foreground",
  "scheme-light dark:scheme-dark font-sans text-(length:--text-control) dark:text-[12px]",
  "placeholder:text-muted-foreground",
  "focus:border-brand-accent focus:outline-hidden focus:ring-3 focus:ring-brand-accent/14",
  "field-invalid:border-error field-invalid:text-error field-invalid:focus:ring-error/14",
  "[&[readonly]]:bg-field-disabled",
  "disabled:cursor-not-allowed disabled:bg-field-disabled disabled:text-field-disabled-foreground",
  "disabled:placeholder:text-field-disabled-foreground disabled:opacity-100",
].join(" ");

export const singleLineFieldStyles =
  "h-[35px] rounded-field px-[11px] py-0 leading-[normal] dark:h-[33px] dark:rounded-[8px]";
