import { createIcon } from "../icons.js";
import { drawClip } from "../illustration.js";
import { sourceLabel } from "../practice-navigation.js";
import { getNoteDraftsForMaterial } from "../store.js";

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

function action(label, variant = "btn--link btn--sm") {
  const button = element("button", `btn ${variant}`, label);
  button.type = "button";
  return button;
}

function updateText(node, text) {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

function noteScope(material) {
  const { notes, sections } = material;
  const first = notes[0];
  const chapter = first && sections[first.sectionIndex]?.title.match(/^(\d+)\./)?.[1];
  return chapter &&
    notes.every((note) => sections[note.sectionIndex]?.title.startsWith(`${chapter}.`))
    ? `第 ${chapter} 章`
    : material.title;
}

// 新增一条笔记或改动一份草稿时，保留其他条目的编辑按钮与图片。
function syncRows(parent, items, keyOf, create, update) {
  const previous = new Map([...parent.children].map((row) => [row.dataset.key, row]));
  items.forEach((item, index) => {
    const key = keyOf(item);
    const row = previous.get(key) ?? create(item);
    previous.delete(key);
    row.dataset.key = key;
    update(row, item);
    if (parent.children[index] !== row) {
      parent.insertBefore(row, parent.children[index] ?? null);
    }
  });
  for (const row of previous.values()) {
    row.remove();
  }
}

function imageNote(section, area, signal) {
  const canvas = element("canvas", "clip-image");
  const preview = element("div", "clip-frame", canvas);
  preview.setAttribute("role", "img");
  preview.setAttribute("aria-label", `第 ${section.lineNumber} 页图片摘录`);
  drawClip(canvas, section, area, signal)
    .then(() => preview.style.setProperty("--_ratio", canvas.width / canvas.height))
    .catch(() => {
      if (preview.isConnected) {
        preview.textContent = "图片摘录加载失败，请返回原页查看。";
      }
    });
  return preview;
}

function noteRow(material, note, unit, signal) {
  const kind = note.quote ? "原文批注" : `整${unit}笔记`;
  const location = sourceLabel(material, null, note.sectionIndex);
  const label = location === note.sectionTitle ? location : `${location} · ${note.sectionTitle}`;
  const edit = action("编辑");
  edit.setAttribute("aria-haspopup", "dialog");
  const head = element(
    "div",
    "note-row__head",
    element("span", "note-kind", note.area ? "图片摘录" : kind),
    element("span", "note-location", label),
    element("div", "note-row__actions", action("跳到原文"), edit),
  );
  const row = element("li", "note-row", head);
  if (note.area) {
    row.append(imageNote(material.sections[note.sectionIndex], note.area, signal));
  }
  if (note.quote) {
    row.append(element("blockquote", "note-row__quote", note.quote));
  }
  row.append(element("p", "note-row__content"));
  return row;
}

function draftRow() {
  const resume = action("继续草稿");
  resume.setAttribute("aria-haspopup", "dialog");
  return element("div", "note-drafts__row", element("span", "note-drafts__text"), resume);
}

export function createNotesPanel({ close, read, fallback }) {
  const title = element(
    "h2",
    "study-pane__title",
    createIcon("pencil-line", { size: "sm", tone: "accent" }),
    "读书笔记",
  );
  const dismiss = action(createIcon("close", { size: "sm" }), "btn--tool btn--circle");
  dismiss.setAttribute("aria-label", "关闭笔记");
  dismiss.onclick = close;
  const total = document.createTextNode("");
  const draftCount = document.createTextNode("");
  const scope = document.createTextNode("");
  const summary = element(
    "p",
    "notes-summary",
    "共 ",
    total,
    " 条笔记",
    draftCount,
    " ·",
    " ",
    scope,
  );
  const drafts = element("fieldset", "note-drafts");
  drafts.setAttribute("aria-label", "本次会话的笔记草稿");
  const list = element("ol", "notes-list");
  const scroll = element("div", "notes-scroll", list);
  const add = action("", "btn--primary");
  add.setAttribute("aria-haspopup", "dialog");
  const back = action("回到教材", "btn--link");
  back.onclick = close;
  const icon = createIcon("pencil-line", { size: "xl" });
  const emptyTitle = element("p", "", "还没有读书笔记");
  const caption = element("p", "study-caption");
  const empty = element(
    "div",
    "study-empty",
    icon,
    emptyTitle,
    caption,
    element("div", "notes-empty-actions", add, back),
  );
  const panel = element(
    "section",
    "study-content",
    element("header", "study-pane__header", title, dismiss),
    summary,
    drafts,
    scroll,
    empty,
  );
  panel.setAttribute("aria-label", "笔记");
  panel.hidden = true;

  function focusEditor(id) {
    const row =
      [...list.children].find((item) => item.dataset.key === id) ?? list.firstElementChild;
    const target = row?.querySelector('[aria-haspopup="dialog"]') ?? add;
    target.focus({ preventScroll: true });
    if (document.activeElement !== target) {
      fallback();
    }
  }

  function edit(materialId, trigger, { id, sectionIndex, quote = "", area, content }) {
    const restoreFocus = () => focusEditor(id);
    const detail = { materialId, trigger, id, sectionIndex, quote, area, content, restoreFocus };
    window.dispatchEvent(new CustomEvent("pl:open-note-dialog", { detail }));
  }

  function update(material, narrow, signal) {
    const unit = material.format === "PDF" ? "页" : "节";
    const pending = getNoteDraftsForMaterial(material.id);
    updateText(total, String(material.notes.length));
    updateText(draftCount, pending.length ? ` · ${pending.length} 份草稿` : "");
    updateText(scope, noteScope(material));
    drafts.hidden = !pending.length;
    syncRows(
      drafts,
      pending,
      (draft) => draft.key,
      draftRow,
      (row, draft) => {
        const location = sourceLabel(material, null, draft.sectionIndex);
        updateText(row.firstElementChild, `${location} · ${draft.content || "未保存的修改"}`);
        const resume = row.lastElementChild;
        resume.onclick = () => edit(material.id, resume, { ...draft, id: draft.noteId });
      },
    );
    empty.hidden = material.notes.length > 0;
    scroll.hidden = !material.notes.length;
    syncRows(
      list,
      material.notes,
      (note) => note.id,
      (note) => noteRow(material, note, unit, signal),
      (row, note) => {
        const [jump, change] = row.querySelectorAll("button");
        jump.onclick = () => read(material, note);
        change.onclick = () => edit(material.id, change, note);
        const content = row.querySelector(".note-row__content");
        content.hidden = !note.content;
        updateText(content, note.content ?? "");
      },
    );

    const help = narrow ? "回到教材后，选中原文即可添加批注。" : "选中教材文字即可添加批注。";
    const text = unit === "页" ? "可用「框选」摘录图片，或选中文字添加批注。" : help;
    icon.hidden = Boolean(pending.length);
    emptyTitle.hidden = Boolean(pending.length);
    updateText(caption, pending.length ? "草稿只在当前窗口保留，请在退出前保存。" : text);
    updateText(add, `记本${unit}笔记`);
    add.onclick = () => edit(material.id, add, { sectionIndex: material.selectedSectionIndex });
    back.hidden = !narrow;
  }
  return { element: panel, update };
}
