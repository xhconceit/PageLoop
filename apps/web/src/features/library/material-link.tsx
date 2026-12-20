import type { ComponentProps } from "react";
import { Link } from "react-router";
import { readerPath } from "../../materials/reading-route";
import { useStudyStore } from "../../state/study-store";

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
    return destination ? { practiceFor: materialId } : null;
  }

  function open() {
    const { openMaterial, jumpToQuestion } = useStudyStore.getState();
    openMaterial(materialId);
    if (
      typeof destination === "object" &&
      useStudyStore.getState().currentMaterialId === materialId
    ) {
      jumpToQuestion(destination.question);
    }
  }

  return { to: readerPath(materialId), state: state(), open };
}

type MaterialLinkProps = Omit<ComponentProps<typeof Link>, "to" | "state"> & {
  materialId: number;
  destination?: Destination;
};

export function MaterialLink({ materialId, destination, onClick, ...props }: MaterialLinkProps) {
  const { to, state, open } = readingTarget(materialId, destination);
  return (
    <Link
      {...props}
      to={to}
      state={state}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          (props.target && props.target !== "_self")
        ) {
          return;
        }
        open();
      }}
    />
  );
}
