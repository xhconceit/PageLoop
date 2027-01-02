import type { ComponentProps } from "react";
import { Link } from "react-router";
import { type ReaderEntry, readingTarget } from "../../shared/study/reader-entry";

type MaterialLinkProps = Omit<ComponentProps<typeof Link>, "to" | "state"> & {
  materialId: number;
  entry?: ReaderEntry;
};

export function MaterialLink({ materialId, entry, ...props }: MaterialLinkProps) {
  const { to, state } = readingTarget(materialId, entry);
  return <Link {...props} to={to} state={state} />;
}
