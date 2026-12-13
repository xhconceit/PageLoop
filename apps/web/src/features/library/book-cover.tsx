import { cn } from "@pageloop/ui/lib/utils";
import "./book-cover.css";

const cloths = ["ink", "slate", "charcoal", "pewter"] as const;

type BookCoverProps = {
  id: number;
  title: string;
  miniature?: boolean;
};

export function BookCover({ id, title, miniature = false }: BookCoverProps) {
  return (
    <span
      aria-hidden="true"
      data-cloth={cloths[(id - 1) % cloths.length]}
      data-miniature={miniature || undefined}
      className={cn(
        "book-cover relative block flex-none overflow-hidden rounded-xs after:absolute after:right-0 after:bottom-0",
        miniature
          ? "h-8.5 w-6.5 border after:left-1.5 after:h-4/9"
          : "h-24 w-17.5 rotate-4 pt-3 pr-2 pl-3.5 before:absolute before:inset-y-0 before:left-0 before:w-2.5 after:left-2.25 after:h-5/12 sm:h-31.5 sm:w-24 sm:pt-3.5 sm:pl-4 lg:h-36.5 lg:w-28 lg:pt-4.5 lg:pr-2.5 lg:pl-4.5",
      )}
    >
      {!miniature && (
        <span className="text-xxs sm:text-md line-clamp-3 text-left font-serif leading-3.5 font-semibold text-balance wrap-anywhere sm:leading-4.5 lg:text-lg lg:leading-5.5">
          {title}
        </span>
      )}
    </span>
  );
}
