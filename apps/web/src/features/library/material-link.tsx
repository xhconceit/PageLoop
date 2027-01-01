import type { ComponentProps } from "react";
import { Link } from "react-router";
import { type ReadingDestination, readingTarget } from "../../router/reader-navigation";

type MaterialLinkProps = Omit<ComponentProps<typeof Link>, "to" | "state"> & {
  materialId: number;
  destination?: ReadingDestination;
};

export function MaterialLink({ materialId, destination, ...props }: MaterialLinkProps) {
  return <Link {...props} {...readingTarget(materialId, destination)} />;
}
