import { drawClip } from "../pdf-page.js";
import { sourceLabel } from "../practice-navigation.js";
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

function noteRow(material, note, handlers, signal) {
  const page = sourceLabel(material, null, note.sectionIndex);
  const actions = element("div", "note-row__actions");
  const kind = element("span", "note-kind");
  const location = element("span", "note-location", page);
  location.title = material.sections[note.sectionIndex].title;
  const row = element("li", "note-row", element("div", "note-row__head", location, kind, actions));
  if (note.strokeCount) {
    kind.textContent = "手写批注";
    actions.append(action("继续批注", () => handlers.editInk(note.sectionIndex)));
    row.append(element("p", "t-caption", `${note.strokeCount} 笔 · 仅当前窗口`));
    return row;
  }

  row.dataset.noteId = note.id;
  kind.textContent = note.area ? "图片摘录" : note.quote ? "原文批注" : "文字笔记";
  actions.append(
    action("跳到原文", () => handlers.read(material, note)),
    action("编辑", (button) => handlers.edit(material.id, button, note), true),
  );
  if (note.area) {
    row.append(imageNote(material.sections[note.sectionIndex], page, note.area, signal));
  }
  if (note.quote) {
    row.append(element("blockquote", "note-row__quote", note.quote));
  }
  if (note.content && note.content !== note.quote) {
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
    const label = sourceLabel(material, null, draft.sectionIndex);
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
    empty.textContent = all ? "这本书还没有笔记" : `本${unit}还没有笔记`;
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
      entries = [...material.notes, ...inkPages];
      pending = getNoteDraftsForMaterial(material.id);
      local.update(`本${unit}笔记`, entries.filter(onPage).length);
      book.update("全书笔记", entries.length);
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
