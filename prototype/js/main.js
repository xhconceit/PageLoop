import { registerComponentsView } from "./components/pl-components-view.js";
import { downloadQuizTemplate, registerDialogs } from "./components/pl-dialogs.js";
import { registerLibraryView } from "./components/pl-library-view.js";
import { registerReaderView } from "./components/pl-reader-view.js";
import { registerRecoveryView } from "./components/pl-recovery-view.js";
import { createIcon } from "./icons.js";
import {
  createRouter,
  navigateTo,
  restoreScrollPosition,
  saveScrollPosition,
} from "./router.js";
import {
  cancelBackupTask,
  clearRecoveredBanner,
  getMaterialById,
  getState,
  loadSeedDemoData,
  publishBackupSnapshot,
  resetDemoData,
  retryPersist,
  setEmptyDemoState,
  setSimulatedError,
  subscribe,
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
      slot.replaceChildren(createIcon(name, { size: "xs" }));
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
    btn.setAttribute("aria-label", dark ? "浅色模式" : "深色模式");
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

  fab.addEventListener("click", () => {
    if (moved) {
      moved = false;
      return;
    }
    if (popover.matches(":popover-open")) {
      popover.hidePopover();
    } else {
      popover.showPopover();
      window.requestAnimationFrame(positionPopoverInward);
    }
  });
}

function syncStateMenu(state = getState()) {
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

function renderSnapshotDetails(summary) {
  const wrap = document.createElement("div");
  wrap.className = "snapshot-details";
  const p = document.createElement("p");
  const dateStr = new Date(summary.createdAt).toLocaleString("zh-CN");
  p.textContent = `快照时间 ${dateStr} · 来源版本 ${summary.sourceRevision} · ${summary.materialCount} 份资料 · ${summary.objectCount} 个独立文件 · 数据共 ${summary.totalBytes.toLocaleString("zh-CN")} 字节`;
  wrap.append(p);
  if (summary.fileName) {
    const fileP = document.createElement("p");
    fileP.textContent = summary.fileName;
    wrap.append(fileP);
  }
  return wrap;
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
  } else if (backupState.phase === "review") {
    msg.textContent = "备份校验通过。请核对快照，生成快照后的修改不在本次备份中。";
  } else if (backupState.phase === "complete") {
    msg.dataset.tone = "success";
    msg.textContent = "备份已导出到所选文件夹。";
  } else {
    msg.dataset.tone = "error";
    msg.textContent = backupState.message || "备份未能完成。";
  }
  body.append(msg);
  if (backupState.summary) {
    body.append(renderSnapshotDetails(backupState.summary));
  }

  const actions = document.createElement("div");
  actions.className = "backup-progress__actions";
  if (backupState.phase === "validating" || backupState.phase === "review") {
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary btn--sm";
    cancelBtn.textContent = "取消备份";
    cancelBtn.addEventListener("click", () => cancelBackupTask());
    actions.append(cancelBtn);
  }
  if (backupState.phase === "review") {
    const exportBtn = document.createElement("button");
    exportBtn.type = "button";
    exportBtn.className = "btn btn--primary btn--sm";
    exportBtn.textContent = "确认导出";
    exportBtn.addEventListener("click", () => publishBackupSnapshot());
    actions.append(exportBtn);
  }
  if (backupState.phase === "complete" || backupState.phase === "failed") {
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--secondary btn--sm";
    closeBtn.textContent = "关闭提示";
    closeBtn.addEventListener("click", () => cancelBackupTask());
    actions.append(closeBtn);
  }

  bar.append(body, actions);
  slot.replaceChildren(bar);
}

