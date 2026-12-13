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
      className={
        miniature
          ? "book-cover book-cover-mini relative block h-8.5 w-6.5 flex-none overflow-hidden"
          : "book-cover relative block h-24 w-17.5 flex-none rotate-4 overflow-hidden pt-3 pr-2 pl-3.5 sm:h-31.5 sm:w-24 sm:pt-3.5 sm:pl-4 lg:h-36.5 lg:w-28 lg:pt-4.5 lg:pr-2.5 lg:pl-4.5"
      }
    >
      {!miniature && (
        <span className="text-xxs line-clamp-3 text-left font-serif leading-3.5 font-semibold text-balance wrap-anywhere sm:text-base sm:leading-4.5 lg:text-lg lg:leading-5.5">
          {title}
        </span>
      )}
    </span>
  );
}
