import { Dialog as Primitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import type { WithSlot } from "../lib/slot-props";
import { cn } from "../lib/utils";
import { Action, type NativeActionProps, type SlottedActionProps } from "./internal/action";

type WithChildren<Props> = Props & { children: ReactNode };
type DialogProps = WithChildren<
  Omit<ComponentProps<typeof Primitive.Root>, "modal" | "open" | "defaultOpen"> &
    (
      | { open: boolean; defaultOpen?: never; onOpenChange: (open: boolean) => void }
      | { open?: never; defaultOpen?: boolean }
    )
>;
type DialogContentProps = WithChildren<
  Omit<ComponentProps<typeof Primitive.Content>, "forceMount" | "asChild">
> & {
  size?: "sm" | "md";
};

function Dialog(props: DialogProps) {
  return <Primitive.Root {...props} modal />;
}

type DialogActionProps = WithChildren<NativeActionProps | SlottedActionProps>;

function DialogTrigger(props: DialogActionProps) {
  return (
    <Primitive.Trigger asChild>
      <Action {...props} />
    </Primitive.Trigger>
  );
}

function DialogClose(props: DialogActionProps) {
  return (
    <Primitive.Close asChild>
      <Action {...props} />
    </Primitive.Close>
  );
}

function DialogContent({ size = "md", className, ...props }: DialogContentProps) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay
        data-slot="dialog-overlay"
        className={cn(
          "bg-overlay fixed inset-0 z-100 flex items-center justify-center p-4",
          "motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out fade-in fade-out ease-layout duration-210",
        )}
      >
        <Primitive.Content
          {...props}
          data-slot="dialog-content"
          data-size={size}
          className={cn(
            "flex max-h-full w-full min-w-0 flex-col gap-5 overflow-y-auto overscroll-contain p-5 sm:p-6",
            "border-control-border bg-background text-foreground rounded-xl border font-sans text-sm wrap-anywhere antialiased shadow-lg",
            "motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out zoom-in-95 zoom-out-95 ease-layout duration-210",
            size === "sm" ? "max-w-md" : "max-w-lg",
            className,
          )}
        />
      </Primitive.Overlay>
    </Primitive.Portal>
  );
}

function DialogHeader({ className, ...props }: WithChildren<ComponentProps<"div">>) {
  return (
    <div {...props} data-slot="dialog-header" className={cn("flex flex-col gap-1.5", className)} />
  );
}

function DialogTitle({
  className,
  ...props
}: WithChildren<WithSlot<ComponentProps<typeof Primitive.Title>>>) {
  return (
    <Primitive.Title {...props} data-slot="dialog-title" className={cn("text-lg", className)} />
  );
}

function DialogDescription({
  className,
  ...props
}: WithChildren<WithSlot<ComponentProps<typeof Primitive.Description>>>) {
  return (
    <Primitive.Description
      {...props}
      data-slot="dialog-description"
      className={cn("text-muted-foreground text-xs leading-normal font-normal", className)}
    />
  );
}

function DialogFooter({ className, ...props }: WithChildren<ComponentProps<"div">>) {
  return (
    <div
      {...props}
      data-slot="dialog-footer"
      className={cn("flex flex-wrap items-center justify-end gap-2", className)}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  type DialogContentProps,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  type DialogProps,
  DialogTitle,
  DialogTrigger,
};
