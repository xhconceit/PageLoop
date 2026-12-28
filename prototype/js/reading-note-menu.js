import { createNotesPanel } from "./components/notes-panel.js";
import { createIcon } from "./icons.js";

function option(icon, label, run) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = "btn btn--tool";
  item.append(createIcon(icon, { size: "md" }), label);
  item.addEventListener("click", run);
  return item;
}

export function createReadingNoteMenu({ choose, read, editInk, getMaterial, getInkPages }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--tool btn--sm reading-note-trigger";
  button.append(createIcon("pencil-line"), "笔记", createIcon("chevron-down", { size: "xs" }));

  const popover = document.createElement("div");
  popover.id = "reader-note-popover";
  popover.className = "popover-panel popover-panel--notes";
  popover.popover = "auto";
  popover.setAttribute("role", "group");
  popover.setAttribute("aria-label", "笔记工具");
  button.setAttribute("popovertarget", popover.id);

  function close() {
    if (popover.matches(":popover-open")) {
      popover.hidePopover();
    }
  }

  function run(action) {
    close();
    choose(action);
  }

  const tools = document.createElement("div");
  tools.className = "reading-note-tools";
  const text = option("file-text", "文字笔记", () => run("text"));
  text.setAttribute("aria-haspopup", "dialog");
  const ink = option("pen-tool", "批注", () => run("ink"));
  ink.title = "自由书写、框选截图或添加文字";
  const hint = document.createElement("p");
  hint.className = "t-caption";
  hint.textContent = "批注会切回原版阅读";
  tools.append(text, ink, hint);

  const panel = createNotesPanel({
    read(material, note) {
      close();
      read(material, note);
    },
    editInk(index) {
      close();
      editInk(index);
    },
    edit(materialId, trigger, note) {
      const restore = panel.position(trigger);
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
  popover.append(tools, panel.scopes, panel.scroll);

  // 底栏始终从本页开始。资料库直达全书，列表内编辑后恢复原来的范围和位置。
  let pending = null;
  function open(position) {
    pending = position;
    button.focus({ preventScroll: true });
    popover.showPopover({ source: button });
    panel.focus(position);
  }

  popover.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") {
      panel.open(getMaterial(), getInkPages(), pending);
      pending = null;
    } else {
      // 隐藏后无法重置滚动位置。
      panel.scroll.scrollTop = 0;
    }
  });
  // 等浏览器把焦点还给入口，再释放可能仍持有焦点的列表按钮。
  popover.addEventListener("toggle", (event) => {
    if (event.newState === "closed") {
      panel.close();
    }
  });

  return {
    button,
    popover,
    close,
    showBook: () => open({ all: true }),
    sync({ pdf, reflow, editing, writing }) {
      text.title = editing ? "编辑文字笔记" : "添加文字笔记";
      ink.hidden = !pdf;
      ink.setAttribute("aria-pressed", String(writing));
      hint.hidden = !pdf || !reflow;
    },
  };
}
