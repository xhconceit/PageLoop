import { drawClip } from "../pdf-page.js";
import { sourceLabel } from "../practice-navigation.js";
import { sameRange, uniqueRange } from "../reading-selection.js";
import { getNoteDraftsForMaterial } from "../store.js";

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

function action(label, onClick, dialog = false) {
  const button = element("button", "btn btn--link btn--sm", label);
  button.type = "button";
  if (dialog) {
    button.setAttribute("aria-haspopup", "dialog");
  }
  button.onclick = () => onClick(button);
  return button;
}

function imageNote(section, page, area, signal) {
  const canvas = element("canvas", "clip-image");
  const preview = element("div", "clip-frame", canvas);
  preview.setAttribute("role", "img");
  preview.setAttribute("aria-label", `${page}图片摘录`);
  drawClip(canvas, section, area, signal)
    .then(() => preview.style.setProperty("--_ratio", canvas.width / canvas.height))
    .catch(() => {
      if (!signal.aborted) {
        preview.textContent = "图片摘录加载失败，请返回原页查看。";
      }
    });
  return preview;
}

function rangeOf(paragraphs, item) {
  return item.range ?? uniqueRange(paragraphs, item.quote);
}

function sameQuoteTarget(paragraphs, a, b) {
  if (a.sectionIndex !== b.sectionIndex) {
    return false;
  }
  const ra = rangeOf(paragraphs, a);
  const rb = rangeOf(paragraphs, b);
  return ra && rb ? sameRange(ra, rb) : Boolean(a.quote) && a.quote === b.quote;
}

export function collectAnnotationEntries(material, inkPages = []) {
  const entries = [];
  const inkByPage = new Map(inkPages.map((page) => [page.sectionIndex, page]));
  const usedInk = new Set();
  const usedHighlights = new Set();
  const highlights = material.highlights ?? [];
  const notes = material.notes ?? [];

  for (const note of notes) {
    if (!note.area && !note.quote) {
      const ink = inkByPage.get(note.sectionIndex);
      if (ink) {
        usedInk.add(note.sectionIndex);
        entries.push({
          kind: "ink",
          sectionIndex: note.sectionIndex,
          strokeCount: ink.strokeCount,
          note,
        });
      } else {
        entries.push({ kind: "page", sectionIndex: note.sectionIndex, note });
      }
      continue;
    }
    if (note.area) {
      entries.push({ kind: "area", sectionIndex: note.sectionIndex, note });
      continue;
    }
    const paragraphs = material.sections[note.sectionIndex]?.paragraphs ?? [];
    const matched = highlights.filter((hl) => sameQuoteTarget(paragraphs, hl, note));
    for (const hl of matched) {
      usedHighlights.add(hl.id);
    }
    const kind = matched.some((hl) => hl.style === "highlight")
      ? "highlight"
      : matched.some((hl) => hl.style === "underline")
        ? "underline"
        : "quote";
    entries.push({ kind, sectionIndex: note.sectionIndex, note });
  }

  for (const ink of inkPages) {
    if (!usedInk.has(ink.sectionIndex)) {
      entries.push({
        kind: "ink",
        sectionIndex: ink.sectionIndex,
        strokeCount: ink.strokeCount,
        note: null,
      });
    }
  }

  const seenRanges = [];
  for (const hl of highlights) {
    if (usedHighlights.has(hl.id)) {
      continue;
    }
    const paragraphs = material.sections[hl.sectionIndex]?.paragraphs ?? [];
    if (seenRanges.some((prev) => sameQuoteTarget(paragraphs, prev, hl))) {
      continue;
    }
    seenRanges.push(hl);
    entries.push({
      kind: hl.style,
      sectionIndex: hl.sectionIndex,
      mark: hl,
      note: null,
    });
  }

  return entries;
}

const KIND_LABELS = {
  ink: "手写批注",
  area: "框选标注",
  highlight: "高亮",
  underline: "下划线",
  quote: "原文标注",
  page: "页面批注",
};

function noteLocation(material, sectionIndex, note) {
  const section = material.sections[sectionIndex];
  if (material.format === "TXT" && note) {
    const range = rangeOf(section.paragraphs, note);
    const line = range && section.lines?.[range.startParagraph];
    if (line) {
      return `第 ${line} 行`;
    }
  }
  return sourceLabel(material, null, sectionIndex);
}

