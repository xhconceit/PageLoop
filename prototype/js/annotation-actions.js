import { removeReadingEntry } from "./store.js";

function announce(detail) {
  window.dispatchEvent(new CustomEvent("pl:toast", { detail }));
}

export function removeWithUndo(materialId, id, kind) {
  const change = removeReadingEntry(materialId, id, kind);
  if (!change) {
    return false;
  }
  const { target, undo } = change;
  const mark = target.style === "underline" ? "下划线" : "高亮标注";
  const subject = kind === "mark" ? mark : target.area ? "框选标注" : "笔记";
  announce({
    subject,
    message: kind === "mark" ? "已移除" : "已删除",
    undoLabel: "撤销",
    returnFocus: document.querySelector(".reading-note-trigger"),
    onUndo() {
      if (undo()) {
        announce({ subject, message: "已恢复", tone: "success", notice: true });
      } else {
        announce({ message: "记录已变更，无法撤销。请重新查看标注与笔记。", tone: "error" });
      }
    },
  });
  return true;
}
