import { openModalDialog, requestCloseDialog } from "./dialog.js";
import { backupBlocksLeave, getState, retryPersist, STORAGE_CONFLICT } from "./store.js";

function action(label, variant) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn btn--${variant}`;
  button.textContent = label;
  return button;
}

// 只向演示宿主反馈结果。浏览器保留当前页面、笔记草稿和本地资料。
function finish(command) {
  window.dispatchEvent(new CustomEvent("pl:simulated-leave", { detail: { command } }));
}

export function registerLeaveDialog() {
  const controller = new AbortController();
  const { signal } = controller;
  const dialog = document.createElement("dialog");
  dialog.id = "leave-dialog";
  dialog.className = "dialog dialog--sm";
  dialog.setAttribute("closedby", "any");
  dialog.setAttribute("aria-labelledby", "leave-title");
  dialog.setAttribute("aria-describedby", "leave-description");

  const title = document.createElement("h2");
  title.id = "leave-title";
  title.className = "dialog__title";
  const description = document.createElement("p");
  description.id = "leave-description";
  description.className = "dialog-description";
  const footer = document.createElement("div");
  footer.className = "dialog__footer";
  const cancel = action("继续使用", "secondary");
  const retry = action("重试并退出", "primary");
  const discard = action("", "danger");
  footer.append(cancel, discard);
  dialog.append(title, description, footer);
  document.body.append(dialog);

  let previous;
  let command;
  let drafts;
  function showWarning() {
    if (!dialog.open) {
      previous = document.activeElement;
    }
    openModalDialog(dialog, { initialFocus: cancel });
  }
  function warnSave(message) {
    drafts = null;
    title.textContent = "仍有学习记录未确认保存";
    description.textContent = `${message} 现在退出可能丢失最近的更改。`;
    discard.textContent = "放弃未保存的更改并退出";
    if (message === STORAGE_CONFLICT) {
      retry.remove();
    } else {
      discard.before(retry);
    }
    showWarning();
  }
  function warnDraft(current) {
    drafts = current;
    const verb = command === "finish_reload" ? "刷新" : "退出";
    title.textContent = "还有笔记草稿未保存";
    description.textContent = `${verb}后，本窗口所有教材的笔记草稿都会丢失。你可以回到「读书笔记」中继续编辑并保存。`;
    discard.textContent = `放弃笔记草稿并${verb}`;
    retry.remove();
    showWarning();
  }
  let saving = false;
  async function flush(approved) {
    const state = getState();
    if (state.loadError || saving) {
      return;
    }
    // 遇到版本冲突只允许返回核对或模拟离开，禁止重试写入另一个窗口的资料库。
    const fromDialog = dialog.open;
    saving = true;
    const saved = state.storageError !== STORAGE_CONFLICT && (await retryPersist());
    saving = false;
    if (signal.aborted || (fromDialog && !dialog.open)) {
      return;
    }
    if (!saved) {
      if (command === "finish_close") {
        warnSave(getState().storageError);
      } else {
        dialog.close();
      }
      return;
    }
    const current = getState().noteDrafts;
    if (Object.keys(current).length && approved !== current) {
      warnDraft(current);
      return;
    }
    dialog.close();
    finish(command);
  }
  function request(event) {
    if (
      document.documentElement.dataset.platform !== "desktop" ||
      saving ||
      dialog.open ||
      backupBlocksLeave()
    ) {
      return;
    }
    command = event.type === "pageloop-reload" ? "finish_reload" : "finish_close";
    flush();
  }

  window.addEventListener("pageloop-close", request, { signal });
  window.addEventListener("pageloop-reload", request, { signal });
  cancel.addEventListener("click", () => requestCloseDialog(dialog), { signal });
  retry.addEventListener(
    "click",
    () => {
      if (dialog.open && retry.isConnected) {
        flush();
      }
    },
    { signal },
  );
  discard.addEventListener(
    "click",
    () => {
      if (!dialog.open) {
        return;
      }
      if (drafts) {
        flush(drafts);
      } else {
        dialog.close();
        finish(command);
      }
    },
    { signal },
  );
  dialog.addEventListener(
    "close",
    () => {
      if (!dialog.open) {
        if (document.activeElement === document.body && previous?.isConnected) {
          previous.focus({ preventScroll: true });
        }
        previous = null;
        drafts = null;
      }
    },
    { signal },
  );
  return () => {
    controller.abort();
    dialog.close();
    dialog.remove();
  };
}
