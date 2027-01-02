import { Button } from "@pageloop/ui/components/button";
import { Icon } from "@pageloop/ui/components/icon";
import { Fragment, type ReactNode } from "react";
import type { ReadingNote } from "../../../data/state/material";
import type { markedRuns } from "../../../data/state/text-marks";

export function markedPart(
  text: string,
  offset: number,
  run: ReturnType<typeof markedRuns>[number],
) {
  const part = run.underline ? (
    <u className="decoration-brand-accent underline decoration-2 underline-offset-4">{text}</u>
  ) : (
    text
  );
  return run.highlight ? (
    <mark key={offset} className="bg-(--amber-200)/65 text-inherit">
      {part}
    </mark>
  ) : (
    <Fragment key={offset}>{part}</Fragment>
  );
}

export type EditNote = (note: ReadingNote, trigger: HTMLButtonElement) => void;

// 气泡跟随摘录的最后一段，按钮只含图标，文字偏移不随笔记增减而改变。
export function noteButtons(
  body: string,
  notes: ReadingNote[],
  index: number,
  edit: EditNote,
  ends: number[] | undefined,
) {
  const buttons = new Map<number, ReactNode[]>();
  for (const note of notes) {
    if (note.sectionIndex !== index || !note.range) {
      continue;
    }
    const { start, end } = note.range;
    const next = ends?.find((offset) => offset >= end) ?? body.indexOf("\n", end);
    const paragraphEnd = next < 0 ? body.length : next;
    const group = buttons.get(paragraphEnd) ?? [];
    const preview = body.slice(start, Math.min(end, start + 20));
    group.push(
      <Button
        key={`${start}-${end}`}
        type="button"
        variant="tool"
        shape="circle"
        size="xs"
        className="bg-accent-soft text-brand-accent mx-0.75 size-6 border-0 align-middle select-none"
        aria-haspopup="dialog"
        aria-label={`编辑摘录笔记 · ${preview}`}
        title="查看笔记"
        onClick={(event) => edit(note, event.currentTarget)}
      >
        <Icon name="message-square" size="sm" />
      </Button>,
    );
    buttons.set(paragraphEnd, group);
  }
  return buttons;
}
