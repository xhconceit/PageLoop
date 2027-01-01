import type { ComponentProps } from "react";
import { Link } from "react-router";
import { readerPath } from "../../materials/reading-route";

// 资料卡、快捷操作和键盘打开共用同一条路径，只有进入练习才需要原题号。
type Destination = "notes" | "mistakes" | { question: number };

export function readingTarget(materialId: number, destination?: Destination) {
  function state() {
    if (destination === "notes") {
      return { notesFor: materialId };
    }
    if (destination === "mistakes") {
      return { mistakesFor: materialId };
    }
    return destination ? { practiceFor: materialId, question: destination.question } : null;
  }

  return { to: readerPath(materialId), state: state() };
}

type MaterialLinkProps = Omit<ComponentProps<typeof Link>, "to" | "state"> & {
  materialId: number;
  destination?: Destination;
};

export function MaterialLink({ materialId, destination, ...props }: MaterialLinkProps) {
  return <Link {...props} {...readingTarget(materialId, destination)} />;
}
