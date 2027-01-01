import { createNotesPanel } from "./components/notes-panel.js";
import { afterOverlayExit } from "./dialog.js";
import { createIcon } from "./icons.js";

export function createReadingNoteMenu({
  annotate,
  read,
  editInk,
  removeNote,
  removeMark,
  getMaterial,
  getInkPages,
}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--tool btn--circle reading-note-trigger";
  button.setAttribute("aria-label", "标注与笔记");
  button.title = "标注与笔记";
  button.append(createIcon("notebook-pen"));

  const annotateButton = document.createElement("button");
  annotateButton.type = "button";
  annotateButton.className = "btn btn--tool btn--circle reading-annotate-trigger";
  annotateButton.setAttribute("aria-label", "批注");
  annotateButton.append(createIcon("pen-tool"));
  annotateButton.addEventListener("click", () => {
    close();
    annotate();
  });

  const popover = document.createElement("div");
  popover.id = "reader-note-popover";
  popover.className = "popover-panel popover-panel--notes";
  popover.popover = "auto";
  popover.setAttribute("role", "group");
  popover.setAttribute("aria-label", "标注与笔记");
  button.setAttribute("popovertarget", popover.id);

  function close() {
    if (popover.matches(":popover-open")) {
      popover.hidePopover();
    }
  }

  let currentAll = false;
  function refresh() {
    if (popover.matches(":popover-open")) {
      currentAll = panel.position(document.activeElement).all;
      const top = panel.scroll.scrollTop;
      panel.open(getMaterial(), getInkPages(), { all: currentAll });
      panel.scroll.scrollTop = top;
      panel.scopes.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
  }

  const panel = createNotesPanel({
    read(material, note) {
      close();
      read(material, note);
    },
    editInk(index) {
      close();
      editInk(index);
    },
    removeNote(materialId, noteId) {
      if (removeNote(materialId, noteId)) {
        refresh();
      }
    },
    removeMark(materialId, highlightId) {
      if (removeMark(materialId, highlightId)) {
        refresh();
      }
    },
    edit(materialId, trigger, note) {
      const restore = panel.position(trigger);
      currentAll = restore.all;
      const route = location.hash;
      const restoreFocus = () => {
        if (
          route === location.hash &&
          button.checkVisibility() &&
          getMaterial()?.id === materialId
        ) {
          open(restore);
        }
      };
      // 编辑时原生弹窗会关闭浮层并释放列表，用持久的浮层节点标记弹窗归属。
      window.dispatchEvent(
        new CustomEvent("pl:open-note-dialog", {
          detail: { ...note, trigger: popover, materialId, restoreFocus },
        }),
      );
    },
  });
  popover.append(panel.scopes, panel.scroll);

  // 底栏始终从本页开始。资料库直达全书，列表内编辑后恢复原来的范围和位置。
  let pending = null;
  function open(position) {
    pending = position;
    currentAll = Boolean(position?.all);
    button.focus({ preventScroll: true });
    popover.showPopover({ source: button });
    panel.focus(position);
  }

  popover.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") {
      currentAll = Boolean(pending?.all);
      panel.open(getMaterial(), getInkPages(), pending);
      pending = null;
    }
  });
  // 等浏览器把焦点还给入口，再释放可能仍持有焦点的列表按钮。
  popover.addEventListener("toggle", (event) => {
    if (event.newState === "open") {
      if (!popover.contains(document.activeElement)) {
        panel.scroll.scrollTop = 0;
        panel.scopes.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      }
    } else if (event.newState === "closed") {
      void afterOverlayExit(popover, panel.close);
    }
  });

  return {
    button,
    annotateButton,
    popover,
    close,
    refresh,
    showBook: () => open({ all: true }),
    sync({ pdf, reflow, writing }) {
      annotateButton.hidden = !pdf;
      annotateButton.setAttribute("aria-pressed", String(writing));
      annotateButton.title = reflow
        ? "在原版页面上圈画、荧光笔或框选（会切回原版阅读）"
        : "在页面上圈画、荧光笔或框选，可按需写笔记";
    },
  };
}
