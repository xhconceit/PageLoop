const triggerMap = new WeakMap();

/**
 * 统一管理原生 <dialog> 打开、关闭与触发源焦点归还。
 * 不手写遮罩点击监听，轻关闭完全交由原生 closedby 属性处理。
 */
export function openModalDialog(dialog, options = {}) {
  if (!(dialog instanceof HTMLDialogElement)) {
    return;
  }
  const { trigger = document.activeElement, initialFocus = null } = options;
  if (trigger instanceof HTMLElement) {
    triggerMap.set(dialog, trigger);
  }
  if (!dialog.open) {
    if (dialog.classList.contains("dialog")) {
      // 表面和遮罩一起渐显，保持原生焦点管理、Esc 和外部轻关闭。
      const surface = document.createElement("div");
      surface.className = dialog.className;
      surface.append(...dialog.childNodes);
      dialog.className = surface.classList.contains("dialog--sm")
        ? "surface-modal surface-modal--sm"
        : "surface-modal";
      dialog.append(surface);
    }
    dialog.showModal();
  }
  if (initialFocus instanceof HTMLElement) {
    initialFocus.focus({ preventScroll: true });
  }
}

export function requestCloseDialog(dialog) {
  if (!(dialog instanceof HTMLDialogElement) || !dialog.open) {
    return;
  }
  dialog.requestClose();
}

// close 时弹窗仍可能在淡出。只延后清理画面，焦点归还和任务取消仍在关闭时执行。
export async function afterDialogExit(dialog, cleanup) {
  const exit = dialog
    .getAnimations()
    .find((animation) => animation.transitionProperty === "display");
  if (exit) {
    await Promise.allSettled([exit.finished]);
  }
  // 快速重开会取消退场，旧回调不能移走当前显示的内容。
  if (!dialog.open && !dialog.checkVisibility()) {
    cleanup();
  }
}

// 弹窗可能挂在页面外。按触发控件判断归属，保留全局退出提示。
export function closePageDialogs(view) {
  for (const dialog of document.querySelectorAll("dialog[open]:not(#leave-dialog)")) {
    if (view.contains(triggerMap.get(dialog))) {
      requestCloseDialog(dialog);
    }
  }
}

export function bindDialogFocusRestore(dialog, signal) {
  if (!(dialog instanceof HTMLDialogElement)) {
    return;
  }
  dialog.addEventListener(
    "close",
    () => {
      // close 会延后派发。弹窗已重开时保留新入口，用户已转去作答时保留新焦点。
      if (dialog.open) {
        return;
      }
      const trigger = triggerMap.get(dialog);
      triggerMap.delete(dialog);
      if (document.activeElement === document.body && trigger?.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    },
    { signal },
  );
}

export function renderSnapshotDetails(summary) {
  const wrap = document.createElement("div");
  wrap.className = "snapshot-details";
  const line = document.createElement("p");
  const time = document.createElement("time");
  time.dateTime = summary.createdAt;
  time.textContent = new Date(summary.createdAt).toLocaleString("zh-CN");
  line.append(
    "快照时间 ",
    time,
    " · ",
    "来源版本 ",
    String(summary.sourceRevision),
    " · ",
    String(summary.materialCount),
    " 份资料 ·",
    " ",
    String(summary.objectCount),
    " 个独立文件 · 数据共 ",
    summary.totalBytes.toLocaleString("zh-CN"),
    " 字节",
  );
  wrap.append(line);
  if (summary.fileName) {
    wrap.append(Object.assign(document.createElement("p"), { textContent: summary.fileName }));
  }
  return wrap;
}
