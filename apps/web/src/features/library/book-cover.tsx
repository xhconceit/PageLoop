import { cn } from "@pageloop/ui/lib/utils";
import rings from "../../assets/illustrations/cover-rings.svg";
import steps from "../../assets/illustrations/cover-steps.svg";
import stripes from "../../assets/illustrations/cover-stripes.svg";
import waves from "../../assets/illustrations/cover-waves.svg";

const covers = [waves, stripes, steps, rings];

type BookCoverProps = {
  id: number;
  title: string;
  miniature?: boolean;
};

export function BookCover({ id, title, miniature = false }: BookCoverProps) {
  const cover = covers[(id - 1) % covers.length] ?? waves;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative block flex-none rounded-xs after:absolute after:inset-y-0 after:left-0 after:rounded-l-xs",
        miniature
          ? "after:border-primary-foreground/15 after:bg-ink/15 outline-foreground/15 h-8.5 w-6.5 shadow-xs outline-1 -outline-offset-1 after:w-1.25 after:border-r"
          : [
              "h-24 w-17.5 rotate-4 pt-3 pr-2 pl-3.5 sm:h-31.5 sm:w-24 sm:pt-3.5 sm:pl-4 lg:h-36.5 lg:w-28 lg:pt-4.5 lg:pr-2.5 lg:pl-4.5",
              // 封面背后露出纸页，左侧渐变模拟书脊。
              "before:border-ink/25 before:bg-primary-foreground before:absolute before:inset-0 before:translate-0.75 before:rounded-xs before:border-r-2 before:border-b-2 before:shadow-sm",
              "after:from-ink/35 after:via-primary-foreground/10 after:w-2.5 after:bg-linear-to-r after:to-transparent",
            ],
      )}
    >
      <img
        src={cover}
        alt=""
        draggable={false}
        className="pointer-events-none absolute inset-0 size-full rounded-xs select-none"
      />
      {!miniature && (
        <span
          className={cn(
            "text-xxs sm:text-md relative line-clamp-3 text-left font-serif leading-3.5 font-semibold text-balance wrap-anywhere sm:leading-4.5 lg:text-lg lg:leading-5.5",
            cover === rings ? "text-foreground dark:text-background" : "text-primary-foreground",
          )}
        >
          {title}
        </span>
      )}
    </span>
  );
}
