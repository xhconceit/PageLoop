import { Info } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "../lib/utils";

type ReferenceBoxProps = ComponentProps<"section"> & {
  heading?: string;
  children: ReactNode;
};

function ReferenceBox({ heading = "参考解析", children, className, ...props }: ReferenceBoxProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      {...props}
      data-slot="reference-box"
      className={cn(
        "min-w-0 rounded-md border border-control-border bg-background px-3 py-2.5",
        "wrap-anywhere font-sans text-xs leading-relaxed font-normal text-muted-foreground",
        className,
      )}
    >
      <h3 id={headingId} className="mb-0.75 flex items-center gap-1 font-semibold text-foreground">
        <Info aria-hidden="true" className="size-4 shrink-0" />
        {heading}
      </h3>
      {children}
    </section>
  );
}

export { ReferenceBox };
