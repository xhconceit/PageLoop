import { registerComponentsView } from "./components/pl-components-view.js";
import { downloadQuizTemplate, registerDialogs } from "./components/pl-dialogs.js";
import { registerLibraryView } from "./components/pl-library-view.js";
import { registerReaderView } from "./components/pl-reader-view.js";
import { registerRecoveryView } from "./components/pl-recovery-view.js";
import { observeDeviceBounds } from "./device-bounds.js";
import { renderSnapshotDetails } from "./dialog.js";
import { createIcon } from "./icons.js";
import { registerLeaveDialog } from "./leave-dialog.js";
import { createRouter, navigateTo, restoreScrollPosition, saveScrollPosition } from "./router.js";
import {
  cancelBackupTask,
  clearRecoveredBanner,
  exitDemoPreview,
  getMaterialById,
  getState,
  isSessionOnly,
  loadSeedDemoData,
  publishBackupSnapshot,
  resetDemoData,
  retryPersist,
  STORAGE_CONFLICT,
  saveStatus,
  setEmptyDemoState,
  setSimulatedError,
  subscribe,
  switchLibraryPlatform,
} from "./store.js";
import { initTheme, isDarkTheme, toggleTheme } from "./theme.js";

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
      slot.replaceChildren(
        createIcon(name, { size: ["chevron-left", "panel-left"].includes(name) ? "sm" : "xs" }),
      );
    }
  }
}

function showToast({ message, tone = "neutral", undoLabel = "", onUndo = null }) {
  const region = document.querySelector("[data-toast-region]");
  if (!region) {
    return;
  }
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.dataset.tone = tone;
  toast.setAttribute("role", tone === "error" ? "alert" : "status");

  const text = document.createElement("span");
  text.textContent = message;
  toast.append(text);

  if (undoLabel && typeof onUndo === "function") {
    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.className = "btn btn--link btn--xs";
    undoBtn.textContent = undoLabel;
    undoBtn.addEventListener("click", () => {
      onUndo();
      toast.remove();
    });
    toast.append(undoBtn);
  }

  region.replaceChildren(toast);
  window.setTimeout(() => {
    if (toast.isConnected) {
      toast.remove();
    }
  }, 4500);
}

function syncThemeButton(dark = isDarkTheme()) {
  const btn = document.querySelector('[data-action="toggle-theme"]');
  if (btn) {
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
  let edge = "right";
  const initialRect = fab.getBoundingClientRect();
  let posY = Math.max(margin, window.innerHeight - (initialRect.height || 0) - margin);
  let posX = Math.max(0, window.innerWidth - (initialRect.width || 0));

  const applyFabPosition = () => {
    if (fab.hidden) {
      return;
    }
    const rect = fab.getBoundingClientRect();
    const fabW = rect.width;
    const fabH = rect.height;
    const maxY = Math.max(margin, window.innerHeight - fabH - margin);
    posY = Math.max(margin, Math.min(posY, maxY));
    posX = edge === "left" ? 0 : Math.max(0, window.innerWidth - fabW);
    corner.dataset.positioned = "true";
    corner.dataset.edge = edge;
    fab.dataset.edge = edge;
    corner.style.setProperty("--_fab-x", `${Math.round(posX)}px`);
    corner.style.setProperty("--_fab-y", `${Math.round(posY)}px`);
  };

  const positionPopoverInward = () => {
    const fabRect = fab.getBoundingClientRect();
    const panelRect = popover.getBoundingClientRect();
    const panelW = panelRect.width;
    const panelH = panelRect.height;
    const x =
      edge === "left"
        ? Math.min(window.innerWidth - panelW - margin, fabRect.right + gap)
        : Math.max(margin, fabRect.left - panelW - gap);
    const idealY = fabRect.top + fabRect.height / 2 - panelH / 2;
    const y = Math.max(margin, Math.min(idealY, window.innerHeight - panelH - margin));
    popover.style.setProperty("--_panel-x", `${Math.round(x)}px`);
    popover.style.setProperty("--_panel-y", `${Math.round(y)}px`);
  };

  applyFabPosition();
  window.addEventListener("resize", () => {
    applyFabPosition();
    if (popover.matches(":popover-open")) {
      positionPopoverInward();
    }
  });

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
      applyFabPosition();
      popover.showPopover();
      window.requestAnimationFrame(positionPopoverInward);
    }
  });
}

