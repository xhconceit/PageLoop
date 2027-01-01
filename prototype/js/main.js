import { setFeedbackRole } from "./ui/feedback.js";
import { downloadQuizTemplate, registerDialogs } from "./components/pl-dialogs.js";
import { registerLibraryView } from "./components/pl-library-view.js";
import { registerReaderView } from "./components/pl-reader-view.js";
import { registerRecoveryView } from "./components/pl-recovery-view.js";
import { observeDeviceBounds } from "./device-bounds.js";
import { renderSnapshotDetails } from "./components/snapshot-details.js";
import { setDialogPage } from "./dialog.js";
import { createBanner, createButton, createIcon } from "./ui/index.js";
import { registerLeaveDialog } from "./leave-dialog.js";
import {
  createRouter,
  linkHref,
  navigateTo,
  restoreScrollPosition,
  saveScrollPosition,
  setRouteLink,
} from "./router.js";
import {
  cancelBackupTask,
  clearRecoveredBanner,
  discardsDemoChanges,
  getMaterialById,
  getState,
  libraryPlatform,
  librarySwitchBlocker,
  publishBackupSnapshot,
  retryPersist,
  STORAGE_CONFLICT,
  saveStatus,
  subscribe,
  switchDemoPreview,
  switchLibraryPlatform,
} from "./store.js";
import { createThemeButton, isDarkTheme, syncThemeScope, toggleTheme } from "./theme.js";

function readCssPx(varName) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mountStaticIcons() {
  const slots = document.querySelectorAll("[data-icon-slot]");
  for (const slot of slots) {
    const name = slot.getAttribute("data-icon-slot");
    if (name) {
      slot.replaceChildren(createIcon(name, { size: name === "chevron-left" ? "sm" : "xs" }));
    }
  }
}

function showToast({
  message,
  tone = "neutral",
  undoLabel = "",
  onUndo = null,
  returnFocus = document.activeElement,
}) {
  const region = document.querySelector("[data-toast-region]");
  if (!region) {
    return;
  }
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.dataset.tone = tone;
  setFeedbackRole(toast, tone === "error" ? "alert" : "status");

  const text = document.createElement("span");
  text.textContent = message;
  toast.append(text);

  if (undoLabel && typeof onUndo === "function") {
    const undoBtn = createButton({ variant: "link", size: "xs" }, undoLabel);
    undoBtn.addEventListener("click", () => {
      onUndo();
      toast.remove();
      if (document.activeElement === document.body && returnFocus?.isConnected) {
        returnFocus.focus({ preventScroll: true });
      }
    });
    toast.append(undoBtn);
  }

  region.replaceChildren(toast);
  const dismiss = () => {
    if (toast.isConnected && !toast.contains(document.activeElement) && !toast.matches(":hover")) {
      toast.remove();
    }
  };
  const timeout = undoLabel ? 10000 : 4500;
  let timer = window.setTimeout(dismiss, timeout);
  const extend = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(dismiss, timeout);
  };
  toast.addEventListener("focusout", extend);
  toast.addEventListener("pointerleave", extend);
}

function syncThemeButton(dark = isDarkTheme()) {
  for (const btn of document.querySelectorAll('[data-action="toggle-theme"]')) {
    btn.setAttribute("aria-pressed", String(dark));
    btn.title = dark ? "切换到浅色模式" : "切换到深色模式";
  }
  for (const item of document.querySelectorAll('[data-action="set-theme"]')) {
    const isTarget = item.dataset.themeTarget === (dark ? "dark" : "light");
    item.setAttribute("aria-pressed", String(isTarget));
  }
}

function syncRouteMenu(view) {
  const targetMap = {
    library: "/library",
    reader: "/library",
    recovery: "/recovery",
    components: "/components",
  };
  const activeTarget = targetMap[view] || "/library";
  for (const item of document.querySelectorAll('[data-action="set-route"]')) {
    item.setAttribute("aria-pressed", String(item.dataset.routeTarget === activeTarget));
  }
}

