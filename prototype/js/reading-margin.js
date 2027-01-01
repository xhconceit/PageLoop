import { afterOverlayExit, openModalDialog, requestCloseDialog } from "./dialog.js";
import { createIcon } from "./icons.js";
import { drawClip } from "./pdf-page.js";
import { uniqueRange } from "./reading-selection.js";

function editNote(materialId, note, trigger) {
  window.dispatchEvent(
    new CustomEvent("pl:open-note-dialog", { detail: { ...note, materialId, trigger } }),
  );
}

function addPreview(button, section, note, signal) {
  const frame = document.createElement("span");
  frame.className = "clip-frame";
  frame.setAttribute("role", "img");
  frame.setAttribute("aria-label", `第 ${note.sectionIndex + 1} 页图片摘录`);
  const canvas = document.createElement("canvas");
  canvas.className = "clip-image";
  frame.append(canvas);
  button.append(frame);
  drawClip(canvas, section, note.area, signal).then(
    () => frame.style.setProperty("--_ratio", canvas.width / canvas.height),
    () => {
      if (!signal.aborted) {
        frame.textContent = "图片摘录加载失败，请返回原页查看。";
      }
    },
  );
}

function chooseNote(section, materialId, entries, trigger) {
  const pending = new AbortController();
  const dialog = document.createElement("dialog");
  dialog.className = "dialog dialog--sm pdf-note-chooser";
  dialog.setAttribute("closedby", "any");
  dialog.setAttribute("aria-label", "选择摘录笔记");
  const heading = document.createElement("h2");
  heading.textContent = "选择摘录笔记";
  const list = document.createElement("ol");
  let chosen;
  const ordered = entries.toSorted(
    (a, b) =>
      a.start - b.start || (a.note.area?.left ?? 0) - (b.note.area?.left ?? 0) || a.end - b.end,
  );
  for (const [i, { note, quote }] of ordered.entries()) {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn--secondary";
    const source = document.createElement("span");
    source.textContent = note.area ? `${quote} ${i + 1}` : quote;
    button.append(source);
    if (note.area) {
      addPreview(button, section, note, pending.signal);
    }
    if (note.content) {
      const body = document.createElement("span");
      body.textContent = note.content;
      button.append(body);
    }
    button.addEventListener("click", () => {
      chosen = note;
      requestCloseDialog(dialog);
    });
    row.append(button);
    list.append(row);
  }
  const close = document.createElement("button");
  close.type = "button";
  close.className = "btn btn--secondary";
  close.textContent = "取消";
  close.addEventListener("click", () => requestCloseDialog(dialog));
  dialog.addEventListener(
    "close",
    () => {
      pending.abort();
      void afterOverlayExit(dialog, () => dialog.remove());
      if (chosen && trigger.isConnected) {
        editNote(materialId, chosen, trigger);
      }
    },
    { once: true },
  );
  dialog.append(heading, list, close);
  document.body.append(dialog);
  openModalDialog(dialog, { trigger });
}

function noteButton(note, type, size) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = `btn btn--tool btn--circle ${type}`;
  trigger.dataset.note = note.id;
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.append(createIcon("message-square", { size }));
  return trigger;
}

// 只改段末的入口，保留文字节点、插图和当前正在编辑的按钮。
export function syncTextNotes(article, material, index) {
  const section = material.sections[index];
  const remaining = new Map(
    [...article.querySelectorAll(".reading-note-anchor")].map((node) => [node.dataset.note, node]),
  );
  let paragraphs;
  for (const note of material.notes.toReversed()) {
    if (note.sectionIndex !== index || !note.quote || note.area) {
      continue;
    }
    const range = note.range ?? uniqueRange(section.paragraphs, note.quote);
    if (!range) {
      continue;
    }
    paragraphs ??= article.querySelectorAll(".reading-paragraph");
    const paragraph = paragraphs[range.endParagraph];
    let trigger = remaining.get(note.id);
    if (!trigger) {
      trigger = noteButton(note, "reading-note-anchor", "xs");
      trigger.title = "查看笔记";
      trigger.setAttribute("aria-label", `编辑摘录笔记 · ${note.quote.slice(0, 20)}`);
      // 行内图后仍可能有正文。气泡接在最后一段文字或标注后，段尾插图前。
      const lastText = [...paragraph.childNodes].findLast((node) => node.textContent);
      paragraph.insertBefore(trigger, lastText?.nextSibling ?? null);
    }
    trigger.onclick = () => editNote(material.id, note, trigger);
    remaining.delete(note.id);
  }
  for (const button of remaining.values()) {
    button.remove();
  }
}

