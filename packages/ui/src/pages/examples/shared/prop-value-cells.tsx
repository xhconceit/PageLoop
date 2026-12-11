import type { ReactNode } from "react";

type PropValue = string | number | boolean | null | undefined;

export function propValueCells<K extends string>(
  rows: readonly Partial<Record<K, PropValue>>[],
  props: readonly K[],
) {
  const cells: ReactNode[][] = rows.map(() => []);

  for (const prop of props) {
    let start = 0;
    while (start < rows.length) {
      const value = rows[start]?.[prop];
      let end = start + 1;
      while (end < rows.length && rows[end]?.[prop] === value) {
        end++;
      }

      cells[start]?.push(
        <th key={prop} scope="row" rowSpan={end - start}>
          <code>{String(value)}</code>
        </th>,
      );
      start = end;
    }
  }
  return cells;
}
