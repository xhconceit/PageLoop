import { generatePath } from "react-router";

export const paths = {
  library: {
    path: "/",
    getHref(): string {
      return paths.library.path;
    },
  },
  reader: {
    path: "/reader/:materialId",
    getHref(id: number): string {
      return generatePath(paths.reader.path, { materialId: String(id) });
    },
  },
  examples: {
    path: "/components",
    getHref(): string {
      return paths.examples.path;
    },
  },
} as const;
