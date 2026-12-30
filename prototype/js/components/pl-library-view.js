import { attachImeEnterGuard } from "../ime.js";
import { displayNumber, materialLabels, quizLabels } from "../library-data.js";
import { targetQuestion } from "../practice-target.js";
import { parseQuizJson, readQuizText } from "../quiz.js";
import { navigateTo, readerPath, setRouteLink } from "../router.js";
import {
  addQuizzes,
  getActiveQuiz,
  getMaterialById,
  getMaterialQuizzes,
  getPracticeSummary,
  getQuizSummary,
  getState,
  removeMaterial,
  removeQuiz,
  retryPersist,
  selectMaterial,
  setLibraryControls,
  subscribe,
  switchDemoPreview,
  touchMaterial,
} from "../store.js";
import {
  afterDialogExit,
  createBadge,
  createBanner,
  createButton,
  createDialog,
  createIcon,
  createInput,
  createProgress,
  createSelect,
  enhanceSelect,
  openModalDialog,
} from "../ui/index.js";
import { nameParts } from "./library-name.js";
import { collectAnnotationEntries } from "./notes-panel.js";
import { chooseQuizAdditions } from "./quiz-duplicates.js";

const COVER_ASSETS = [
  { src: "./assets/media/cover-waves.svg", tone: "dark" },
  { src: "./assets/media/cover-stripes.svg", tone: "dark" },
  { src: "./assets/media/cover-steps.svg", tone: "dark" },
  { src: "./assets/media/cover-rings.svg", tone: "light" },
];

const TYPE_SHORT_NAMES = {
  single_choice: "单选",
  multiple_choice: "多选",
  fill_blank: "填空",
  short_answer: "简答",
  essay: "论述",
};

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  node.append(...children);
  return node;
}

const normalize = (s) => s.normalize("NFKC").toLocaleLowerCase().trim().replace(/\s+/g, " ");
const byTitle = new Intl.Collator("zh-CN", { numeric: true });
const MATCH = { combined: 1, keywords: 2, exact: 3 };

function filteredMaterials(state, labels) {
  const { materials, libraryFilter, librarySort, librarySortDir } = state;
  const query = normalize(state.libraryQuery);
  const words = query ? query.split(" ") : [];
  const results = [];
  for (const m of materials) {
    const summary = getPracticeSummary(m);
    const progress = !summary.total ? "no_quiz" : summary.finished ? "mastered" : "needs_practice";
    if (libraryFilter !== "all" && libraryFilter !== progress) {
      continue;
    }
    const titles = [labels.get(m.id), m.title, m.bookTitle, m.fileName].filter(Boolean).map(normalize);
    const text = [...titles, normalize(m.author ?? "")].join("\n");
    const unmatched = words.filter((word) => !text.includes(word));
    const bookRank = unmatched.length ? 0 : titles.includes(query) ? MATCH.exact : MATCH.keywords;
    const hits = [];
    if (words.length) {
      const quizzes = getMaterialQuizzes(m);
      const names = quizLabels(quizzes);
      for (const quiz of quizzes) {
        const label = names.get(quiz.id);
        const name = normalize(label);
        // 书名命中的词可能也是分册、卷号，不能从题库自身的匹配条件中删去。
        const direct = words.every((word) => name.includes(word));
        if (!direct && (!unmatched.length || !unmatched.every((word) => name.includes(word)))) {
          continue;
        }
        const exact = [name, normalize(quiz.fileName)].some(
          (value) => value === query || value.replace(/\.json$/, "") === query,
        );
        const rank = exact ? MATCH.exact : direct ? MATCH.keywords : MATCH.combined;
        hits.push({ quiz, label, names, rank });
      }
      hits.sort((a, b) => b.rank - a.rank);
    }
    if (bookRank || hits.length) {
      results.push({
        m,
        hits,
        bookRank,
        rank: Math.max(bookRank, hits[0]?.rank ?? 0),
        ratio: summary.total ? summary.mastered / summary.total : 0,
      });
    }
  }
  if (librarySort === "recent" && query) {
    results.sort((a, b) => b.rank - a.rank);
  } else if (librarySort !== "recent") {
    results.sort((a, b) => {
      const byName = byTitle.compare(a.m.title, b.m.title);
      return librarySort === "name"
        ? byName * librarySortDir
        : (a.ratio - b.ratio) * librarySortDir || byName;
    });
  }
  return results;
}

function getCoverForMaterial(material, index) {
  const number = displayNumber(material);
  const ordinal = typeof number === "number" ? number - 1 : index;
  return COVER_ASSETS[ordinal % COVER_ASSETS.length];
}

function openMaterial(id, panel, target) {
  touchMaterial(id);
  navigateTo(readerPath(id, panel, target));
}

function openQuiz(material, quiz) {
  openMaterial(material.id, "practice", targetQuestion(material, getQuizSummary(quiz), quiz));
}

function materialLink(material, options, panel, target) {
  const link = createButton({ as: "a", ...options });
  if (target && getMaterialQuizzes(material).length > 1) {
    link.title = quizLabels(getMaterialQuizzes(material)).get(target.quiz.id);
  }
  setRouteLink(link, readerPath(material.id, panel, target), () => {
    openMaterial(material.id, panel, target);
  });
  return link;
}

function bookDescription(m) {
  return `${m.format} 教材 · ${m.sections.length} ${m.format === "PDF" ? "页" : "个小节"}`;
}