function renderStorageNotice(slot, state) {
  if (!slot) {
    return;
  }
  if (state.storageError) {
    slot.hidden = false;
    const banner = document.createElement("div");
    banner.className = "banner banner--error";
    banner.setAttribute("role", "alert");
    const msg = document.createElement("span");
    msg.textContent = `学习记录尚未保存。${state.storageError}`;
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn--link btn--xs";
    retryBtn.textContent = "重试保存";
    retryBtn.addEventListener("click", () => {
      if (retryPersist()) {
        showToast({ message: "学习记录已重新保存", tone: "success" });
      }
    });
    banner.append(createIcon("x-circle", { size: "sm", tone: "error" }), msg, retryBtn);
    slot.replaceChildren(banner);
    return;
  }
  if (state.recoveredBanner) {
    slot.hidden = false;
    const banner = document.createElement("div");
    banner.className = "banner banner--success";
    banner.setAttribute("role", "status");
    const msg = document.createElement("span");
    msg.textContent = `${state.recoveredBanner === "rollback" ? "旧库回退成功" : "资料库恢复成功"}。已重新打开全部学习记录，可以继续学习。`;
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

function bootstrap() {
  registerLibraryView();
  registerReaderView();
  registerRecoveryView();
  registerComponentsView();
  registerDialogs();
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
  let saveTimer = null;

  const syncSaveIndicator = (s, { flash = false } = {}) => {
    if (!saveIndicator) {
      return;
    }
    if (s.storageError) {
      saveIndicator.textContent = "尚未保存";
      saveIndicator.dataset.tone = "accent";
      return;
    }
    if (Object.keys(s.noteDrafts || {}).length > 0 && !flash) {
      saveIndicator.textContent = "笔记草稿未保存";
      saveIndicator.dataset.tone = "accent";
      return;
    }
    if (flash) {
      saveIndicator.textContent = "正在保存…";
      delete saveIndicator.dataset.tone;
      if (saveTimer) {
        window.clearTimeout(saveTimer);
      }
      saveTimer = window.setTimeout(() => {
        saveTimer = null;
        if (Object.keys(getState().noteDrafts || {}).length > 0) {
          saveIndicator.textContent = "笔记草稿未保存";
          saveIndicator.dataset.tone = "accent";
        } else {
          saveIndicator.textContent = "已自动保存";
          delete saveIndicator.dataset.tone;
        }
      }, 360);
      return;
    }
    saveIndicator.textContent = "已自动保存";
    delete saveIndicator.dataset.tone;
  };

  const syncFromStore = (s, meta = {}) => {
    syncStateMenu(s);
    syncSaveIndicator(s, { flash: meta.reason !== "backup" && meta.reason !== "note-draft" && meta.reason !== "storage" });
    const inStandalone = Boolean(appHeader?.hidden);
    if (inStandalone) {
      if (backupSlot) {
        backupSlot.hidden = true;
      }
      if (storageSlot) {
        storageSlot.hidden = true;
      }
    } else {
      renderBackupProgress(backupSlot, s);
      renderStorageNotice(storageSlot, s);
    }
  };

  const initialState = getState();
  syncStateMenu(initialState);
  syncSaveIndicator(initialState, { flash: false });
  renderBackupProgress(backupSlot, initialState);
  renderStorageNotice(storageSlot, initialState);

  subscribe(syncFromStore);

  window.addEventListener("pl:import-dialog-toggle", (event) => {
    if (!headerTitle) {
      return;
    }
    const isOpen = Boolean(event.detail?.open);
    headerTitle.textContent = isOpen ? "循页 · 导入学习资料" : currentRouteTitle;
  });

  const skipLink = document.querySelector(".skip-link");
  skipLink?.addEventListener("click", (event) => {
    event.preventDefault();
    const main = document.getElementById("main-content");
    main?.focus({ preventScroll: true });
  });

  // 捕获阶段双拦截 [aria-disabled="true"] 的鼠标点击与键盘激活（Chrome 约束 #4）
  document.addEventListener(
    "click",
    (event) => {
      if (event.target instanceof Element && event.target.closest('[aria-disabled="true"]')) {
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

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const actionEl = event.target.closest("[data-action]");
    if (!actionEl) {
      return;
    }
    const action = actionEl.dataset.action;

    if (action === "toggle-theme") {
      syncThemeButton(toggleTheme());
    } else if (action === "set-theme") {
      const wantDark = actionEl.dataset.themeTarget === "dark";
      if (wantDark !== isDarkTheme()) {
        syncThemeButton(toggleTheme());
      }
    } else if (action === "set-route") {
      const target = actionEl.dataset.routeTarget || "/library";
      demoPopover?.hidePopover?.();
      navigateTo(target);
    } else if (action === "set-device") {
      const target = actionEl.dataset.deviceTarget || "full";
      const stage = document.querySelector("[data-device-stage]");
      if (stage) {
        stage.dataset.device = target;
      }
      for (const item of document.querySelectorAll('[data-action="set-device"]')) {
        item.setAttribute("aria-pressed", String(item.dataset.deviceTarget === target));
      }
    } else if (action === "open-import") {
      window.dispatchEvent(
        new CustomEvent("pl:open-import", { detail: { trigger: actionEl } }),
      );
    } else if (action === "open-backup") {
      window.dispatchEvent(
        new CustomEvent("pl:open-backup", { detail: { trigger: actionEl } }),
      );
    } else if (action === "open-restore") {
      window.dispatchEvent(
        new CustomEvent("pl:open-restore", { detail: { trigger: actionEl } }),
      );
    } else if (action === "demo-new-user") {
      setEmptyDemoState();
      demoPopover?.hidePopover?.();
      navigateTo("/library");
    } else if (action === "demo-seeded") {
      if (getState().materials.length === 0) {
        loadSeedDemoData();
      } else {
        setSimulatedError(false);
      }
      demoPopover?.hidePopover?.();
      navigateTo("/library");
    } else if (action === "demo-reset") {
      resetDemoData();
      demoPopover?.hidePopover?.();
      navigateTo("/library");
      showToast({ message: "已重置为新用户冷启动状态", tone: "success" });
    } else if (action === "demo-error") {
      setSimulatedError(true);
      demoPopover?.hidePopover?.();
      navigateTo("/library");
    } else if (action === "download-template") {
      downloadQuizTemplate();
      demoPopover?.hidePopover?.();
      showToast({ message: "已开始下载题库模板 JSON", tone: "success" });
    }
  });

  window.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "o") {
      event.preventDefault();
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
      showToast({ message: `已导入《${material.title}》`, tone: "success" });
      navigateTo(`/reader/${material.id}/practice`);
    }
  });

  createRouter((route, { isInitial, prevKey, nextKey }) => {
    if (prevKey) {
      const prevContainer =
        prevKey === "library"
          ? libraryView?.getScrollContainer?.()
          : prevKey === "recovery"
            ? recoveryView?.getScrollContainer?.()
            : prevKey === "components"
              ? componentsView?.getScrollContainer?.()
              : readerView?.getScrollContainer?.();
      saveScrollPosition(prevKey, prevContainer);
    }

    syncRouteMenu(route.view);

    // 独立页面（恢复维护页、基础组件示例页）隐藏 AppShell 顶栏与通知栏
    const isStandalone = route.view === "recovery" || route.view === "components";
    if (appHeader) {
      appHeader.hidden = isStandalone;
    }
    if (isStandalone) {
      if (backupSlot) {
        backupSlot.hidden = true;
      }
      if (storageSlot) {
        storageSlot.hidden = true;
      }
    } else {
      renderBackupProgress(backupSlot, getState());
      renderStorageNotice(storageSlot, getState());
    }

    libraryView?.setVisible?.(false);
    readerView?.hide?.();
    recoveryView?.setVisible?.(false);
    componentsView?.setVisible?.(false);

    if (route.view === "recovery") {
      recoveryView?.setVisible?.(true, !isInitial);
      document.title = "恢复维护 · 循页 PageLoop";
      restoreScrollPosition(nextKey, recoveryView?.getScrollContainer?.());
      return;
    }

    if (route.view === "components") {
      componentsView?.setVisible?.(true, !isInitial);
      document.title = "基础组件 · 循页 PageLoop";
      restoreScrollPosition(nextKey, componentsView?.getScrollContainer?.());
      return;
    }

    if (route.view === "reader" && route.materialId) {
      const mat = getMaterialById(route.materialId);
      if (!mat) {
        navigateTo("/library");
        return;
      }
      readerView?.open?.(route.materialId, route.panel, !isInitial);
      if (navBackLink) {
        navBackLink.hidden = false;
      }
      if (headerBrand) {
        headerBrand.hidden = true;
      }
      currentRouteTitle = mat.title;
      if (headerTitle) {
        headerTitle.textContent = currentRouteTitle;
      }
      document.title = `${mat.title} · 循页 PageLoop`;
      restoreScrollPosition(nextKey, readerView?.getScrollContainer?.());
    } else {
      libraryView?.setVisible?.(true, !isInitial);
      if (navBackLink) {
        navBackLink.hidden = true;
      }
      if (headerBrand) {
        headerBrand.hidden = false;
      }
      currentRouteTitle = "循页 · 资料库";
      if (headerTitle) {
        headerTitle.textContent = currentRouteTitle;
      }
      document.title = "资料库 · 循页 PageLoop";
      restoreScrollPosition(nextKey, libraryView?.getScrollContainer?.());
    }
  });
}

bootstrap();