function syncStateMenu(state = getState()) {
  document.querySelector('[data-action="demo-exit"]').hidden = !state.demoPreview;
  document.querySelector('[data-action="demo-reset"]').disabled = Boolean(state.loadError);
  document.querySelector('[data-action="open-backup"]').disabled = state.simulatedError;
  const activeAction = state.simulatedError
    ? "demo-error"
    : state.materials.length === 0
      ? "demo-new-user"
      : "demo-seeded";
  for (const item of document.querySelectorAll(
    '[data-action="demo-new-user"], [data-action="demo-seeded"], [data-action="demo-error"]',
  )) {
    item.setAttribute("aria-pressed", String(item.dataset.action === activeAction));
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
  msg.setAttribute("role", backupState.phase === "failed" ? "alert" : "status");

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
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary btn--sm";
    cancelBtn.textContent = "取消备份";
    cancelBtn.addEventListener("click", dismiss);
    actions.append(cancelBtn);
  }
  if (["review", "publishing"].includes(backupState.phase)) {
    const exportBtn = document.createElement("button");
    exportBtn.type = "button";
    exportBtn.className = "btn btn--primary btn--sm";
    exportBtn.textContent = "确认导出";
    exportBtn.disabled = backupState.phase === "publishing";
    exportBtn.title = "备份仅可在当前版本恢复";
    exportBtn.addEventListener("click", () => publishBackupSnapshot());
    actions.append(exportBtn);
  }
  if (backupState.phase === "complete" || backupState.phase === "failed") {
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--secondary btn--sm";
    closeBtn.textContent = "关闭提示";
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
    const banner = document.createElement("div");
    banner.className = "status-error-banner";
    banner.setAttribute("role", "alert");
    const msg = document.createElement("div");
    msg.append("学习记录尚未保存。", state.storageError);
    if (state.storageError !== STORAGE_CONFLICT) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn--link btn--sm";
      retryBtn.textContent = "重试保存";
      retryBtn.addEventListener("click", retryPersist);
      msg.append(retryBtn);
    }
    banner.append(createIcon("close"), msg);
    slot.replaceChildren(banner);
    return;
  }
  if (state.recoveredBanner) {
    slot.hidden = false;
    const banner = document.createElement("div");
    banner.className = "banner banner--success";
    banner.setAttribute("role", "status");
    const msg = document.createElement("span");
    const result = state.recoveredBanner === "rollback" ? "旧库回退成功" : "资料库恢复成功";
    msg.textContent = isSessionOnly(state)
      ? `${result}。资料仅在当前窗口保留，刷新后清空。`
      : `${result}。已重新打开全部学习记录，可以继续学习。`;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--link btn--xs";
    closeBtn.textContent = "关闭";
    closeBtn.addEventListener("click", () => clearRecoveredBanner());
    banner.append(createIcon("check", { size: "sm", tone: "success" }), msg, closeBtn);
    slot.replaceChildren(banner);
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
  registerComponentsView();
  registerDialogs();
  registerLeaveDialog();
  mountStaticIcons();
  initTheme();
  syncThemeButton();

  const appHeader = document.querySelector("[data-app-header]");
  const backupSlot = document.querySelector("[data-backup-progress]");
  const storageSlot = document.querySelector("[data-storage-notice]");
  const libraryView = document.querySelector("pl-library-view");
  const readerView = document.querySelector("pl-reader-view");
  const recoveryView = document.querySelector("pl-recovery-view");
  const componentsView = document.querySelector("pl-components-view");
  const navBackLink = document.querySelector("[data-nav-back]");
  const headerBrand = document.querySelector("[data-header-brand]");
  const saveIndicator = document.querySelector("[data-save-indicator]");
  const headerTitle = document.querySelector("[data-header-title]");
  const demoCorner = document.querySelector("[data-demo-corner]");
  const demoFab = document.querySelector("[data-demo-fab]");
  const demoPopover = document.getElementById("demo-controls-popover");

  initDraggableDemoFab(demoCorner, demoFab, demoPopover);

  let currentRouteTitle = "循页 · 资料库";
  const stage = document.querySelector("[data-device-stage]");
  const updateBounds = observeDeviceBounds(stage);
  const standaloneDesktop = new URLSearchParams(location.search).get("platform") === "desktop";
  const setPlatform = (platform) => {
    const web = platform === "web";
    document.documentElement.dataset.platform = platform;
    stage.dataset.platform = platform;
    demoFab.hidden = web || standaloneDesktop;
    stage.toggleAttribute("data-host-window", standaloneDesktop && !web);
    for (const control of appHeader.querySelectorAll(
      '.window-lights, [data-action="open-backup"], [data-action="open-restore"]',
    )) {
      control.hidden = web || (standaloneDesktop && control.classList.contains("window-lights"));
    }
    headerBrand.hidden = web || !navBackLink.hidden;
    for (const choice of demoPopover.querySelectorAll('[data-action="set-platform"]')) {
      choice.setAttribute("aria-pressed", String(choice.dataset.platform === platform));
    }
  };
  setPlatform(new URLSearchParams(location.search).get("platform") === "web" ? "web" : "desktop");

  let lastBackup;
  let lastNotice;
  const leaveDialog = document.getElementById("leave-dialog");
  const restoreButton = document.querySelector('[data-action="open-restore"]');
  const syncPreflight = (s) => {
    restoreButton.disabled =
      s.simulatedError ||
      Boolean(s.storageError) ||
      !["idle", "confirm"].includes(s.backupState.phase) ||
      leaveDialog.open;
  };
  leaveDialog.addEventListener("toggle", () => syncPreflight(getState()));
  const syncSaving = (s) => {
    syncPreflight(s);
    const warning = savingWarning(s);
    const errorInBanner = standaloneDesktop && savingErrorOnly(s);
    const status = saveStatus();
    saveIndicator.hidden = errorInBanner || (!warning && status !== "session" && !s.revision);
    saveIndicator.toggleAttribute("data-session", status === "session");
    saveIndicator.textContent =
      warning ||
      {
        session: "刷新后清空",
        saving: "正在保存…",
        saved: "已自动保存",
        failed: "尚未保存",
      }[status];
    if (warning) {
      saveIndicator.dataset.tone = "accent";
    } else {
      delete saveIndicator.dataset.tone;
    }
  };
  let standalonePage = false;
  const syncFromStore = (s) => {
    appHeader.hidden = standalonePage || Boolean(s.simulatedError);
    syncStateMenu(s);
    syncSaving(s);
    const backupBusy = !["idle", "confirm"].includes(s.backupState.phase);
    document.querySelector('[data-action="open-backup"]').disabled = s.simulatedError || backupBusy;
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
        document.querySelector("[data-toast-region]")?.replaceChildren();
      }
      renderStorageNotice(storageSlot, s);
    }
    lastBackup = backup;
    lastNotice = notice;
  };

  syncFromStore(getState());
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

  function setHeaderTitle(title) {
    headerTitle.textContent = title;
    headerTitle.title = title;
  }

  window.addEventListener("pl:import-dialog-toggle", (event) => {
    setHeaderTitle(event.detail?.open ? "循页 · 导入学习资料" : currentRouteTitle);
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
        showToast({ message: error, tone: "error" });
        return;
      }
      setPlatform(platform);
      showPlatformLibrary(platform);
    },
    "set-device": (el) => {
      const target = el.dataset.deviceTarget || "full";
      stage.dataset.device = target;
      updateBounds();
      for (const item of document.querySelectorAll('[data-action="set-device"]')) {
        item.setAttribute("aria-pressed", String(item.dataset.deviceTarget === target));
      }
    },
    "demo-reset": () => {
      demoPopover.hidePopover();
      const library = getState();
      const temporary = isSessionOnly(library);
      window.dispatchEvent(
        new CustomEvent("pl:open-confirm", {
          detail: {
            title: temporary ? "重置当前窗口的资料？" : "重置本地资料库？",
            message: temporary
              ? "仅清空当前窗口的资料、学习记录和草稿。本地资料库不受影响。"
              : `将删除本地资料库中的 ${library.materials.length} 份资料、学习记录、草稿和 ${library.previousGenerations.length} 个保留的旧库。请先备份，此操作无法撤销。`,
            danger: true,
            trigger: demoFab,
            confirmLabel: "确认重置",
            onConfirm: () => {
              if (!resetDemoData()) {
                showToast({ message: "重置失败，原资料库已保留。", tone: "error" });
                return;
              }
              if (!temporary && isDarkTheme()) {
                toggleTheme();
              }
              navigateTo("/library");
              showToast({ message: "资料库已重置", tone: "success" });
            },
          },
        }),
      );
    },
    "download-template": () => {
      downloadQuizTemplate();
      demoPopover.hidePopover();
      showToast({ message: "已开始下载题库模板 JSON", tone: "success" });
    },
  };
  const previewActions = {
    "demo-seeded": loadSeedDemoData,
    "demo-exit": exitDemoPreview,
    "demo-error": () => setSimulatedError(true),
    "demo-new-user": setEmptyDemoState,
  };
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const trigger = event.target.closest("[data-action]");
    const action = trigger?.dataset.action;
    if (Object.hasOwn(actions, action)) {
      actions[action](trigger);
    } else if (Object.hasOwn(previewActions, action)) {
      if (previewActions[action]() === false) {
        showToast({ message: "当前改动尚未保存，请先重试保存。", tone: "error" });
        return;
      }
      document.querySelector("[data-toast-region]")?.replaceChildren();
      demoPopover.hidePopover();
      navigateTo("/library");
    } else if (["open-import", "open-backup", "open-restore"].includes(action)) {
      window.dispatchEvent(new CustomEvent(`pl:${action}`, { detail: { trigger } }));
    }
  });

  window.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "o") {
      event.preventDefault();
      if (document.querySelector("dialog[open]") || getState().simulatedError) {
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
      showToast(event.detail);
    }
  });

  window.addEventListener("pl:material-imported", (event) => {
    const material = event.detail?.material;
    if (material) {
      if (!standaloneDesktop && stage.dataset.platform !== "web") {
        showToast({ message: `已导入《${material.title}》`, tone: "success" });
      }
      navigateTo(`/reader/${material.id}`);
    }
  });

  const pages = { library: libraryView, recovery: recoveryView, components: componentsView };
  function showPageTitle(route, isInitial) {
    if (standalonePage) {
      document.title =
        route.view === "recovery" ? "恢复维护 · 循页 PageLoop" : "基础组件 · 循页 PageLoop";
      return;
    }
    const reading = route.view === "reader";
    navBackLink.hidden = !reading;
    headerBrand.hidden = reading || stage.dataset.platform === "web";
    if (reading) {
      const mat = getMaterialById(route.materialId);
      if (!mat) {
        navigateTo("/library");
        return;
      }
      readerView.open(route.materialId, route.panel, !isInitial);
      currentRouteTitle = mat.title;
      document.title = `${mat.title} · 循页 PageLoop`;
    } else {
      currentRouteTitle = "循页 · 资料库";
      document.title = "资料库 · 循页 PageLoop";
    }
    setHeaderTitle(currentRouteTitle);
  }
  createRouter((route, { isInitial, prevKey, nextKey }) => {
    if (pages[prevKey]) {
      saveScrollPosition(prevKey, pages[prevKey].getScrollContainer());
    }
    syncRouteMenu(route.view);
    standalonePage = route.view === "recovery" || route.view === "components";
    syncFromStore(getState());

    for (const [view, page] of Object.entries(pages)) {
      const visible = route.view === view;
      page.setVisible(visible, visible && !isInitial);
    }
    if (route.view !== "reader") {
      readerView.hide();
      restoreScrollPosition(nextKey, pages[route.view].getScrollContainer());
    }
    showPageTitle(route, isInitial);
  });
}

bootstrap();
