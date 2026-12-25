import { downloadQuizTemplate, registerDialogs } from "./components/pl-dialogs.js";
import { registerLibraryView } from "./components/pl-library-view.js";
import { registerReaderView } from "./components/pl-reader-view.js";
import { createIcon } from "./icons.js";
import {
  createRouter,
  navigateTo,
  restoreScrollPosition,
  saveScrollPosition,
} from "./router.js";
import {
  getMaterialById,
  getState,
  loadSeedDemoData,
  resetDemoData,
  setEmptyDemoState,
  setSimulatedError,
  subscribe,
} from "./store.js";
import { initTheme, isDarkTheme, toggleTheme } from "./theme.js";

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
  const label = document.querySelector("[data-theme-label]");
  if (btn && label) {
    btn.setAttribute("aria-pressed", String(dark));
    label.textContent = dark ? "浅色模式" : "深色模式";
  }
  for (const item of document.querySelectorAll('[data-action="set-theme"]')) {
    const isTarget = item.dataset.themeTarget === (dark ? "dark" : "light");
    item.setAttribute("aria-pressed", String(isTarget));
  }
}

function initDraggableDemoFab(corner, fab, popover) {
  if (!corner || !fab || !popover) {
    return;
  }
  const MARGIN = 16;
  const GAP = 10;
  let edge = "right";
  let posY = Math.max(MARGIN, window.innerHeight - 40 - MARGIN);
  let posX = Math.max(0, window.innerWidth - 40);

  const applyFabPosition = () => {
    const fabW = fab.offsetWidth || 40;
    const fabH = fab.offsetHeight || 40;
    const maxY = Math.max(MARGIN, window.innerHeight - fabH - MARGIN);
    posY = Math.max(MARGIN, Math.min(posY, maxY));
    posX = edge === "left" ? 0 : Math.max(0, window.innerWidth - fabW);
    corner.dataset.edge = edge;
    fab.dataset.edge = edge;
    corner.style.setProperty("--_fab-x", `${Math.round(posX)}px`);
    corner.style.setProperty("--_fab-y", `${Math.round(posY)}px`);
  };

  const positionPopoverInward = () => {
    const fabRect = fab.getBoundingClientRect();
    const panelW = popover.offsetWidth || 272;
    const panelH = popover.offsetHeight || 290;
    const x =
      edge === "left"
        ? Math.min(window.innerWidth - panelW - MARGIN, fabRect.right + GAP)
        : Math.max(MARGIN, fabRect.left - panelW - GAP);
    const idealY = fabRect.top + fabRect.height / 2 - panelH / 2;
    const y = Math.max(MARGIN, Math.min(idealY, window.innerHeight - panelH - MARGIN));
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
    if (!moved && Math.hypot(dx, dy) > 5) {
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
    const fabW = fab.offsetWidth || 40;
    const fabH = fab.offsetHeight || 40;
    posX = Math.max(0, Math.min(startX + dx, window.innerWidth - fabW));
    posY = Math.max(MARGIN, Math.min(startY + dy, window.innerHeight - fabH - MARGIN));
    corner.style.setProperty("--_fab-x", `${Math.round(posX)}px`);
    corner.style.setProperty("--_fab-y", `${Math.round(posY)}px`);
  });

  const finishDrag = (event) => {
    if (pointerId !== event.pointerId) {
      return;
    }
    pointerId = null;
    if (moved) {
      const fabW = fab.offsetWidth || 40;
      edge = posX + fabW / 2 < window.innerWidth / 2 ? "left" : "right";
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

function bootstrap() {
  registerLibraryView();
  registerReaderView();
  registerDialogs();
  mountStaticIcons();
  initTheme();
  syncThemeButton();

  const libraryView = document.querySelector("pl-library-view");
  const readerView = document.querySelector("pl-reader-view");
  const navBackLink = document.querySelector("[data-nav-back]");
  const headerTitle = document.querySelector("[data-header-title]");
  const demoCorner = document.querySelector("[data-demo-corner]");
  const demoFab = document.querySelector("[data-demo-fab]");
  const demoPopover = document.getElementById("demo-controls-popover");

  initDraggableDemoFab(demoCorner, demoFab, demoPopover);

  let currentRouteTitle = "循页 · 资料库";

  const syncHeaderFromStore = (s) => {
    syncStateMenu(s);
  };
  syncHeaderFromStore(getState());
  subscribe(syncHeaderFromStore);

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

  document.addEventListener("click", (event) => {
    const disabledTrigger = event.target.closest('[aria-disabled="true"]');
    if (disabledTrigger) {
      event.preventDefault();
      event.stopPropagation();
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
          : readerView?.getScrollContainer?.();
      saveScrollPosition(prevKey, prevContainer);
    }

    if (route.view === "reader" && route.materialId) {
      const mat = getMaterialById(route.materialId);
      if (!mat) {
        navigateTo("/library");
        return;
      }
      libraryView?.setVisible?.(false);
      readerView?.open?.(route.materialId, route.panel, !isInitial);
      if (navBackLink) {
        navBackLink.hidden = false;
      }
      currentRouteTitle = mat.title;
      if (headerTitle) {
        headerTitle.textContent = currentRouteTitle;
      }
      document.title = `${mat.title} · 循页 PageLoop`;
      restoreScrollPosition(nextKey, readerView?.getScrollContainer?.());
    } else {
      readerView?.hide?.();
      libraryView?.setVisible?.(true, !isInitial);
      if (navBackLink) {
        navBackLink.hidden = true;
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
