import { Button } from "@pageloop/ui/components/button";
import {
  type KeyboardEvent,
  type PointerEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { NoteSource } from "../../../data/state/material";
import { fullPage, type PdfArea, pageUnits, targetKey } from "../../../data/state/pdf-area";
import { currentNote } from "../../../data/state/selectors";
import type { NoteRequest } from "../../notes/note-dialog";

type Props = {
  toolbar: HTMLElement;
  material: NoteSource;
  onOpenNote: (request: NoteRequest) => void;
};

function areaStyle(area: PdfArea) {
  return {
    left: `${area.left / 100}%`,
    top: `${area.top / 100}%`,
    width: `${(area.right - area.left) / 100}%`,
    height: `${(area.bottom - area.top) / 100}%`,
  };
}

const tool =
  "hover:bg-practice-surface h-8.5 pointer-coarse:h-10 border-0 bg-transparent px-2.5 text-sm aria-pressed:bg-accent-soft aria-pressed:text-brand-accent";

export function PdfAreas({ toolbar, material, onOpenNote }: Props) {
  const [selecting, setSelecting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const hint = useId();

  function cancel() {
    setSelecting(false);
    button.current?.focus({ preventScroll: true });
  }

  function capture(area: PdfArea) {
    const note = currentNote(material, area);
    const trigger = button.current;
    setSelecting(false);
    onOpenNote(note ? { note, trigger } : { range: null, area, trigger });
  }

  return (
    <>
      {createPortal(
        <>
          <Button
            type="button"
            ref={button}
            variant="tool"
            className={tool}
            title="框选图片或识别文字"
            aria-pressed={selecting}
            onClick={() => {
              document.getSelection()?.removeAllRanges();
              setSelecting(!selecting);
            }}
          >
            {selecting ? "取消" : "框选"}
          </Button>
          {selecting ? (
            <Button
              type="button"
              variant="tool"
              className={tool}
              aria-haspopup="dialog"
              title="摘录整页或识别整页文字"
              onClick={() => capture(fullPage)}
            >
              整页
            </Button>
          ) : null}
          {selecting ? (
            <span
              id={hint}
              className="text-muted-foreground order-last w-full pb-2 text-xs leading-relaxed"
            >
              拖动框选图片或识别文字。方向键移动，Shift + 方向键调整大小，回车确认。
            </span>
          ) : null}
        </>,
        toolbar,
      )}
      {material.notes.map((note) =>
        note.sectionIndex === material.selectedSectionIndex && note.area ? (
          <span
            key={targetKey(note.area)}
            aria-hidden="true"
            data-pdf-area={targetKey(note.area)}
            style={areaStyle(note.area)}
            className="border-brand-accent/65 data-note-source:bg-brand-accent/20 data-note-source:border-brand-accent pointer-events-none absolute border data-note-source:border-2"
          />
        ) : null,
      )}
      {selecting ? <SelectArea hint={hint} onCancel={cancel} onSelect={capture} /> : null}
    </>
  );
}

function point(event: PointerEvent<HTMLButtonElement>) {
  const bounds = event.currentTarget.getBoundingClientRect();
  const unit = (fraction: number) => Math.round(pageUnits * Math.min(1, Math.max(0, fraction)));
  return {
    x: unit((event.clientX - bounds.left) / bounds.width),
    y: unit((event.clientY - bounds.top) / bounds.height),
  };
}

type Point = ReturnType<typeof point>;

function rectangle(from: Point, to: Point): PdfArea {
  return {
    left: Math.min(from.x, to.x),
    top: Math.min(from.y, to.y),
    right: Math.max(from.x, to.x),
    bottom: Math.max(from.y, to.y),
  };
}

const initial = { left: 2000, top: 3000, right: 8000, bottom: 7000 };
function adjust(area: PdfArea, key: string, resize: boolean) {
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const step = key === "ArrowLeft" || key === "ArrowUp" ? -200 : 200;
  const start = horizontal ? "left" : "top";
  const end = horizontal ? "right" : "bottom";
  const min = resize ? area[start] + 200 - area[end] : -area[start];
  const delta = Math.max(min, Math.min(pageUnits - area[end], step));
  return { ...area, [start]: area[start] + (resize ? 0 : delta), [end]: area[end] + delta };
}

type Selection = { hint: string; onCancel: () => void; onSelect: (area: PdfArea) => void };

function SelectArea({ hint, onCancel, onSelect }: Selection) {
  const surface = useRef<HTMLButtonElement>(null);
  const anchor = useRef<Point | null>(null);
  const [area, setArea] = useState<PdfArea | null>(null);
  useLayoutEffect(() => {
    surface.current?.focus({ preventScroll: true });
  }, []);

  function finish(event: PointerEvent<HTMLButtonElement>) {
    if (!anchor.current || !event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    const choice = rectangle(anchor.current, point(event));
    anchor.current = null;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (
      (choice.right - choice.left) * bounds.width < 5 * pageUnits ||
      (choice.bottom - choice.top) * bounds.height < 5 * pageUnits
    ) {
      setArea(null);
      return;
    }
    onSelect(choice);
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      setArea(adjust(area ?? initial, event.key, event.shiftKey));
    }
  }

  return (
    <button
      type="button"
      aria-label="框选 PDF 区域"
      data-pdf-selecting=""
      aria-describedby={hint}
      ref={surface}
      className="outline-brand-accent absolute inset-0 size-full cursor-crosshair touch-none outline-2 -outline-offset-2 select-none"
      onKeyDown={navigate}
      onClick={(event) => {
        if (event.detail === 0) {
          onSelect(area ?? initial);
        }
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) {
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        anchor.current = point(event);
        setArea(null);
      }}
      onPointerMove={(event) => {
        if (anchor.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
          setArea(rectangle(anchor.current, point(event)));
        }
      }}
      onPointerUp={finish}
      onLostPointerCapture={() => {
        anchor.current = null;
      }}
      onPointerCancel={() => setArea(null)}
    >
      {area ? (
        <span
          className="bg-brand-accent/15 border-brand-accent absolute border-2"
          style={areaStyle(area)}
        />
      ) : null}
    </button>
  );
}