function initDraggableDemoFab(corner, fab, popover) {
  if (!corner || !fab || !popover) {
    return;
  }
  const margin = readCssPx("--space-4");
  const gap = readCssPx("--space-2");
  const narrow = window.matchMedia("(width < 960px)");
  let edge = "right";
  let positionedByUser = false;
  let posX = 0;
  let posY = 0;

  const applyFabPosition = () => {
    if (fab.hidden) {
      return;
    }
    const rect = fab.getBoundingClientRect();
    const fabW = rect.width;
    const fabH = rect.height;
    const maxY = Math.max(margin, window.innerHeight - fabH - margin);
    if (positionedByUser) {
      posY = Math.max(margin, Math.min(posY, maxY));
    } else if (narrow.matches) {
      // 阅读时停靠在底栏按钮外侧的空隙，避免遮住正文行尾。
      const toolbar = document.querySelector(".mobile-study-bar")?.getBoundingClientRect();
      posY = toolbar?.height
        ? toolbar.top + (toolbar.height - fabH) / 2
        : (window.innerHeight - fabH) / 2;
    } else {
      posY = maxY;
    }
    posX = edge === "left" ? 0 : Math.max(0, window.innerWidth - fabW);
    corner.dataset.edge = edge;
    fab.dataset.edge = edge;
    corner.style.setProperty("--_fab-x", `${Math.round(posX)}px`);
    corner.style.setProperty("--_fab-y", `${Math.round(posY)}px`);

    if (!popover.matches(":popover-open")) {
      return;
    }
    // 按钮还在过渡时，浮层也应按目标位置贴边。
    const { width: panelW, height: panelH } = popover.getBoundingClientRect();
    const idealX = edge === "left" ? posX + fabW + gap : posX - panelW - gap;
    const idealY = posY + (fabH - panelH) / 2;
    const x = Math.max(margin, Math.min(idealX, window.innerWidth - panelW - margin));
    const y = Math.max(margin, Math.min(idealY, window.innerHeight - panelH - margin));
    popover.style.setProperty("--_panel-x", `${Math.round(x)}px`);
    popover.style.setProperty("--_panel-y", `${Math.round(y)}px`);
  };

  applyFabPosition();
  window.addEventListener("resize", applyFabPosition);

  let pointerId = null;
  let startClientX = 0;
  let startClientY = 0;
  let startX = 0;
  let startY = 0;
  let moved = false;

  fab.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) {
      return;
    }
    pointerId = event.pointerId;
    startClientX = event.clientX;
    startClientY = event.clientY;
    startX = posX;
    startY = posY;
    moved = false;
    fab.setPointerCapture(pointerId);
  });

  fab.addEventListener("pointermove", (event) => {
    if (pointerId !== event.pointerId) {
      return;
    }
    const dx = event.clientX - startClientX;
    const dy = event.clientY - startClientY;
    if (!moved && Math.hypot(dx, dy) > gap) {
      moved = true;
      corner.dataset.dragging = "true";
      fab.dataset.dragging = "true";
      if (popover.matches(":popover-open")) {
        popover.hidePopover();
      }
    }
    if (!moved) {
      return;
    }
    const rect = fab.getBoundingClientRect();
    posX = Math.max(0, Math.min(startX + dx, window.innerWidth - rect.width));
    posY = Math.max(margin, Math.min(startY + dy, window.innerHeight - rect.height - margin));
    corner.style.setProperty("--_fab-x", `${Math.round(posX)}px`);
    corner.style.setProperty("--_fab-y", `${Math.round(posY)}px`);
  });

  const finishDrag = (event) => {
    if (pointerId !== event.pointerId) {
      return;
    }
    pointerId = null;
    if (moved) {
      positionedByUser = true;
      const rect = fab.getBoundingClientRect();
      edge = posX + rect.width / 2 < window.innerWidth / 2 ? "left" : "right";
      delete corner.dataset.dragging;
      delete fab.dataset.dragging;
      applyFabPosition();
    }
  };

  fab.addEventListener("pointerup", finishDrag);
  fab.addEventListener("pointercancel", finishDrag);

  popover.addEventListener("toggle", () => {
    fab.setAttribute("aria-expanded", String(popover.matches(":popover-open")));
  });

  fab.addEventListener("click", () => {
    if (moved) {
      moved = false;
      return;
    }
    if (popover.matches(":popover-open")) {
      popover.hidePopover();
    } else {
      popover.showPopover();
      applyFabPosition();
    }
  });
  return applyFabPosition;
}