function plainKey(event) {
  return (
    !event.defaultPrevented &&
    !event.isComposing &&
    event.keyCode !== 229 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

function createBookCover(material, index, miniature = false) {
  const asset = getCoverForMaterial(material, index);
  const cover = document.createElement("span");
  cover.className = miniature ? "book-cover book-cover--mini" : "book-cover";
  cover.dataset.coverTone = asset.tone;
  cover.setAttribute("aria-hidden", "true");

  const img = document.createElement("img");
  img.className = "book-cover__img";
  img.src = asset.src;
  img.alt = "";
  img.draggable = false;
  cover.append(img);

  if (!miniature) {
    const title = document.createElement("span");
    title.className = "book-cover__title";
    title.textContent =
      material.bookTitle || material.fileName.replace(/\.[^.]+$/, "") || material.title;
    cover.append(title);
  }
  return cover;
}

function summarizeQuizTypes(questions) {
  const first = questions[0]?.type;
  return questions.some((q) => q.type !== first) ? "混合题型" : TYPE_SHORT_NAMES[first] || "练习";
}

function readingPosText(material) {
  const unit = material.format === "PDF" ? "页" : "节";
  return `第 ${material.selectedSectionIndex + 1} / ${material.sections.length} ${unit}`;
}

function createHeroStats(material, summary) {
  const { mistakes, pendingEval } = summary;
  const totalSections = material.sections?.length || 1;
  const currentSection = Math.min(totalSections, (material.selectedSectionIndex ?? 0) + 1);
  const ratio = Math.round((currentSection / totalSections) * 100);
  const progress = createProgress({
    value: currentSection,
    max: totalSections,
    showPercentage: false,
    decorative: true,
    className: "hero-card__progress",
  });
  const position = element("span", "hero-card__reading", progress, readingPosText(material), ` (${ratio}%)`);
  const stats = element("p", "hero-card__stats", position);
  const dot = element("span", "hero-card__dot", "·");
  dot.setAttribute("aria-hidden", "true");
  stats.append(
    element(
      "span",
      "hero-card__notes",
      dot,
      "笔记 ",
      collectAnnotationEntries(material).length,
      " 条",
    ),
  );
  if (mistakes) {
    const link = materialLink(
      material,
      { variant: "soft", size: "xs", shape: "pill", className: "hero-card__mistakes" },
      "mistakes",
    );
    link.append("待订正 ", mistakes, " 题");
    stats.append(link);
  }
  if (pendingEval) {
    stats.append(createBadge({}, `待自评 ${pendingEval} 题`));
  }
  return stats;
}

function createRemoveButton(material, summary, label, more, refocus) {
  const remove = createButton(
    { variant: "link", tone: "danger", size: "sm", className: "hero-menu__item" },
    createIcon("trash", { size: "xs" }),
    "移除教材",
  );
  remove.setAttribute("aria-haspopup", "dialog");
  remove.addEventListener("click", () => {
    more.popoverTargetElement.hidePopover();
    const content = document.createDocumentFragment();
    const lead = element("p", "", "将清除这本教材的阅读进度、标注和笔记");
    if (summary.total) {
      lead.append("，以及配套题库、作答记录和草稿");
    }
    lead.append("。此操作无法撤销，原始文件会保留。");
    const box = element("div", "dialog-summary-box", element("strong", "", label));
    if (summary.total) {
      const quizzes = getMaterialQuizzes(material);
      box.append(
        element(
          "span",
          "",
          quizzes.length > 1
            ? `配套题库 · ${quizzes.length} 套`
            : `配套题库 · ${quizzes[0]?.fileName || material.quizFileName}`,
        ),
      );
    }
    content.append(lead, box);
    window.dispatchEvent(
      new CustomEvent("pl:open-confirm", {
        detail: {
          title: "确认移除教材？",
          contentNode: content,
          focusableBody: true,
          confirmLabel: "确认移除",
          danger: true,
          trigger: more,
          onConfirm: () => {
            removeMaterial(material.id);
            refocus();
          },
        },
      }),
    );
  });
  return remove;
}

function renderCatalogRow(row, mat, origIndex, label, peers) {
  const summary = getPracticeSummary(mat);
  const info = summary.quizCount
    ? `${mat.format} · ${summary.quizCount} 套题库`
    : bookDescription(mat);
  const description = mat.author ? `${mat.author} · ${info}` : info;
  const title = element("strong", "catalog-row__title library-name", ...nameParts(label, peers));
  title.title = label;
  const desc = element("span", "catalog-row__desc", description);
  desc.title = description;
  const meta = element("span", "catalog-row__meta", title, desc);
  const bookCol = element("span", "catalog-row__book", createBookCover(mat, origIndex, true), meta);
  const masteryCol = element("span", "catalog-row__mastery");
  if (summary.total) {
    masteryCol.append(
      element("span", "catalog-row__prefix", "已掌握 "),
      summary.mastered,
      " / ",
      summary.total,
      " 题",
    );
  } else {
    masteryCol.textContent = "未添加题库";
  }
  const value = mat.selectedSectionIndex + 1;
  const total = mat.sections.length;
  const progress = createProgress({
    value,
    max: total,
    decorative: true,
    size: "sm",
    showPercentage: false,
    className: "catalog-row__mini-progress",
  });
  const posCol = element("span", "catalog-row__position", progress, readingPosText(mat));
  row.title = label;
  row.replaceChildren(bookCol, masteryCol, posCol);
}

function bindCatalogRow(row, openResult) {
  if (openResult) {
    row.addEventListener("click", openResult);
  } else {
    row.addEventListener("click", () => row.focus());
    row.addEventListener("focus", () => {
      const id = row.dataset.materialId;
      if (getState().selectedMaterialId !== id) {
        selectMaterial(id);
      }
    });
    row.addEventListener("dblclick", () => openMaterial(row.dataset.materialId));
  }
  row.addEventListener("keydown", (event) => {
    if (!plainKey(event)) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) {
        if (openResult) {
          row.click();
        } else {
          openMaterial(row.dataset.materialId);
        }
      }
      return;
    }
    const target = {
      ArrowDown: row.nextElementSibling ?? row,
      ArrowUp: row.previousElementSibling ?? row,
      Home: row.parentElement.firstElementChild,
      End: row.parentElement.lastElementChild,
    }[event.key];
    if (target) {
      event.preventDefault();
      target.focus();
    }
  });
}

function fileInfo(name, description, peers, detail) {
  const parts = peers ? nameParts(name, peers, { hideExtension: true }) : [name];
  const title = element("strong", "file-card__name library-name", ...parts);
  title.title = name;
  const desc = element("span", "file-card__desc", element("span", "", description));
  if (detail) {
    desc.append(element("span", "", ` · ${detail}`));
  }
  desc.title = desc.textContent;
  return element("span", "file-card__info", title, desc);
}

