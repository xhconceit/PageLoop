import { cva, type VariantProps } from "class-variance-authority";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  File,
  Plus,
  Search,
  SquareMenu,
  Upload,
  X,
} from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

const icons = {
  search: Search,
  check: Check,
  x: X,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "chevron-down": ChevronDown,
  plus: Plus,
  upload: Upload,
  file: File,
  "square-menu": SquareMenu,
} as const;

type IconName = keyof typeof icons;
const iconNames = Object.keys(icons) as IconName[];

const iconVariants = cva("shrink-0", {
  variants: {
    size: {
      sm: "size-3.5",
      md: "size-4",
      lg: "size-5",
      xl: "size-6",
    },
  },
  defaultVariants: { size: "md" },
});

type IconSize = NonNullable<VariantProps<typeof iconVariants>["size"]>;

type IconProps = Omit<ComponentProps<"svg">, "children"> & {
  name: IconName;
  size?: IconSize;
};

function Icon({ name, size = "md", strokeWidth, className, ...props }: IconProps) {
  const Graphic = icons[name];
  const labeled = Boolean(props["aria-label"] || props["aria-labelledby"]);
  const ariaHidden = props["aria-hidden"] ?? (labeled ? undefined : true);
  const role = props.role ?? (labeled ? "img" : undefined);

  return (
    <Graphic
      {...props}
      strokeWidth={strokeWidth ?? 1.5}
      data-slot="icon"
      data-name={name}
      data-size={size}
      aria-hidden={ariaHidden}
      role={role}
      className={cn(iconVariants({ size }), strokeWidth === undefined && "icon-line", className)}
    />
  );
}

export { Icon, type IconName, type IconProps, type IconSize, iconNames };