const DEMO_MODES = {
  "demo-new-user": "empty",
  "demo-seeded": "seeded",
  "demo-error": "error",
  "demo-exit": null,
};

function syncStateMenu(state) {
  document.querySelector("[data-own-library]").hidden = Boolean(state.demoPreview);
  document.querySelector('[data-action="demo-exit"]').hidden = !state.demoPreview;
  const reset = document.querySelector('[data-action="demo-reset"]');
  reset.disabled = !state.demoPreview;
  reset.title = reset.disabled ? "请先选择演示场景" : "清空演示资料，返回新用户状态";
  for (const item of document.querySelectorAll(
    '[data-action="demo-new-user"], [data-action="demo-seeded"], [data-action="demo-error"]',
  )) {
    item.setAttribute("aria-pressed", String(DEMO_MODES[item.dataset.action] === state.demoPreview));
  }
}

function renderBackupProgress(slot, state) {
  const { backupState } = state;
  if (!slot) {
    return;
  }
  if (!backupState || backupState.phase === "idle" || backupState.phase === "confirm") {
    slot.hidden = true;
    slot.replaceChildren();
    return;
  }
  slot.hidden = false;
  const bar = document.createElement("section");
  bar.className = "backup-progress";
  bar.setAttribute("aria-label", "资料库备份");

  const body = document.createElement("div");
  body.className = "backup-progress__body";
  const msg = document.createElement("p");
  msg.className = "backup-progress__msg";
  setFeedbackRole(msg, backupState.phase === "failed" ? "alert" : "status");

  if (backupState.phase === "validating") {
    msg.textContent = "正在试读备份中的教材、题库和学习记录。现在可以继续编辑。";
  } else if (backupState.phase === "publishing") {
    msg.textContent = "正在写入并核对备份文件…";
  } else if (backupState.phase === "review") {
    msg.textContent = "备份校验通过。请核对快照，生成快照后的修改不在本次备份中。";
  } else if (backupState.phase === "complete") {
    msg.dataset.tone = "success";
    msg.textContent = backupState.message || "已发起 ZIP 备份下载，请到浏览器下载列表核对。";
  } else {
    msg.dataset.tone = "error";
    msg.textContent = backupState.message || "备份未能完成。";
  }
  body.append(msg);
  if (backupState.summary) {
    body.append(renderSnapshotDetails(backupState.summary));
  }
  if (["validating", "review", "publishing"].includes(backupState.phase)) {
    const hint = document.createElement("p");
    hint.className = "backup-progress__hint";
    setFeedbackRole(hint);
    hint.textContent = "请在备份任务结束后关闭或刷新窗口。";
    body.append(hint);
  }

  bar.append(body, createBackupActions(backupState));
  slot.replaceChildren(bar);
}

