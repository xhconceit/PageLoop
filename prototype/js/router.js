/**
 * Hash 路由控制器：
 * 支持 #/library、#/reader/:id(/practice|/notes|/mistakes)、#/recovery、#/components
 * 隔离 #main-content 与组件示例页锚点，维护双层滚动位置与主标题焦点
 */
const scrollCache = new Map();

export function parseRoute(hash) {
  const cleaned = (hash || "").replace(/^#/, "");
  if (!cleaned || cleaned === "/" || cleaned === "/library") {
    return { view: "library", materialId: null, panel: null };
  }
  if (cleaned === "/recovery") {
    return { view: "recovery", materialId: null, panel: null };
  }
  if (cleaned === "/components") {
    return { view: "components", materialId: null, panel: null };
  }
  const readerMatch = cleaned.match(/^\/reader\/([a-zA-Z0-9_-]+)(?:\/(practice|notes|mistakes))?$/);
  if (readerMatch) {
    return {
      view: "reader",
      materialId: readerMatch[1],
      panel: readerMatch[2] || "practice",
    };
  }
  return { view: "library", materialId: null, panel: null };
}

export function navigateTo(path) {
  const normalized = path.startsWith("#") ? path : `#${path}`;
  if (window.location.hash === normalized) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    return;
  }
  window.location.hash = normalized;
}

export function saveScrollPosition(routeKey, container) {
  scrollCache.set(routeKey, {
    windowY: window.scrollY,
    containerY: container ? container.scrollTop : 0,
  });
}

export function restoreScrollPosition(routeKey, container) {
  const saved = scrollCache.get(routeKey);
  window.requestAnimationFrame(() => {
    window.scrollTo({ top: saved ? saved.windowY : 0, behavior: "instant" });
    if (container) {
      container.scrollTop = saved ? saved.containerY : 0;
    }
  });
}

export function createRouter(onRouteChange) {
  let currentKey = "";
  let initialized = false;

  function handleChange(isInitial) {
    const h = window.location.hash;
    if (h === "#main-content" || (h && !h.startsWith("#/") && h.endsWith("-title"))) {
      return;
    }
    const route = parseRoute(h);
    const nextKey =
      route.view === "reader" ? `reader:${route.materialId}` : route.view;
    onRouteChange(route, { isInitial, prevKey: currentKey, nextKey });
    currentKey = nextKey;
    initialized = true;
  }

  window.addEventListener("hashchange", () => {
    handleChange(false);
  });

  if (!window.location.hash || window.location.hash === "#") {
    window.history.replaceState(null, "", "#/library");
  }
  handleChange(!initialized);
}