function noteRow(material, entry, handlers, signal) {
  const { kind: entryKind, sectionIndex, strokeCount, note, mark } = entry;
  const page = noteLocation(material, sectionIndex, note ?? mark);
  const actions = element("div", "note-row__actions");
  const kind = element("span", "note-kind", KIND_LABELS[entryKind]);
  const location = element("span", "note-location", page);
  location.title = material.sections[sectionIndex].title;
  const row = element("li", "note-row", element("div", "note-row__head", location, kind, actions));

  if (entryKind === "ink") {
    const hasBody = Boolean(note?.content?.trim());
    row.dataset.noteId = note?.id ?? `ink-${sectionIndex}`;
    actions.append(
      action("继续批注", () => handlers.editInk(sectionIndex)),
      action(
        hasBody ? "编辑笔记" : "写笔记",
        (button) =>
          handlers.edit(
            material.id,
            button,
            note ?? { sectionIndex, quote: "", content: "" },
          ),
        true,
      ),
    );
    row.append(element("p", "t-caption", `${strokeCount} 笔 · 仅当前窗口`));
    if (hasBody) {
      row.append(element("p", "note-row__content", note.content));
    }
    return row;
  }

  if (entryKind === "area") {
    const hasBody = Boolean(note.content?.trim());
    row.dataset.noteId = note.id;
    actions.append(
      action("跳到原文", () => handlers.read(material, note)),
      action(
        hasBody ? "编辑笔记" : "写笔记",
        (button) => handlers.edit(material.id, button, note),
        true,
      ),
    );
    if (!hasBody) {
      actions.append(action("删除", () => handlers.removeNote(material.id, note.id)));
    }
    row.append(imageNote(material.sections[sectionIndex], page, note.area, signal));
    if (hasBody) {
      row.append(element("p", "note-row__content", note.content));
    }
    return row;
  }

  if (entryKind === "page") {
    row.dataset.noteId = note.id;
    actions.append(
      action("跳到原文", () => handlers.read(material, note)),
      action("编辑笔记", (button) => handlers.edit(material.id, button, note), true),
    );
    if (note.content) {
      row.append(element("p", "note-row__content", note.content));
    }
    return row;
  }

  const target = note ?? mark;
  const quote = target.quote ?? "";
  const hasBody = Boolean(note?.content?.trim());
  row.dataset.noteId = target.id;
  actions.append(
    action("跳到原文", () => handlers.read(material, target)),
    action(
      hasBody ? "编辑笔记" : "写笔记",
      (button) =>
        handlers.edit(material.id, button, {
          ...(note ?? {
            sectionIndex: mark.sectionIndex,
            quote: mark.quote,
            range: mark.range,
          }),
          content: note?.content ?? "",
        }),
      true,
    ),
  );
  if (!note && mark) {
    actions.append(action("移除", () => handlers.removeMark(material.id, mark.id)));
  }
  if (quote) {
    row.append(element("blockquote", "note-row__quote", quote));
  }
  if (hasBody) {
    row.append(element("p", "note-row__content", note.content));
  }
  return row;
}

function scopeButton() {
  const button = element("button", "btn btn--tool");
  button.type = "button";
  const count = element("span", "notes-count");
  count.setAttribute("aria-hidden", "true");
  return {
    button,
    update(label, total) {
      count.textContent = String(total);
      button.replaceChildren(label, count);
    },
  };
}

export function createNotesPanel(handlers) {
  const local = scopeButton();
  const book = scopeButton();
  const scopes = element("div", "notes-scopes", local.button, book.button);
  scopes.setAttribute("role", "group");
  scopes.setAttribute("aria-label", "笔记范围");
  const scroll = element("div", "notes-scroll");
  const list = element("ol", "notes-list");
  const drafts = element("fieldset", "note-drafts");
  drafts.setAttribute("aria-label", "本次会话的笔记草稿");
  const empty = element("p", "notes-empty");
  scroll.append(drafts, list, empty);

  let material;
  let entries;
  let pending;
  let all;
  let unit;
  let previews;

  function onPage(note) {
    return note.sectionIndex === material.selectedSectionIndex;
  }

  function draftRow(draft) {
    const label = noteLocation(material, draft.sectionIndex, draft);
    const text = element(
      "span",
      "note-drafts__text",
      `${label} · ${draft.content || "未保存的修改"}`,
    );
    const resume = action(
      "继续草稿",
      (button) => {
        handlers.edit(material.id, button, { ...draft, id: draft.noteId });
      },
      true,
    );
    return element("div", "note-drafts__row", text, resume);
  }

  function display(showAll) {
    all = showAll;
    local.button.setAttribute("aria-pressed", String(!all));
    book.button.setAttribute("aria-pressed", String(all));
    const notes = all ? entries : entries.filter(onPage);
    const unfinished = all ? pending : pending.filter(onPage);
    previews?.abort();
    previews = new AbortController();
    drafts.hidden = !unfinished.length;
    drafts.replaceChildren(...unfinished.map(draftRow));
    list.replaceChildren(
      ...notes.map((note) => noteRow(material, note, handlers, previews.signal)),
    );
    empty.hidden = Boolean(notes.length || unfinished.length);
    empty.textContent = all ? "这本书还没有标注或笔记" : `本${unit}还没有标注或笔记`;
    scroll.scrollTop = 0;
  }

  local.button.onclick = () => {
    if (all) {
      display(false);
    }
  };
  book.button.onclick = () => {
    if (!all) {
      display(true);
    }
  };
  scopes.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      display(!all);
      (all ? book : local).button.focus();
    }
  });

  return {
    scopes,
    scroll,
    open(current, inkPages, position) {
      material = current;
      unit = material.format === "PDF" ? "页" : "节";
      entries = collectAnnotationEntries(material, inkPages);
      pending = getNoteDraftsForMaterial(material.id);
      local.update(`本${unit}`, entries.filter(onPage).length);
      book.update("全书", entries.length);
      // 根据全书数量预留空间，切换范围时保持两排按钮的位置。
      scroll.dataset.count = String(entries.length + pending.length);
      display(position?.all ?? false);
    },
    position(trigger) {
      return {
        all,
        top: scroll.scrollTop,
        id: trigger.closest(".note-row")?.dataset.noteId,
      };
    },
    focus({ id, top = 0 }) {
      scroll.scrollTop = top;
      const row = id && [...list.children].find((item) => item.dataset.noteId === id);
      const target = row?.querySelector('[aria-haspopup="dialog"]') ?? (all ? book : local).button;
      target.focus({ preventScroll: true });
    },
    close() {
      previews?.abort();
      drafts.replaceChildren();
      list.replaceChildren();
      material = null;
      entries = null;
      pending = null;
    },
  };
}
