import { useChoiceField } from "../hooks/use-choice-field";
import { isFieldDisabled } from "../lib/disabled";
import type { ChoiceProps } from "../lib/field-props";
import { choiceControlStyles } from "../lib/field-styles";
import { pointerFocusEvents } from "../lib/pointer-focus";
import { cn } from "../lib/utils";

function Radio({ className, ref, ...props }: ChoiceProps) {
  const input = useChoiceField(ref, props.checked);
  return (
    <input
      {...props}
      ref={input}
      disabled={isFieldDisabled(props)}
      {...pointerFocusEvents(props)}
      type="radio"
      data-slot="radio"
      className={cn(
        choiceControlStyles,
        // 内边距隔开外圈和圆点，选中时只填充内容区。
        "inline-block rounded-full bg-clip-content p-0.75",
        className,
      )}
    />
  );
}

export { Radio };