function createBackupActions(backupState) {
  const dismiss = () => {
    cancelBackupTask();
    document.querySelector('[data-action="open-backup"]')?.focus({ preventScroll: true });
  };
  const actions = document.createElement("div");
  actions.className = "backup-progress__actions";
  if (backupState.phase === "validating" || backupState.phase === "review") {
    const cancelBtn = createButton({ variant: "secondary", size: "sm" }, "取消备份");
    cancelBtn.addEventListener("click", dismiss);
    actions.append(cancelBtn);
  }
  if (["review", "publishing"].includes(backupState.phase)) {
    const exportBtn = createButton({ variant: "primary", size: "sm" }, "确认导出");
    exportBtn.disabled = backupState.phase === "publishing";
    exportBtn.title = "备份仅可在当前版本恢复";
    exportBtn.addEventListener("click", () => publishBackupSnapshot());
    actions.append(exportBtn);
  }
  if (backupState.phase === "complete" || backupState.phase === "failed") {
    const closeBtn = createButton({ variant: "secondary", size: "sm" }, "关闭提示");
    closeBtn.addEventListener("click", dismiss);
    actions.append(closeBtn);
  }

  return actions;
}

function renderStorageNotice(slot, state) {
  if (!slot) {
    return;
  }
  if (state.storageError && !state.loadError) {
    slot.hidden = false;
    const msg = document.createElement("div");
    msg.append("学习记录尚未保存。", state.storageError);
    if (state.storageError !== STORAGE_CONFLICT) {
      const retryBtn = createButton({ variant: "link", size: "sm" }, "重试保存");
      retryBtn.addEventListener("click", async () => {
        if (retryBtn.hasAttribute("aria-busy")) {
          return;
        }
        retryBtn.setAttribute("aria-busy", "true");
        retryBtn.textContent = "正在保存";
        try {
          await retryPersist();
        } finally {
          retryBtn.removeAttribute("aria-busy");
          retryBtn.textContent = "重试保存";
        }
      });
      msg.append(retryBtn);
    }
    slot.replaceChildren(createBanner({ variant: "error" }, msg));
    return;
  }
  if (state.recoveredBanner) {
    slot.hidden = false;
    const msg = document.createElement("span");
    const result = state.recoveredBanner === "rollback" ? "旧库回退成功" : "资料库恢复成功";
    msg.textContent = `${result}。已重新打开全部学习记录，可以继续学习。`;
    const closeBtn = createButton({ variant: "link", size: "xs" }, "关闭");
    closeBtn.addEventListener("click", () => clearRecoveredBanner());
    slot.replaceChildren(createBanner({ variant: "success" }, msg, closeBtn));
    return;
  }
  slot.hidden = true;
  slot.replaceChildren();
}

function savingErrorOnly(state) {
  return Boolean(state.storageError) && !Object.keys(state.noteDrafts).length;
}

function savingWarning(state) {
  if (state.simulatedError) {
    return "已暂停自动保存";
  }
  if (savingErrorOnly(state)) {
    return "尚未保存";
  }
  return Object.keys(state.noteDrafts).length ? "笔记草稿未保存" : "";
}