function syncMarginButton(trigger, group, section, materialId) {
  const { top, entries } = group;
  const single = entries.length === 1 ? entries[0] : null;
  trigger.style.setProperty("--_note-y", `${top}px`);
  trigger.title = single ? "查看笔记" : `查看 ${entries.length} 条摘录笔记`;
  trigger.setAttribute(
    "aria-label",
    single ? `编辑摘录笔记 · ${single.quote.slice(0, 20)}` : trigger.title,
  );
  const count = trigger.querySelector(".pdf-note-count");
  if (single) {
    count?.remove();
  } else {
    const badge = count ?? document.createElement("span");
    badge.className = "pdf-note-count";
    badge.textContent = entries.length;
    if (!count) {
      trigger.append(badge);
    }
  }
  trigger.onclick = () => {
    if (single) {
      editNote(materialId, single.note, trigger);
    } else {
      chooseNote(section, materialId, entries, trigger);
    }
  };
}

function groupEntries(entries, scale, height, midlines) {
  for (const entry of entries) {
    entry.y = entry.note.area ? ((entry.start + entry.end) * height) / 20000 : midlines[entry.line];
  }
  const groups = [];
  for (const entry of entries.sort((a, b) => a.y - b.y)) {
    const top = Math.max(0, Math.min(entry.y * scale - 16, height * scale - 32));
    const previous = groups.at(-1);
    if (previous && top - previous.top < 36) {
      previous.entries.push(entry);
    } else {
      groups.push({ top, entries: [entry] });
    }
  }
  return groups;
}

// 正文和图片按原页坐标定位，按钮保持固定尺寸。页面缩小时合并间距不足的相邻入口。
export function pageMargin(material, index) {
  const section = material.sections[index];
  const entries = [];
  for (const note of material.notes) {
    if (note.sectionIndex !== index) {
      continue;
    }
    if (note.area) {
      entries.push({ note, quote: "图片摘录", start: note.area.top, end: note.area.bottom });
    } else if (note.quote) {
      const range = note.range ?? uniqueRange(section.paragraphs, note.quote);
      if (range) {
        const line =
          range.endParagraph + Number(!section.pdf && section.paragraphs[0] !== section.title);
        const start = section.paragraphs
          .slice(0, range.startParagraph)
          .reduce((offset, text) => offset + text.length + 1, range.startOffset);
        entries.push({ note, quote: note.quote, line, start, end: start + note.quote.length });
      }
    }
  }
  if (!entries.length) {
    return null;
  }
  return (host, scale, height, midlines) => {
    const groups = groupEntries(entries, scale, height, midlines);
    const remaining = new Map(
      [...host.querySelectorAll(".pdf-note-anchor")].map((node) => [node.dataset.note, node]),
    );
    let next = null;
    for (const group of groups.reverse()) {
      const note = group.entries[0].note;
      const trigger = remaining.get(note.id) ?? noteButton(note, "pdf-note-anchor", "sm");
      syncMarginButton(trigger, group, section, material.id);
      if (!trigger.parentNode) {
        host.insertBefore(trigger, next);
      } else if (trigger.nextElementSibling !== next) {
        host.moveBefore(trigger, next);
      }
      next = trigger;
      remaining.delete(note.id);
    }
    for (const button of remaining.values()) {
      button.remove();
    }
  };
}
