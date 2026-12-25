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
  if (typeof dialog.requestClose === "function") {
    dialog.requestClose();
  } else {
    dialog.close();
  }
}

export function bindDialogFocusRestore(dialog, signal) {
  if (!(dialog instanceof HTMLDialogElement)) {
    return;
  }
  dialog.addEventListener(
    "close",
    () => {
      const trigger = triggerMap.get(dialog);
      triggerMap.delete(dialog);
      if (trigger && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    },
    { signal },
  );
}
