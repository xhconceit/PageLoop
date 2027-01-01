import { createIcon } from "./icons.js";
import { createButton } from "./ui/button.js";

const dialogContexts = new WeakMap();
let activePage = "";
let titleSequence = 0;

// 遮罩与内容分别过渡，焦点与轻关闭仍交给原生 dialog。
function attachSurface(dialog, className = "surface-modal") {
  const surface = document.createElement("div");
  surface.className = dialog.className;
  surface.append(...dialog.childNodes);
  dialog.className = className;
  if (surface.classList.contains("dialog--sm")) {
    dialog.classList.add("surface-modal--sm");
  }
  dialog.append(surface);
}

// 内容区可直接放表单、列表或说明；调用方持有这些节点，更新时无需重建弹窗。
export function createDialog({
  title,
  titleId = `dialog-title-${++titleSequence}`,
  description,
  descriptionId = `${titleId}-description`,
  size = "md",
  closedBy = "any",
  className = "surface-modal",
  showClose = false,
  content = [],
  actions = [],
}) {
  const dialog = document.createElement("dialog");
  dialog.className = size === "sm" ? "dialog dialog--sm" : "dialog";
  dialog.closedBy = closedBy;
  const header = document.createElement("div");
  header.className = "dialog__header";
  const heading = document.createElement("h2");
  heading.className = "dialog__title";
  heading.id = titleId;
  heading.textContent = title;
  header.append(heading);
  dialog.setAttribute("aria-labelledby", heading.id);
  let detail = null;
  if (description !== undefined) {
    detail = document.createElement("p");
    detail.id = descriptionId;
    detail.className = "dialog-description";
    detail.textContent = description;
    header.append(detail);
    dialog.setAttribute("aria-describedby", detail.id);
  }
  let closeButton = null;
  if (showClose) {
    const stack = document.createElement("div");
    stack.className = "dialog__heading";
    stack.append(...header.childNodes);
    closeButton = createButton(
      { variant: "tool", shape: "circle", label: "关闭", onClick: () => requestCloseDialog(dialog) },
      createIcon("close", { size: "sm" }),
    );
    header.append(stack, closeButton);
  }
  dialog.append(header, ...content);
  if (actions.length) {
    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    footer.append(...actions);
    dialog.append(footer);
  }
  attachSurface(dialog, className);
  bindDialogFocusRestore(dialog);
  return { dialog, header, heading, detail, closeButton };
}

/**
 * 统一管理原生 <dialog> 打开、关闭与触发源焦点归还。
 * 不手写遮罩点击监听，轻关闭完全交由原生 closedby 属性处理。
 */
export function openModalDialog(dialog, options = {}) {
  if (!(dialog instanceof HTMLDialogElement)) {
    return;
  }
  const { trigger = document.activeElement, initialFocus = null } = options;
  if (!dialog.open) {
    // 快捷键的入口可能是 body。记录打开时的路由，子弹窗继承父弹窗的归属和层级。
    const parent = dialogContexts.get(trigger?.closest("dialog[open]"));
    dialogContexts.set(dialog, {
      trigger,
      page: parent?.page ?? activePage,
      depth: (parent?.depth ?? 0) + 1,
    });
    if (dialog.classList.contains("dialog")) {
      attachSurface(dialog);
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

// 关闭时弹窗和浮层仍可能在淡出。只延后清理画面，焦点归还和任务取消仍在关闭时执行。
export async function afterOverlayExit(overlay, cleanup) {
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const exit = overlay
      .getAnimations()
      .find((animation) => animation.transitionProperty === "display");
    if (exit) {
      await Promise.allSettled([exit.finished]);
    }
  }
  // 快速重开会取消退场，旧回调不能移走当前显示的内容。
  if (!overlay.matches("[open], :popover-open") && !overlay.checkVisibility()) {
    cleanup();
  }
}

// 弹窗可能挂在页面外。离开页面时先收起子弹窗，保留全局退出提示。
export function setDialogPage(page) {
  if (activePage === page) {
    return;
  }
  const dialogs = [...document.querySelectorAll("dialog[open]:not(#leave-dialog)")]
    .filter((dialog) => dialogContexts.get(dialog)?.page === activePage)
    .sort((a, b) => dialogContexts.get(b).depth - dialogContexts.get(a).depth);
  activePage = page;
  for (const dialog of dialogs) {
    requestCloseDialog(dialog);
  }
}

export function bindDialogFocusRestore(dialog, signal) {
  if (!(dialog instanceof HTMLDialogElement)) {
    return;
  }
  // 退场期间仍有布局盒。立即移出键盘与辅助技术的交互范围，重开时恢复。
  dialog.addEventListener(
    "beforetoggle",
    (event) => {
      dialog.inert = event.newState === "closed";
    },
    { signal },
  );
  dialog.addEventListener(
    "close",
    () => {
      // close 会延后派发。弹窗已重开时保留新入口，用户已转去作答时保留新焦点。
      if (dialog.open) {
        return;
      }
      const context = dialogContexts.get(dialog);
      dialogContexts.delete(dialog);
      if (
        context?.page === activePage &&
        document.activeElement === document.body &&
        context.trigger?.isConnected
      ) {
        context.trigger.focus({ preventScroll: true });
      }
    },
    { signal },
  );
}
