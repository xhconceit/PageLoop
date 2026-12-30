import { getMaterialById, getMaterialQuizzes, getState } from "./store.js";

/**
 * Hash 路由控制器：
 * 支持 #/library、#/reader/:id(/practice|/notes|/mistakes)、#/recovery、#/components(/:example)
 * 隔离 #main-content，维护双层滚动位置与主标题焦点
 */
const scrollCache = new Map();

// 将定位信息放在 hash 内，浏览器直接打开链接时也能找到同一本书的同一道题。
export function readerPath(id, panel, target) {
  const path = `/reader/${id}${panel ? `/${panel}` : ""}`;
  if (!target) {
    return path;
  }
  const params = new URLSearchParams({
    library: getState().generation,
    quiz: target.quiz.id,
    question: target.number,
  });
  return `${path}?${params}`;
}

export function parseRoute(hash) {
  const cleaned = (hash || "").replace(/^#/, "");
  if (!cleaned || cleaned === "/" || cleaned === "/library") {
    return { view: "library", materialId: null, panel: null };
  }
  if (cleaned === "/recovery") {
    return { view: "recovery", materialId: null, panel: null };
  }
  // 以前从目录复制的链接只有标题锚点，例如 #button-title。
  const components = cleaned.match(/^\/components(?:\/([a-z]+))?$/) ?? cleaned.match(/^([a-z]+)-title$/);
  if (components) {
    return { view: "components", example: components[1], materialId: null, panel: null };
  }
  const readerMatch = cleaned.match(
    /^\/reader\/([a-zA-Z0-9_-]+)(?:\/(practice|notes|mistakes))?(\?.*)?$/,
  );
  if (readerMatch) {
    const [, materialId, panel = null, query] = readerMatch;
    const route = { view: "reader", materialId, panel };
    if (!query) {
      return route;
    }
    if (panel === "practice") {
      const params = new URLSearchParams(query);
      route.target = {
        generation: params.get("library"),
        quizId: params.get("quiz"),
        number: params.get("question"),
      };
      return route;
    }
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

// 演示资料只在当前页。新标签和复制的链接从隔离的预览页开始，不能用演示编号查个人库。
export function linkHref(hash) {
  if (!getState().demoPreview) {
    return hash;
  }
  const params = new URLSearchParams(location.search);
  params.set("preview", "1");
  const previewStart = hash.startsWith("#/components/") ? hash : "#/library";
  return `?${params}${previewStart}`;
}

export function setRouteLink(link, path, open = () => navigateTo(path)) {
  link.href = linkHref(`#${path}`);
  link.onclick = (event) => {
    if (
      event.defaultPrevented ||
      event.button ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    open();
  };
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

function validTarget(materialId, target, generation) {
  if (target.generation !== generation) {
    return false;
  }
  const quiz = getMaterialQuizzes(getMaterialById(materialId)).find((q) => q.id === target.quizId);
  return quiz?.questions.some((question) => String(question.number) === target.number);
}

export function createRouter(onRouteChange) {
  let currentKey = "";
  let initialized = false;

  function handleChange(isInitial) {
    const h = window.location.hash;
    if (h === "#main-content") {
      return;
    }
    let route = parseRoute(h);
    if (route.view === "reader") {
      // 教材编号只在本库唯一。直接打开的地址首次绑定，跨库的历史项原地回首页。
      const { generation, revision, simulatedError } = getState();
      const owner = history.state?.libraryGeneration;
      // 新标签首次定位不写回资料库。刷新时，只有学习进度尚未变化才重用这次定位。
      const saved = history.state?.practice;
      if (
        route.panel === "practice" &&
        saved?.revision === revision &&
        saved.materialId === route.materialId
      ) {
        route.target ??= saved.target;
      }
      const { target } = route;
      const expired = target && !validTarget(route.materialId, target, generation);
      if (simulatedError || (owner && owner !== generation) || expired) {
        history.replaceState(null, "", "#/library");
        route = parseRoute("#/library");
        route.expiredPractice = Boolean(expired);
      } else if (!owner || target) {
        const entry = { ...history.state, libraryGeneration: generation };
        if (target && isInitial) {
          entry.practice = { materialId: route.materialId, revision, target };
        }
        history.replaceState(entry, "", `#${readerPath(route.materialId, route.panel)}`);
      }
    }
    // 目录定位不覆盖组件首页的滚动位置，后退时仍能回到选取示例的位置。
    const item = route.materialId ?? route.example;
    const nextKey = item ? `${route.view}:${item}` : route.view;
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
