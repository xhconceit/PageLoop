import type { ComponentProps } from "react";
import { choiceControlStyles } from "../lib/field-styles";
import { withPointerFocus } from "../lib/pointer-focus";
import { cn } from "../lib/utils";

type RadioProps = Omit<ComponentProps<"input">, "type" | "children">;

function Radio({ className, ...props }: RadioProps) {
  return (
    <input
      {...props}
      onPointerDown={withPointerFocus(props.onPointerDown)}
      type="radio"
      data-slot="radio"
      className={cn(
        choiceControlStyles,
        // 内边距隔开外圈和圆点，选中时只填充内容区。
        "rounded-circle inline-block bg-clip-content p-0.75",
        className,
      )}
    />
  );
}

export { Radio };