function sortButton(node, field, state) {
  const label = field === "name" ? "资料名称" : "掌握进度";
  const active = state.librarySort === field;
  const ascending = active ? state.librarySortDir === -1 : field === "name";
  const current = state.librarySortDir === 1 ? "升序" : "降序";
  const arrow = state.librarySortDir === 1 ? "↑" : "↓";
  node.title = `按${field === "name" ? label : "已掌握题目比例"}${ascending ? "升序" : "降序"}排列`;
  node.setAttribute("aria-pressed", String(active));
  node.setAttribute("aria-label", `${label}排序${active ? `，当前${current}` : ""}`);
  const indicator = element("span", "", active ? arrow : "↕");
  indicator.setAttribute("aria-hidden", "true");
  node.replaceChildren(label, indicator);
}
class PlLibraryView extends HTMLElement {
  #initialized = false;
  #abort = null;
  #unsubscribe = null;
  #observer = null;
  #compact = false;
  #root = null;
  #scroll = null;
  #headBar = null;
  #heading = null;
  #quickActionsSlot = null;
  #headImportBtn = null;
  #startupErrorSlot = null;
  #container = null;
  #emptySlot = null;
  #heroSlot = null;
  #readingLink = null;
  #practiceLink = null;
  #filesSlot = null;
  #catalogSection = null;
  #catalogCount = null;
  #catalogTip = null;
  #recentSortBtn = null;
  #searchInput = null;
  #isSearchComposing;
  #filterSelect = null;
  #nameSortBtn = null;
  #masterySortBtn = null;
  #listSlot = null;
  #quizPicker = null;
  #quizPickerTargetId = null;
  #quizRequest = 0;
  #catalogRows = new Map();
  #searchOrigin = null;
  #filterMenu;
  #activeMaterial;
  #activeLabel;
  #quizAdd;
  #quizAddLabel;
  #more;
  #remove;
  #lastNextId;
  #lastGeneration;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildShell();
      this.#initialized = true;
    }

    this.#filterMenu = enhanceSelect(this.#filterSelect, { signal });
    this.#bindEvents(signal);

    this.#unsubscribe = subscribe((_s, meta = {}) => {
      if (meta.reason === "note-draft" || meta.reason === "backup" || meta.reason === "storage") {
        return;
      }
      if (!this.#root.hidden) {
        const restoreFromError = this.#startupErrorSlot.contains(document.activeElement);
        if (meta.reason === "library-controls") {
          // 列表缩短时保留当前可见区域，避免浏览器将滚动位置强制拉回页首。
          const { scrollTop, clientHeight } = this.#scroll;
          const bottom = scrollTop > 0 ? scrollTop + clientHeight : 0;
          this.#container.style.setProperty("--_visible-bottom", `${bottom}px`);
        }
        this.#sync();
        if (restoreFromError) {
          this.#restorePosition(true);
        }
      }
    });

    window.addEventListener(
      "keydown",
      (event) => {
        if (
          this.#root.hidden ||
          this.#catalogSection.hidden ||
          event.defaultPrevented ||
          event.isComposing ||
          event.keyCode === 229 ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        if (
          !document.querySelector("dialog[open]") &&
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === "f"
        ) {
          event.preventDefault();
          this.#searchInput.focus();
          this.#searchInput.select();
        }
      },
      { signal },
    );

    this.#sync();
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#observer?.disconnect();
    this.#observer = null;
  }

  getScrollContainer() {
    return this.#scroll;
  }

  setVisible(visible, shouldFocusHeading = false) {
    if (!this.#root) {
      return;
    }
    this.#root.hidden = !visible;
    if (!visible) {
      this.#clearSelection();
      this.#compact = false;
      return;
    }
    const state = getState();
    const fresh =
      this.#lastGeneration !== state.generation || this.#lastNextId !== state.nextMaterialId;
    this.#lastGeneration = state.generation;
    this.#lastNextId = state.nextMaterialId;
    this.#sync();
    if (shouldFocusHeading) {
      this.#restorePosition(fresh);
    }
  }

  #restorePosition(fresh) {
    const origin = this.#searchOrigin;
    this.#searchOrigin = null;
    if (!this.#startupErrorSlot.hidden) {
      this.#startupErrorSlot.querySelector("button")?.focus({ preventScroll: true });
      return;
    }
    this.#heading.focus({ preventScroll: true });
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.#root.hidden) {
          return;
        }
        if (fresh) {
          this.#scroll.scrollTop = 0;
        }
        if (this.#headImportBtn.hidden || document.activeElement !== this.#heading) {
          return;
        }
        // 打开练习会更新最近学习顺序，按原题库行定位，避免跳回教材行。
        const result = !fresh && origin ? this.#catalogRows.get(origin.id)?.row : null;
        if (result) {
          this.#scroll.scrollTop += result.getBoundingClientRect().top - origin.top;
        }
        const bookId = origin?.materialId ?? getState().materials[0]?.id;
        const row = result ?? this.#catalogRows.get(bookId)?.row;
        const target = fresh || this.#catalogSection.hidden
          ? this.#readingLink
          : (row ?? this.#searchInput);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "nearest" });
      }),
    );
  }

  #buildShell() {
    this.#root = document.createElement("div");
    this.#root.className = "view-library";

    this.#scroll = document.createElement("div");
    this.#scroll.className = "library-scroll";

    // 持久页头
    this.#headBar = document.createElement("div");
    this.#headBar.className = "library-head-bar";
    const headInner = document.createElement("div");
    headInner.className = "library-head-bar__inner";

    this.#heading = document.createElement("h1");
    this.#heading.className = "t-display";
    this.#heading.tabIndex = -1;
    this.#heading.textContent = "资料库";

    this.#quickActionsSlot = document.createElement("div");
    this.#quickActionsSlot.className = "quick-actions";
    this.#quickActionsSlot.setAttribute("role", "group");
    this.#quickActionsSlot.setAttribute("aria-label", "所选资料操作");
    this.#quickActionsSlot.hidden = true;

    this.#headImportBtn = createButton(
      { variant: "secondary" },
      createIcon("plus", { size: "sm" }),
      element("span", "", "导入学习资料"),
    );

    headInner.append(this.#heading, this.#quickActionsSlot, this.#headImportBtn);
    this.#headBar.append(headInner);

    // 持久异常启动态槽位（1:1 还原 LibraryStartup）
    this.#startupErrorSlot = document.createElement("div");
    this.#startupErrorSlot.className = "startup-error";
    this.#startupErrorSlot.hidden = true;

    // 主容器
    this.#container = document.createElement("div");
    this.#container.className = "library-container";

    // 持久空态槽位
    this.#emptySlot = document.createElement("section");
    this.#emptySlot.className = "library-empty";
    this.#emptySlot.setAttribute("aria-labelledby", "library-empty-title");
    this.#buildEmptySlot();

    // 持久隐藏题库文件选择器
    this.#quizPicker = document.createElement("input");
    this.#quizPicker.type = "file";
    this.#quizPicker.accept = ".json,application/json";
    this.#quizPicker.multiple = true;
    this.#quizPicker.hidden = true;
    this.#quizPicker.setAttribute("aria-label", "选择 JSON 题库");

    // 持久「全部资料」区块（搜索框、筛选、排序表头永不销毁重建）
    this.#catalogSection = document.createElement("section");
    this.#catalogSection.className = "catalog-section";
    this.#catalogSection.setAttribute("aria-labelledby", "catalog-section-heading");

    const toolbar = document.createElement("div");
    toolbar.className = "catalog-toolbar";

    const catH2 = document.createElement("h2");
    catH2.id = "catalog-section-heading";
    catH2.className = "t-h2";
    catH2.textContent = "全部资料";

    this.#catalogCount = document.createElement("span");
    this.#catalogCount.className = "catalog-count";
    this.#catalogCount.setAttribute("role", "status");
    this.#catalogCount.setAttribute("aria-live", "polite");

    this.#recentSortBtn = createButton(
      { variant: "tool", size: "xs", shape: "pill" },
      "最近学习优先",
    );
    this.#recentSortBtn.title = "按最近打开的顺序排列";

    this.#catalogTip = element("span", "catalog-tip", "单击选择，双击打开");
    this.#catalogTip.id = "catalog-tip";

    const right = document.createElement("div");
    right.className = "catalog-toolbar__right";

    const query = createInput({
      type: "search",
      className: "catalog-search",
      label: "搜索书名或题库",
      title: "查找资料（Ctrl+F / ⌘F）",
      placeholder: "搜索书名或题库…",
    });
    this.#searchInput = query.control;
    this.#searchInput.setAttribute("aria-keyshortcuts", "Control+F Meta+F");
    this.#searchInput.dataset.role = "library-search";

    const filter = createSelect({
      className: "catalog-filter",
      title: "全部答对且没有重答草稿时计为全部掌握",
      label: "筛选掌握进度",
      options: [
        { value: "all", label: "全部进度" },
        { value: "needs_practice", label: "仍需练习" },
        { value: "mastered", label: "全部掌握" },
        { value: "no_quiz", label: "未添加题库" },
      ],
    });
    this.#filterSelect = filter.control;
    right.append(query.root, filter.root);
    toolbar.append(catH2, this.#catalogCount, this.#recentSortBtn, this.#catalogTip, right);

    const gridHead = document.createElement("div");
    gridHead.className = "catalog-grid-head";

    const sortOptions = { variant: "tool", size: "xs", className: "catalog-sort-btn" };
    this.#nameSortBtn = createButton(sortOptions);
    this.#masterySortBtn = createButton(sortOptions);

    const posHead = document.createElement("span");
    posHead.textContent = "阅读位置";
    gridHead.append(this.#nameSortBtn, this.#masterySortBtn, posHead);

    this.#listSlot = document.createElement("div");
    this.#catalogSection.append(toolbar, gridHead, this.#listSlot);

    this.#container.append(this.#emptySlot, this.#catalogSection, this.#quizPicker);

    this.#scroll.append(this.#startupErrorSlot, this.#container);
    this.#root.append(this.#headBar, this.#scroll);
    this.replaceChildren(this.#root);
  }

  #buildEmptySlot() {
    const art = document.createElement("img");
    art.className = "library-empty__art";
    art.src = "./assets/media/open-book.svg";
    art.alt = "";
    art.draggable = false;

    const copy = document.createElement("div");
    copy.className = "library-empty__copy";

    const title = document.createElement("h2");
    title.id = "library-empty-title";
    title.className = "t-empty-title";
    title.textContent = "从一本教材开始";

    const desc = document.createElement("p");
    desc.className = "t-empty-lead";
    desc.textContent = "选择教材，可同时添加题库。";

    const actions = document.createElement("div");
    actions.className = "library-empty__actions";

    const importBtn = createButton(
      { variant: "ink", size: "lg", className: "btn--empty-import" },
      createIcon("plus", { size: "sm" }),
      "导入学习资料",
    );
    importBtn.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("pl:open-import", { detail: { trigger: importBtn } }));
    });
    actions.append(importBtn);

    const hint = document.createElement("p");
    hint.className = "t-empty-hint";
    hint.textContent = "教材支持 PDF（含扫描版）、DOCX、EPUB 和 TXT";

    copy.append(title, desc, actions, hint);
    this.#emptySlot.replaceChildren(art, copy);
  }

  #buildStartupError() {
    const title = element("h1", "", "暂时无法打开本地资料库");
    const banner = createBanner(
      { variant: "error", className: "startup-error__banner" },
      getState().loadError || "本地资料库索引无法完成校验。",
    );
    const message = element("p", "", "已暂停自动保存，原有资料不会被空白记录覆盖。");
    const retry = createButton({ variant: "primary" }, "重新读取");
    retry.addEventListener("click", () => {
      if (getState().loadError) {
        retryPersist();
      } else {
        switchDemoPreview(getState().resumeDemo);
      }
    });
    const maintain = createButton({ variant: "secondary" }, "进入恢复维护");
    maintain.setAttribute("aria-haspopup", "dialog");
    maintain.addEventListener("click", () => {
      const contentNode = document.createDocumentFragment();
      contentNode.append(
        element(
          "p",
          "",
          "请先保存并退出其他 PageLoop 窗口。本窗口会等待学习记录保存完毕，再退出并打开维护窗口。",
        ),
        element(
          "p",
          "",
          "进入后可选择 ZIP 备份或保留的旧库。只有重新预检并确认后，才会切换整份资料库。",
        ),
      );
      window.dispatchEvent(
        new CustomEvent("pl:open-confirm", {
          detail: {
            title: "重启并进入恢复维护？",
            maintenance: true,
            contentNode,
            confirmLabel: "重启并进入维护",
            danger: false,
            trigger: maintain,
            onConfirm: () => navigateTo("/recovery"),
          },
        }),
      );
    });
    this.#startupErrorSlot.replaceChildren(
      title,
      banner,
      message,
      element("div", "startup-error__actions", retry, maintain),
    );
  }

  #searchResult() {
    // 显式排序可能改变教材顺序。回车和方向键均取最佳匹配，同等级优先当前教材。
    let best;
    for (const entry of this.#catalogRows.values()) {
      if (
        !best ||
        entry.rank > best.rank ||
        (entry.rank === best.rank && entry.mat === this.#activeMaterial && best.mat !== entry.mat)
      ) {
        best = entry;
      }
    }
    return best;
  }

  #bindEvents(signal) {
    this.#headImportBtn.addEventListener(
      "click",
      () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-import", { detail: { trigger: this.#headImportBtn } }),
        );
      },
      { signal },
    );

    this.#recentSortBtn.addEventListener(
      "click",
      (event) => {
        const header = getState().librarySort === "name" ? this.#nameSortBtn : this.#masterySortBtn;
        setLibraryControls({ librarySort: "recent", librarySortDir: -1 });
        if (event.detail === 0) {
          header.focus();
        }
      },
      { signal },
    );

    this.#isSearchComposing = attachImeEnterGuard(
      this.#searchInput,
      (event) => {
        const result = this.#searchResult();
        if (
          result &&
          !event.repeat &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.shiftKey
        ) {
          if (result.quiz) {
            result.row.click();
          } else {
            openMaterial(result.mat.id);
          }
        }
      },
      { signal },
    );
    // 组词时不改变列表。上屏时 input 和 compositionend 可能先后送达。
    const commitQuery = (event) => {
      if (event.isComposing || this.#isSearchComposing()) {
        return;
      }
      const libraryQuery = this.#searchInput.value;
      if (libraryQuery !== getState().libraryQuery) {
        setLibraryControls({ libraryQuery });
      }
    };
    this.#searchInput.addEventListener("input", commitQuery, { signal });
    this.#searchInput.addEventListener("compositionend", commitQuery, { signal });
    this.#searchInput.addEventListener(
      "keydown",
      (event) => {
        if (this.#isSearchComposing() || !plainKey(event)) {
          return;
        }
        if (event.key === "Escape" && this.#searchInput.value) {
          event.preventDefault();
          setLibraryControls({ libraryQuery: "" });
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          this.#searchResult()?.row.focus();
        }
      },
      { signal },
    );

    this.#filterSelect.addEventListener(
      "change",
      () => setLibraryControls({ libraryFilter: this.#filterSelect.value }),
      { signal },
    );

    this.#nameSortBtn.addEventListener(
      "click",
      () => {
        const st = getState();
        const active = st.librarySort === "name";
        setLibraryControls({
          librarySort: "name",
          librarySortDir: active ? st.librarySortDir * -1 : 1,
        });
      },
      { signal },
    );

    this.#masterySortBtn.addEventListener(
      "click",
      () => {
        const st = getState();
        const active = st.librarySort === "mastery";
        setLibraryControls({
          librarySort: "mastery",
          librarySortDir: active ? st.librarySortDir * -1 : -1,
        });
      },
      { signal },
    );

    this.#quizPicker.addEventListener("change", () => this.#onQuizFile(signal), { signal });
  }

  #sync() {
    const state = getState();
    const isError = Boolean(state.simulatedError);
    const isEmpty = !isError && state.materials.length === 0;
    const hasData = !isError && state.materials.length > 0;

    this.#root.dataset.catalog = String(hasData);
    this.#root.dataset.unavailable = String(isError);
    this.#headBar.hidden = isError;
    if (!hasData) {
      this.#clearSelection();
      this.#compact = false;
    }
    this.#headBar.dataset.empty = String(isEmpty);
    this.#headImportBtn.hidden = !hasData;

    this.#startupErrorSlot.hidden = !isError;
    this.#container.hidden = isError;

    if (isError) {
      this.#heading.className = "t-display";
      this.#quickActionsSlot.hidden = true;
      this.#headBar.dataset.compact = "false";
      this.#buildStartupError();
      return;
    }

    if (isEmpty) {
      this.#heading.className = "t-display";
      this.#quickActionsSlot.hidden = true;
      this.#headBar.dataset.compact = "false";
      this.#emptySlot.hidden = false;
      this.#catalogSection.hidden = true;
      return;
    }

    this.#syncSelection(state);
  }

  #clearSelection() {
    this.#container.style.removeProperty("--_visible-bottom");
    this.#quizRequest++;
    this.#quizPickerTargetId = null;
    this.#observer?.disconnect();
    this.#observer = null;
    this.#heroSlot?.remove();
    this.#filesSlot?.remove();
    this.#heroSlot = null;
    this.#readingLink = null;
    this.#practiceLink = null;
    this.#filesSlot = null;
    this.#quizAdd = null;
    this.#quizAddLabel = null;
    this.#more = null;
    this.#remove = null;
    this.#activeMaterial = null;
  }

  #syncSelection(state) {
    const labels = materialLabels(state.materials);
    // 搜索只筛选列表；选中另一行后才切换上方的教材与配套题库。
    const material =
      state.materials.find((m) => m.id === state.selectedMaterialId) ?? state.materials[0];
    const showCatalog = state.materials.length > 1 || getMaterialQuizzes(material).length > 1;
    const before = this.#activeMaterial;
    const label = labels.get(material.id);
    this.#emptySlot.hidden = true;
    this.#catalogSection.hidden = !showCatalog;

    if (before?.id !== material.id) {
      this.#clearSelection();
    }
    if (this.#activeMaterial !== material || this.#activeLabel !== label) {
      this.#activeMaterial = material;
      this.#activeLabel = label;
      this.#quizRequest++;
      if (!this.#heroSlot) {
        this.#heroSlot = element("section", "hero-card");
        this.#filesSlot = element("section", "files-section");
        this.#filesSlot.setAttribute("aria-labelledby", "files-section-title");
        this.#catalogSection.before(this.#heroSlot, this.#filesSlot);
      }
      const index = state.materials.indexOf(material);
      const sameBook = before?.id === material.id && before.sections === material.sections;
      const summary = getPracticeSummary(material);
      const target = targetQuestion(material, summary);
      this.#syncHeroCard(material, index, sameBook, summary, target, labels.values());
      this.#syncFilesSection(material, target);
      this.#observeHeroCard();
      this.#syncHeaderCompact(material);
    }
    if (showCatalog) {
      this.#syncCatalogSection(state, material, filteredMaterials(state, labels), labels);
    } else {
      this.#catalogRows.clear();
      this.#listSlot.replaceChildren();
    }
  }

  #syncHeaderCompact(material) {
    const compact = Boolean(material && this.#compact);
    this.#headBar.dataset.compact = String(compact);
    this.#heading.className = compact ? "sr-only" : "t-display";
    this.#quickActionsSlot.hidden = !compact;
    if (!compact) {
      return;
    }
    const title = element("strong", "quick-actions__title library-name", ...nameParts(this.#activeLabel));
    title.title = this.#activeLabel;
    const link = materialLink(material, { variant: "primary", size: "sm" });
    link.textContent = "打开";
    const nodes = [title, link];
    const target = targetQuestion(material, getPracticeSummary(material));
    if (target) {
      const practice = materialLink(
        material,
        { variant: "secondary", size: "sm" },
        "practice",
        target,
      );
      practice.textContent = "练习";
      if (practice.title) {
        practice.setAttribute("aria-label", `${practice.title}，${target.label}`);
      }
      nodes.push(practice);
    }
    const notes = materialLink(material, { variant: "link", size: "sm" }, "notes");
    notes.textContent = "笔记";
    this.#quickActionsSlot.replaceChildren(...nodes, notes);
  }

  #observeHeroCard() {
    if (this.#observer) {
      return;
    }
    this.#observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (entry.target !== this.#heroSlot || this.#root.hidden) {
        return;
      }
      const compact = !entry.isIntersecting;
      if (compact !== this.#compact) {
        this.#compact = compact;
        this.#syncHeaderCompact(this.#activeMaterial);
      }
    });
    this.#observer.observe(this.#heroSlot);
  }

  #focusReading() {
    const fallback = this.#catalogSection.hidden
      ? this.querySelector(".library-empty__actions button")
      : this.#searchInput;
    (this.#readingLink ?? fallback)?.focus();
  }

  #chooseQuiz(material) {
    this.#quizPickerTargetId = material.id;
    this.#quizPicker.click();
  }

  #quizError(message) {
    const feedback = this.#filesSlot.querySelector(".files-feedback");
    if (!message) {
      feedback.hidePopover();
      return;
    }
    const text = feedback.querySelector("[role=alert]");
    text.textContent = message;
    this.#quizAdd.setAttribute("aria-describedby", text.id);
    feedback.showPopover({ source: this.#quizAdd });
  }

  #quizLoading(loading) {
    if (this.#remove) {
      this.#remove.disabled = loading;
    }
    if (!this.#quizAdd) {
      return;
    }
    this.#quizAdd.disabled = loading;
    this.#quizAdd.setAttribute("aria-busy", String(loading));
    if (this.#quizAddLabel) {
      this.#quizAddLabel.data = loading ? "正在核对…" : "添加题库";
    }
  }

  async #onQuizFile(signal) {
    const files = [...(this.#quizPicker.files || [])];
    this.#quizPicker.value = "";
    const material = this.#activeMaterial;
    const targetId = this.#quizPickerTargetId;
    this.#quizPickerTargetId = null;
    if (!files.length || !material || targetId !== material.id) {
      return;
    }
    const request = ++this.#quizRequest;
    const current = () =>
      !signal.aborted &&
      request === this.#quizRequest &&
      getMaterialById(targetId) === material &&
      !this.#root.hidden;
    this.#quizAdd?.focus({ preventScroll: true });
    this.#quizError("");
    this.#quizLoading(true);
    try {
      const parsed = [];
      for (const file of files) {
        const rawQuizJson = await readQuizText(file);
        if (!current()) {
          return;
        }
        const { questions, error } = parseQuizJson(rawQuizJson, file.name);
        if (error) {
          this.#quizError(`「${file.name}」：${error}`);
          return;
        }
        parsed.push({ quizFileName: file.name, questions });
      }
      const choice = await chooseQuizAdditions(parsed, { material, trigger: this.#quizAdd, signal });
      if (!current() || !choice) {
        return;
      }
      if (choice.openQuiz) {
        openQuiz(material, choice.openQuiz);
        return;
      }
      const result = addQuizzes(targetId, choice.items);
      if (result.error) {
        this.#quizError(result.error);
      }
      if (this.#activeMaterial?.id === targetId && this.#quizAdd) {
        this.#quizAdd.focus({ preventScroll: true });
      } else {
        this.#focusReading();
      }
    } catch (error) {
      if (current()) {
        this.#quizError(error.message);
      }
    } finally {
      if (current()) {
        this.#quizLoading(false);
        if (document.activeElement === document.body) {
          this.#quizAdd.focus({ preventScroll: true });
        }
      }
    }
  }

  #syncHeroCard(material, index, sameBook, summary, target, peers) {
    const isMostRecent = index === 0;
    const context = isMostRecent ? "最近学习" : "所选资料";
    const stats = createHeroStats(material, summary);
    const more = sameBook
      ? this.#more
      : createButton(
          { variant: "tool", shape: "circle", className: "hero-card__more", label: "更多操作" },
          createIcon("ellipsis"),
        );
    const remove = createRemoveButton(material, summary, this.#activeLabel, more, () =>
      this.#focusReading(),
    );
    this.#heroSlot.setAttribute("aria-label", context);
    const duplicateTag = this.#activeLabel === material.title ? null : `#${displayNumber(material)}`;
    const eyebrowText = [context, duplicateTag, material.author].filter(Boolean).join(" · ");
    // 同一教材更换题库时，封面、阅读入口和文件选择器的触发按钮留在原位。
    if (sameBook) {
      const eyebrow = this.#heroSlot.querySelector(".hero-card__eyebrow");
      if (eyebrow.textContent !== eyebrowText) {
        eyebrow.textContent = eyebrowText;
      }
      const title = this.#heroSlot.querySelector(".hero-card__title");
      if (title.title !== this.#activeLabel) {
        title.replaceChildren(...nameParts(material.title, peers));
        title.title = this.#activeLabel;
      }
      this.#remove.replaceWith(remove);
      this.#remove = remove;
      this.#heroSlot.querySelector(".hero-card__stats").replaceWith(stats);
      this.#syncActions(material, target, isMostRecent);
      return;
    }
    const eyebrow = element("p", "hero-card__eyebrow", eyebrowText);
    this.#remove = remove;
    this.#more = more;
    const menu = element("div", "popover-panel hero-menu", remove);
    menu.id = `hero-more-menu-${material.id}`;
    menu.popover = "auto";
    more.setAttribute("popovertarget", menu.id);
    more.setAttribute("aria-controls", menu.id);
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" && plainKey(event) && menu.matches(":popover-open")) {
        event.preventDefault();
        this.#remove.focus();
      }
    });
    menu.addEventListener("beforetoggle", (event) => {
      more.setAttribute("aria-expanded", String(event.newState === "open"));
    });
    const top = element("div", "hero-card__top", eyebrow, more, menu);
    const h2 = element("h2", "t-hero hero-card__title library-name", ...nameParts(material.title, peers));
    h2.title = this.#activeLabel;
    const body = element("div", "hero-card__body", h2, stats);
    const actions = this.#actions(material);
    this.#syncActions(material, target, isMostRecent);
    const commands = element("div", "hero-card__commands", actions);
    const cover = element("div", "hero-card__cover", createBookCover(material, index));
    this.#heroSlot.replaceChildren(top, body, commands, cover);
  }

  #actions(material) {
    this.#readingLink = materialLink(material, { variant: "primary" });
    const notes = materialLink(material, { variant: "link-muted" }, "notes");
    notes.textContent = "查看笔记";
    const links = element("div", "hero-card__links", notes);
    return element("div", "hero-card__actions", this.#readingLink, links);
  }

  #syncActions(material, target, recent) {
    const open = this.#readingLink;
    const text = !recent ? "打开资料" : "继续阅读";
    if (open.textContent !== text) {
      open.textContent = text;
    }
    this.#practiceLink?.remove();
    this.#practiceLink = null;
    if (target) {
      const practice = materialLink(
        material,
        { variant: "secondary", className: "hero-card__practice" },
        "practice",
        target,
      );
      if (practice.title) {
        const peers = quizLabels(getMaterialQuizzes(material)).values();
        const parts = nameParts(practice.title, peers, { hideExtension: true });
        const name = element("span", "library-name", ...parts);
        practice.append(name, "·");
        practice.setAttribute("aria-label", `${name.textContent}，${target.label}`);
      }
      practice.append(element("span", "hero-card__task", target.label));
      open.after(practice);
      this.#practiceLink = practice;
    }
  }

  #fileHeading(material, count = 0) {
    const h2 = element("h2", "t-h2", "配套题库");
    h2.id = "files-section-title";
    const text = element("p", "files-feedback__text");
    text.id = "library-quiz-error";
    text.setAttribute("role", "alert");
    const close = createButton(
      { variant: "tool", shape: "circle", size: "xs", label: "关闭题库错误提示" },
      createIcon("close"),
    );
    // 错误提示脱离标题行，关掉提示或切换教材时不改变下方双击目标的位置。
    const feedback = element("div", "popover-panel files-feedback", text, close);
    feedback.popover = "auto";
    feedback.addEventListener("beforetoggle", (event) => {
      if (event.newState === "closed") {
        this.#quizAdd?.removeAttribute("aria-describedby");
      }
    });
    close.addEventListener("click", () => {
      feedback.hidePopover();
      this.#quizAdd?.focus({ preventScroll: true });
    });
    const heading = element("div", "files-heading", h2);
    if (count > 0) {
      heading.append(createBadge({ className: "files-heading__count" }, `${count} 套`));
    }
    if (count > 1) {
      const all = createButton(
        { variant: "link", size: "xs", className: "files-heading__all", label: "查看全部题库" },
        element("span", "", element("span", "files-heading__verb", "查看"), "全部"),
      );
      all.setAttribute("aria-haspopup", "dialog");
      all.addEventListener("click", () => this.#openQuizList(material, all));
      if (count === 2) {
        all.classList.add("files-heading__all--narrow");
      }
      heading.append(all);
    }
    if (count > 0) {
      this.#quizAddLabel = document.createTextNode("添加题库");
      const add = createButton(
        { size: "xs", className: "files-heading__add" },
        createIcon("plus", { size: "xs" }),
        this.#quizAddLabel,
      );
      add.addEventListener("click", () => this.#chooseQuiz(material));
      heading.append(add);
      this.#quizAdd = add;
    }
    heading.append(feedback);
    return heading;
  }

  #confirmRemoveQuiz(material, quiz, label, trigger) {
    const qs = getQuizSummary(quiz);
    const apply = () => {
      trigger.closest("dialog")?.close();
      removeQuiz(material.id, quiz.id);
      if (this.#quizAdd) {
        this.#quizAdd.focus({ preventScroll: true });
      } else {
        this.#focusReading();
      }
    };
    // 未作答的题库也需确认，防止连击误删原位补上的下一套题库。
    const hasProgress = qs.completed > 0 || qs.hasDraft;
    const content = document.createDocumentFragment();
    content.append(
      element(
        "p",
        "",
        hasProgress
          ? "这套题库的作答记录、草稿、自评和错题将一并清除，无法撤销。其他题库、阅读进度和笔记会保留。"
          : "原始文件会保留，之后可以重新添加这套题库。",
      ),
      element(
        "div",
        "dialog-summary-box",
        element("strong", "", label),
        element("span", "", `共 ${qs.total} 题` + (hasProgress ? ` · 已作答 ${qs.completed} 题` : "")),
      ),
    );
    window.dispatchEvent(
      new CustomEvent("pl:open-confirm", {
        detail: {
          title: "确认移除题库？",
          contentNode: content,
          confirmLabel: "确认移除",
          danger: true,
          trigger,
          onConfirm: apply,
        },
      }),
    );
  }

  #quizCard(material, quiz, labels, mode) {
    const label = labels.get(quiz.id);
    const qs = getQuizSummary(quiz);
    const preview = createButton(
      { unstyled: true, className: "file-card" },
      createIcon("square-menu", { size: "xl" }),
    );
    const detail = qs.pendingEval ? `待自评 ${qs.pendingEval} 题` : summarizeQuizTypes(quiz.questions);
    const description = `已掌握 ${qs.mastered} / ${qs.total} 题`;
    preview.append(fileInfo(label, description, mode === "list" ? null : labels.values(), detail));
    // 摘要中的「当前」只标在续答目标上。完整列表保留阅读器当前选中的题库。
    const current = labels.size > 1 && quiz.id === material.activeQuizId && mode !== "other";
    if (current) {
      preview.setAttribute("aria-current", "true");
    }
    if (qs.hasDraft || current) {
      preview.append(
        createBadge(
          { variant: qs.hasDraft ? "neutral" : "accent", className: "file-card__active" },
          qs.hasDraft ? "有草稿" : "当前",
        ),
      );
    }
    preview.setAttribute("aria-haspopup", "dialog");
    preview.addEventListener("click", () =>
      window.dispatchEvent(
        new CustomEvent("pl:open-quiz-preview", {
          detail: { material, quiz, trigger: preview },
        }),
      ),
    );
    const practice = createButton({ variant: "tool", size: "xs" }, "练习");
    practice.setAttribute("aria-label", `练习 ${label}`);
    practice.addEventListener("click", () => {
      practice.closest("dialog")?.close();
      openQuiz(material, quiz);
    });
    const remove = createButton(
      { variant: "tool", tone: "danger", shape: "circle", size: "xs", className: "file-card__remove" },
      createIcon("trash", { size: "xs" }),
    );
    remove.setAttribute("aria-label", `移除题库 ${label}`);
    remove.setAttribute("aria-haspopup", "dialog");
    remove.title = "移除题库";
    remove.addEventListener("click", () => this.#confirmRemoveQuiz(material, quiz, label, remove));
    return element(
      "div", "file-card-wrap", preview, element("div", "file-card-actions", practice, remove),
    );
  }

  #openQuizList(material, trigger) {
    const quizzes = getMaterialQuizzes(material);
    const labels = quizLabels(quizzes);
    const list = element("div", "dialog__body quiz-collection");
    for (const quiz of quizzes) {
      list.append(this.#quizCard(material, quiz, labels, "list"));
    }
    const { dialog, closeButton } = createDialog({
      title: "全部题库",
      titleId: "all-quizzes-title",
      showClose: true,
      content: [list],
    });
    this.#root.append(dialog);
    dialog.addEventListener("close", () => afterDialogExit(dialog, () => dialog.remove()), { once: true });
    openModalDialog(dialog, { trigger, initialFocus: closeButton });
  }

  #syncFilesSection(material, target) {
    const quizzes = getMaterialQuizzes(material);
    if (!quizzes.length) {
      const quiz = createButton({ unstyled: true, className: "file-card" });
      this.#quizAdd = quiz;
      this.#quizAddLabel = null;
      quiz.append(
        createIcon("square-menu", { size: "xl", tone: "muted" }),
        fileInfo("添加配套题库", "支持同时选择多份 JSON"),
        createIcon("plus"),
      );
      quiz.addEventListener("click", () => this.#chooseQuiz(material));
      this.#filesSlot.replaceChildren(
        this.#fileHeading(material, 0),
        element("div", "files-strip", quiz),
      );
      return;
    }

    const labels = quizLabels(quizzes);
    const active = getActiveQuiz(material);
    const strip = element("div", "files-strip");
    // 首张卡片始终是主卡的练习目标，窄窗口只展示这一张。
    const first = target?.quiz ?? active;
    strip.append(this.#quizCard(material, first, labels, "target"));
    const other = first.id === active.id ? quizzes.find((q) => q.id !== first.id) : active;
    if (other) {
      strip.append(this.#quizCard(material, other, labels, "other"));
    }
    this.#filesSlot.replaceChildren(this.#fileHeading(material, quizzes.length), strip);
  }

  #syncCatalogSection(state, activeMaterial, filtered, labels) {
    const total = state.materials.length;
    this.#catalogTip.hidden = !filtered.length;
    const count = String(filtered.length === total ? total : `${filtered.length} / ${total}`);
    if (this.#catalogCount.firstChild?.textContent !== count) {
      this.#catalogCount.replaceChildren(count, " 本教材");
    }
    this.#recentSortBtn.setAttribute("aria-pressed", String(state.librarySort === "recent"));
    this.#recentSortBtn.hidden = state.librarySort === "recent";
    if (!this.#isSearchComposing() && this.#searchInput.value !== state.libraryQuery) {
      this.#searchInput.value = state.libraryQuery;
    }
    if (this.#filterSelect.value !== state.libraryFilter) {
      this.#filterSelect.value = state.libraryFilter;
      this.#filterMenu.sync();
    }
    sortButton(this.#nameSortBtn, "name", state);
    sortButton(this.#masterySortBtn, "mastery", state);
    this.#syncCatalogRows(filtered, activeMaterial, state, labels);
  }

  #showEmptyFilter(query, filter) {
    const message = {
      mastered: "还没有全部掌握的资料",
      needs_practice: "没有仍需练习的资料",
      no_quiz: "所有教材都已添加题库",
    };
    const emptyFilter = element(
      "div",
      "catalog-none",
      element("p", "", query ? "没有找到匹配的教材或题库" : message[filter]),
    );
    const addReset = (label, patch) => {
      const reset = createButton({ variant: "link" }, label);
      reset.addEventListener("click", () => {
        this.#searchInput.focus();
        setLibraryControls(patch);
      });
      emptyFilter.append(reset);
    };
    if (filter !== "all") {
      addReset("清除筛选", { libraryFilter: "all" });
    }
    if (query) {
      addReset("清空搜索", { libraryQuery: "" });
    }
    if (query && filter !== "all") {
      addReset("全部重置", { libraryFilter: "all", libraryQuery: "" });
    }
    this.#listSlot.replaceChildren(emptyFilter);
  }

  #syncCatalogRows(filtered, activeMaterial, state, labels) {
    const focused = this.#listSlot.contains(document.activeElement);
    const currentId = focused ? document.activeElement.dataset.entryId : null;
    const before = [...this.#catalogRows.keys()].indexOf(currentId);
    if (filtered.length === 0) {
      this.#catalogRows.clear();
      if (focused) {
        this.#searchInput.focus();
      }
      this.#showEmptyFilter(state.libraryQuery.trim(), state.libraryFilter);
      return;
    }

    const list = this.#listSlot.querySelector(".catalog-list") || document.createElement("div");
    const next = new Map();
    const activeId = activeMaterial.id;
    const tabId = filtered.some(({ m }) => m.id === activeId) ? activeId : filtered[0].m.id;
    const indices = new Map(state.materials.map((m, index) => [m.id, index]));
    list.className = "catalog-list";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "学习资料列表");
    list.setAttribute("aria-describedby", "catalog-tip");
    for (const { m: mat, hits, bookRank } of filtered) {
      const entry = this.#catalogEntry(mat, indices.get(mat.id), labels);
      entry.rank = bookRank;
      entry.row.tabIndex = mat.id === tabId ? 0 : -1;
      entry.row.setAttribute("aria-selected", String(mat.id === activeId));
      next.set(mat.id, entry);
      for (const hit of hits) {
        const id = `${mat.id}:${hit.quiz.id}`;
        const match = this.#quizEntry(id, mat, entry.label, hit);
        match.rank = hit.rank;
        next.set(id, match);
      }
    }
    this.#reorderCatalog(list, next);
    if (focused) {
      const target =
        next.get(currentId)?.row || list.children[Math.min(Math.max(0, before), next.size - 1)];
      target.focus({ preventScroll: true });
    }
  }

  #quizEntry(id, mat, materialLabel, { quiz, label, names }) {
    const previous = this.#catalogRows.get(id);
    const row = previous?.row ?? createButton({ unstyled: true, className: "catalog-quiz" });
    if (!previous) {
      row.dataset.materialId = mat.id;
      row.dataset.entryId = id;
      row.tabIndex = -1;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", "false");
      bindCatalogRow(row, () => {
        const entry = this.#catalogRows.get(id);
        if (entry) {
          this.#searchOrigin = { id, materialId: entry.mat.id, top: row.getBoundingClientRect().top };
          openQuiz(entry.mat, entry.quiz);
        }
      });
    }
    // 题库可能跨教材重名。教材的重名编号也可能在移除另一本教材后改变。
    if (previous?.label !== label || previous.materialLabel !== materialLabel) {
      row.setAttribute("aria-label", `练习题库 ${label}，教材 ${materialLabel}`);
    }
    if (previous?.label !== label || previous.mat.quizzes !== mat.quizzes) {
      row.title = label;
      const parts = nameParts(label, names.values(), { result: true, hideExtension: true });
      row.replaceChildren(
        createIcon("square-menu", { size: "sm", tone: "muted" }),
        element("span", "library-name", ...parts),
        element("span", "catalog-quiz__action", "练习"),
      );
    }
    return { row, mat, quiz, label, materialLabel };
  }

  #catalogEntry(mat, origIndex, labels) {
    const label = labels.get(mat.id);
    const previous = this.#catalogRows.get(mat.id);
    const row = previous?.row ?? createButton({ unstyled: true, className: "catalog-row" });
    if (!previous) {
      row.dataset.materialId = mat.id;
      row.dataset.entryId = mat.id;
      row.setAttribute("role", "option");
      bindCatalogRow(row);
    }
    if (
      previous?.mat !== mat ||
      previous.origIndex !== origIndex ||
      previous.label !== label ||
      previous.bookCount !== labels.size
    ) {
      renderCatalogRow(row, mat, origIndex, label, labels.values());
    }
    return { row, mat, origIndex, label, bookCount: labels.size };
  }

  #reorderCatalog(list, next) {
    for (const [id, { row }] of this.#catalogRows) {
      if (!next.has(id)) {
        row.remove();
      }
    }
    this.#catalogRows = next;
    // 保留聚焦行本身，调整它前后的兄弟节点，使滚动锚点随重排正常移动。
    let anchor = null;
    const rows = [...next.values()];
    for (const { row } of rows.reverse()) {
      if (row.parentElement !== list || row.nextElementSibling !== anchor) {
        list.insertBefore(row, anchor);
      }
      anchor = row;
    }
    if (!list.isConnected) {
      this.#listSlot.replaceChildren(list);
    }
  }
}

export function registerLibraryView() {
  if (!customElements.get("pl-library-view")) {
    customElements.define("pl-library-view", PlLibraryView);
  }
}
