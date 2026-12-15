import type { ReactElement } from "react";

export type WithSlot<Props> = Omit<Props, "asChild"> &
  ({ asChild: true; children: ReactElement } | { asChild?: false });