function bootstrap() {
  registerLibraryView();
  registerReaderView();
  registerRecoveryView();
  registerDialogs();
  registerLeaveDialog();
  document.querySelector("[data-theme-button]").replaceWith(createThemeButton());
  mountStaticIcons();

  const appHeader = document.querySelector("[data-app-header]");
  const backupSlot = document.querySelector("[data-backup-progress]");
  const storageSlot = document.querySelector("[data-storage-notice]");
  const libraryView = document.querySelector("pl-library-view");
  const readerView = document.querySelector("pl-reader-view");
  const recoveryView = document.querySelector("pl-recovery-view");
  const navBackLink = document.querySelector("[data-nav-back]");
  const saveIndicator = document.querySelector("[data-save-indicator]");
  const headerTitle = document.querySelector("[data-header-title]");
  const appName = headerTitle.textContent;
  const demoCorner = document.querySelector("[data-demo-corner]");
  const demoFab = document.querySelector("[data-demo-fab]");
  const demoPopover = document.getElementById("demo-controls-popover");

  const updateDemoPosition = initDraggableDemoFab(demoCorner, demoFab, demoPopover);

  let currentRouteTitle = appName;
  let importOpen = false;
  let feedback;
  let feedbackTimer;
  let nextFeedback;

  function syncHeaderTitle() {
    const subject = !importOpen && feedback?.subject;
    const title = importOpen ? "循页 · 导入学习资料" : feedback?.message || currentRouteTitle;
    if (subject) {
      const label = document.createElement("span");
      label.className = "app-header__subject";
      label.textContent = subject;
      headerTitle.replaceChildren(label, title);
    } else if (headerTitle.firstElementChild || headerTitle.textContent !== title) {
      headerTitle.textContent = title;
    }
    headerTitle.title = headerTitle.textContent;
  }

  function clearFeedback() {
    window.clearTimeout(feedbackTimer);
    feedback = null;
    document.querySelector("[data-toast-region]")?.replaceChildren();
  }

  // 普通操作结果在原有标题位置短暂显示。带操作的通知与错误仍保留各自的语义和控件。
  function showFeedback(detail) {
    clearFeedback();
    if (appHeader.hidden || detail.tone === "error" || detail.onUndo || detail.notice) {
      showToast({ ...detail, message: (detail.subject ?? "") + detail.message });
    } else {
      feedback = detail;
      feedbackTimer = window.setTimeout(() => {
        feedback = null;
        syncHeaderTitle();
      }, 3000);
    }
    syncHeaderTitle();
  }

  function navigateWithFeedback(path, message) {
    nextFeedback = { hash: `#${path}`, message };
    navigateTo(path);
  }

  function showSwitchError(message) {
    const hint = backupSlot.querySelector(".backup-progress__hint");
    if (!backupSlot.hidden && hint) {
      // 就地提示，避免浮层挡住取消、导出按钮。
      setFeedbackRole(hint, "alert");
      hint.dataset.tone = "error";
      hint.textContent = message + "备份期间请勿关闭或刷新窗口。";
      return;
    }
    showFeedback({ message, tone: "error" });
  }

  const stage = document.querySelector("[data-device-stage]");
  const updateBounds = observeDeviceBounds(stage);
  const standaloneDesktop = new URLSearchParams(location.search).get("platform") === "desktop";
  const setPlatform = (platform) => {
    const web = platform === "web";
    document.documentElement.dataset.platform = platform;
    stage.dataset.platform = platform;
    demoFab.hidden = web || standaloneDesktop;
    stage.toggleAttribute("data-host-window", standaloneDesktop && !web);
    for (const control of appHeader.querySelectorAll(".btn--header-pill")) {
      control.hidden = web;
    }
    for (const choice of demoPopover.querySelectorAll('[data-action="set-platform"]')) {
      choice.setAttribute("aria-pressed", String(choice.dataset.platform === platform));
    }
  };
  setPlatform(libraryPlatform);

  let lastBackup;
  let lastNotice;
  const leaveDialog = document.getElementById("leave-dialog");
  const backupButton = document.querySelector('[data-action="open-backup"]');
  const restoreButton = document.querySelector('[data-action="open-restore"]');
  const syncPreflight = (s) => {
    const blocked =
      s.simulatedError || Boolean(s.pendingRecovery || s.loadError) ||
      !["idle", "confirm"].includes(s.backupState.phase) || leaveDialog.open;
    backupButton.disabled = blocked || Boolean(s.storageError);
    restoreButton.disabled = blocked || Boolean(s.storageError) || saveStatus() === "saving";
  };
  leaveDialog.addEventListener("toggle", () => syncPreflight(getState()));
  const syncSaving = (s) => {
    syncPreflight(s);
    const warning = savingWarning(s);
    const errorInBanner = standaloneDesktop && savingErrorOnly(s);
    const status = saveStatus();
    saveIndicator.hidden =
      errorInBanner ||
      (!warning && (status === "saved" || status === "saving" || status === "session" || !s.revision));
    saveIndicator.textContent =
      warning ||
      {
        session: "",
        saving: "",
        saved: "",
        failed: "尚未保存",
      }[status];
    if (warning) {
      saveIndicator.dataset.tone = "accent";
    } else {
      delete saveIndicator.dataset.tone;
    }
  };
  let standalonePage = false;
  const syncFromStore = (s, meta) => {
    syncThemeScope(libraryPlatform, Boolean(s.demoPreview));
    if (meta?.reason === "cleanup-error") {
      showFeedback({ message: "部分未使用的图片未能清理，请稍后重新打开资料库。", tone: "error" });
    }
    appHeader.hidden = standalonePage || Boolean(s.simulatedError || s.pendingRecovery);
    demoFab.disabled = Boolean(s.pendingRecovery);
    syncSaving(s);
    if (appHeader.hidden) {
      backupSlot.hidden = storageSlot.hidden = true;
      lastBackup = lastNotice = undefined;
      return;
    }
    const backup = s.backupState;
    const notice = s.storageError || s.recoveredBanner || null;
    if (lastBackup !== backup) {
      renderBackupProgress(backupSlot, s);
    }
    if (lastNotice !== notice) {
      if (s.storageError) {
        clearFeedback();
        syncHeaderTitle();
      }
      renderStorageNotice(storageSlot, s);
    }
    lastBackup = backup;
    lastNotice = notice;
  };

  syncFromStore(getState());
  syncThemeButton();
  subscribe(syncFromStore);

  const showPlatformLibrary = (platform) => {
    const url = new URL(location.href);
    if (platform === "web" || standaloneDesktop) {
      url.searchParams.set("platform", platform);
    } else {
      url.searchParams.delete("platform");
    }
    url.hash = "/library";
    history.replaceState(history.state, "", url);
    navigateTo("/library");
  };
  window.addEventListener("popstate", () => {
    // 切换平台后返回旧历史项时，书籍编号可能在另一端对应完全不同的资料。
    const web = new URLSearchParams(location.search).get("platform") === "web";
    if (web !== (stage.dataset.platform === "web")) {
      showPlatformLibrary(stage.dataset.platform);
    }
  });

  window.addEventListener("pl:import-dialog-toggle", (event) => {
    importOpen = Boolean(event.detail?.open);
    if (importOpen) {
      clearFeedback();
    }
    syncHeaderTitle();
  });

  const skipLink = document.querySelector(".skip-link");
  skipLink?.addEventListener("click", (event) => {
    event.preventDefault();
    const main = document.getElementById("main-content");
    main?.focus({ preventScroll: true });
  });

  // Chrome 会把留白处的轻触吸附到附近按钮，连 click 坐标也会改变。
  // 在按下时核对弹窗内的实际落点，只拦截这一次触摸产生的误操作。
  let missedTouchId = null;
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType !== "touch" || !event.isPrimary || !(event.target instanceof Element)) {
        return;
      }
      missedTouchId = null;
      const control = event.target.closest("button, a[href], summary, label");
      if (!control?.closest("dialog[open], :popover-open, .selection-popover")) {
        return;
      }
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      if (!control.contains(hit)) {
        // 阻止兼容鼠标事件把焦点移到相邻的确认按钮。
        event.preventDefault();
        missedTouchId = event.pointerId;
      }
    },
    true,
  );

  // 禁用控件同时拦截点击与键盘激活。
  document.addEventListener(
    "click",
    (event) => {
      if (
        (event.pointerType === "touch" && event.pointerId === missedTouchId) ||
        (event.target instanceof Element && event.target.closest('[aria-disabled="true"]'))
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (
        (event.key === "Enter" || event.key === " ") &&
        event.target instanceof Element &&
        event.target.closest('[aria-disabled="true"]')
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );

  // 退场期间保留当前菜单的布局，下次打开前再同步预览选项。
  demoPopover.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") {
      syncStateMenu(getState());
    }
  });

  // Web 模式让出完整视口。键盘可随时唤回演示工具，关闭面板后自动收起。
  demoPopover.addEventListener("toggle", (event) => {
    if (event.newState === "closed" && (stage.dataset.platform === "web" || standaloneDesktop)) {
      demoFab.hidden = true;
    }
  });
  window.addEventListener("keydown", (event) => {
    if (
      !event.altKey ||
      !event.shiftKey ||
      event.code !== "KeyD" ||
      event.repeat ||
      document.querySelector("dialog[open]")
    ) {
      return;
    }
    event.preventDefault();
    demoFab.hidden = false;
    demoFab.click();
    if (demoPopover.matches(":popover-open")) {
      demoPopover.querySelector("button").focus({ preventScroll: true });
    }
  });

  const actions = {
    "toggle-theme": () => syncThemeButton(toggleTheme()),
    "set-theme": (el) => {
      if ((el.dataset.themeTarget === "dark") !== isDarkTheme()) {
        syncThemeButton(toggleTheme());
      }
    },
    "set-route": (el) => {
      demoPopover.hidePopover();
      navigateTo(el.dataset.routeTarget || "/library");
    },
    "set-platform": (el) => {
      demoPopover.hidePopover();
      const { platform } = el.dataset;
      if (platform === stage.dataset.platform) {
        return;
      }
      const error = switchLibraryPlatform(platform);
      if (error) {
        showSwitchError(error);
        return;
      }
      setPlatform(platform);
      showPlatformLibrary(platform);
    },
    "set-device": (el) => {
      const target = el.dataset.deviceTarget || "full";
      stage.dataset.device = target;
      updateBounds();
      updateDemoPosition?.();
      for (const item of document.querySelectorAll('[data-action="set-device"]')) {
        item.setAttribute("aria-pressed", String(item.dataset.deviceTarget === target));
      }
    },
    "demo-reset": () => {
      demoPopover.hidePopover();
      const blocker = librarySwitchBlocker();
      if (blocker) {
        showSwitchError(blocker);
        return;
      }
      window.dispatchEvent(
        new CustomEvent("pl:open-confirm", {
          detail: {
            title: "重置演示资料？",
            message: "将清空当前演示的资料、学习记录和草稿，回到新用户状态。你的资料库不受影响。",
            danger: true,
            trigger: demoFab,
            confirmLabel: "确认重置",
            onConfirm: () => {
              const error = switchDemoPreview("empty", { reset: true });
              if (error) {
                showSwitchError(error);
                return;
              }
              navigateWithFeedback("/library", "演示资料已重置");
            },
          },
        }),
      );
    },
    "download-template": () => {
      downloadQuizTemplate();
      demoPopover.hidePopover();
      showFeedback({ message: "已开始下载题库模板 JSON", tone: "success" });
    },
  };
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const trigger = event.target.closest("[data-action]");
    const action = trigger?.dataset.action;
    if (Object.hasOwn(actions, action)) {
      actions[action](trigger);
    } else if (Object.hasOwn(DEMO_MODES, action)) {
      demoPopover.hidePopover();
      const mode = DEMO_MODES[action];
      if (getState().demoPreview === mode) {
        return;
      }
      const current = getState();
      const changeDemo = () => {
        if (getState().generation !== current.generation || getState().demoPreview !== current.demoPreview) {
          return;
        }
        const error = switchDemoPreview(mode);
        if (error) {
          showSwitchError(error);
          return;
        }
        navigateTo("/library");
      };
      if (discardsDemoChanges(mode)) {
        window.dispatchEvent(
          new CustomEvent("pl:open-confirm", {
            detail: {
              title: mode ? "切换演示场景？" : "退出演示预览？",
              message: "当前演示中的修改和草稿将丢失。你的个人资料库不受影响。",
              confirmLabel: mode ? "放弃修改并切换" : "放弃修改并退出",
              danger: true,
              trigger: demoFab,
              onConfirm: changeDemo,
            },
          }),
        );
      } else {
        changeDemo();
      }
    } else if (["open-import", "open-backup", "open-restore"].includes(action)) {
      window.dispatchEvent(new CustomEvent(`pl:${action}`, { detail: { trigger } }));
    }
  });

  window.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "o") {
      event.preventDefault();
      if (
        standalonePage ||
        document.querySelector("dialog[open]") ||
        getState().simulatedError ||
        getState().pendingRecovery
      ) {
        return;
      }
      window.dispatchEvent(
        new CustomEvent("pl:open-import", { detail: { trigger: document.activeElement } }),
      );
    }
  });

  window.addEventListener("pl:theme-change", (event) => {
    syncThemeButton(Boolean(event.detail?.dark));
  });

  window.addEventListener("pl:toast", (event) => {
    if (event.detail?.message) {
      showFeedback(event.detail);
    }
  });

  window.addEventListener("pl:material-imported", (event) => {
    const material = event.detail?.material;
    if (material) {
      const announce = !standaloneDesktop && stage.dataset.platform !== "web" && !getState().storageError;
      navigateWithFeedback(`/reader/${material.id}`, announce ? "已导入" : "");
    }
  });

  const pages = { library: libraryView, recovery: recoveryView };
  function showPageTitle(route, isInitial) {
    skipLink.href = linkHref("#main-content");
    const message = nextFeedback?.hash === location.hash && nextFeedback.message;
    nextFeedback = null;
    clearFeedback();
    if (standalonePage) {
      document.title =
        route.view === "recovery" ? "恢复维护 · 循页 PageLoop" : "基础组件 · 循页 PageLoop";
      return;
    }
    const reading = route.view === "reader";
    navBackLink.hidden = !reading;
    if (reading) {
      const mat = getMaterialById(route.materialId);
      if (!mat) {
        navigateTo("/library");
        return;
      }
      setRouteLink(navBackLink, "/library");
      const target = route.target && {
        quizId: route.target.quizId,
        number: Number(route.target.number),
        persist: !isInitial,
      };
      readerView.open(route.materialId, route.panel, !isInitial, target);
      currentRouteTitle = mat.title;
      document.title = `${mat.title} · 循页 PageLoop`;
    } else {
      currentRouteTitle = appName;
      document.title = "资料库 · 循页 PageLoop";
    }
    if (route.expiredPractice) {
      showFeedback({ message: "练习链接已失效，请从资料库重新选择题库。", tone: "error" });
    } else if (message) {
      showFeedback({ message, tone: "success", notice: reading });
    } else {
      syncHeaderTitle();
    }
  }
  createRouter(async (route, { isInitial, prevKey, nextKey }) => {
    if (getState().pendingRecovery && route.view !== "recovery") {
      navigateTo("/recovery");
      return;
    }
    setDialogPage(nextKey);
    if (pages[prevKey]) {
      saveScrollPosition(prevKey, pages[prevKey].getScrollContainer());
    }
    if (route.view === "components" && !pages.components) {
      // 直达示例页时，等待模块加载期间不要先绘制资料库。
      if (isInitial) {
        appHeader.hidden = true;
        libraryView.setVisible(false);
      }
      const requestedHash = location.hash;
      const { registerComponentsView } = await import("./components/pl-components-view.js");
      if (location.hash !== requestedHash) {
        return;
      }
      registerComponentsView();
      syncThemeButton();
      pages.components = document.querySelector("pl-components-view");
    }
    syncRouteMenu(route.view);
    standalonePage = route.view === "recovery" || route.view === "components";
    syncFromStore(getState());

    // 先关闭阅读抽屉，再让新页面接收焦点。
    if (route.view !== "reader") {
      readerView.hide();
    }
    for (const [view, page] of Object.entries(pages)) {
      const visible = route.view === view;
      page.setVisible(visible, visible && !isInitial && !route.example);
    }
    if (route.example) {
      pages.components.showExample(route.example, !isInitial);
    } else if (route.view !== "reader") {
      restoreScrollPosition(nextKey, pages[route.view].getScrollContainer());
    }
    showPageTitle(route, isInitial);
    updateDemoPosition?.();
  });
}

bootstrap();
