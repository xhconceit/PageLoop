import { createIcon } from "../icons.js";
import { attachImeEnterGuard } from "../ime.js";
import { displayNumber, materialLabels } from "../library-data.js";
import { groupQuestions } from "../practice-navigation.js";
import { readQuizText } from "../quiz.js";
import { navigateTo, setRouteLink } from "../router.js";
import { enhanceSelect } from "../selection.js";
import {
  getMaterialById,
  getPracticeSummary,
  getState,
  isSameQuiz,
  parseQuizJson,
  removeMaterial,
  replaceQuiz,
  retryPersist,
  selectMaterial,
  setLibraryControls,
  subscribe,
  switchDemoPreview,
  touchMaterial,
} from "../store.js";

import { collectAnnotationEntries } from "./notes-panel.js";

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

function button(className, ...children) {
  const node = element("button", className, ...children);
  node.type = "button";
  return node;
}

const normalize = (s) => s.normalize("NFKC").toLocaleLowerCase();
const byTitle = new Intl.Collator("zh-CN", { numeric: true });

function filteredMaterials(state, labels) {
  const { materials, libraryFilter, librarySort, librarySortDir } = state;
  if (materials.length < 2) {
    return materials;
  }
  const words = normalize(state.libraryQuery).trim().split(/\s+/).filter(Boolean);
  const results = [];
  for (const m of materials) {
    const summary = getPracticeSummary(m);
    if (libraryFilter !== "all" && summary.finished !== (libraryFilter === "mastered")) {
      continue;
    }
    const text = normalize(
      [labels.get(m.id), m.bookTitle, m.author, m.fileName, m.quizFileName].join("\n"),
    );
    if (words.every((word) => text.includes(word))) {
      results.push({ m, ratio: summary.total ? summary.mastered / summary.total : 0 });
    }
  }
  if (librarySort !== "recent") {
    results.sort((a, b) => {
      const byName = byTitle.compare(a.m.title, b.m.title);
      return librarySort === "name"
        ? byName * librarySortDir
        : (a.ratio - b.ratio) * librarySortDir || byName;
    });
  }
  return results.map((item) => item.m);
}

function getCoverForMaterial(material, index) {
  const number = displayNumber(material);
  const ordinal = typeof number === "number" ? number - 1 : index;
  return COVER_ASSETS[ordinal % COVER_ASSETS.length];
}

function targetQuestion(material, summary) {
  const { answers, questions, id } = material;
  const first = questions[0]?.number;
  if (!first) {
    return null;
  }
  if (summary.finished) {
    return { number: first, label: "回顾练习" };
  }
  const active = document.querySelector("pl-reader-view")?.getActiveQuestionNumber?.(id);
  const ids = questions.map((q) => q.number);
  if (ids.includes(active)) {
    ids.unshift(active);
  }
  const draft = ids.find((idNumber) => {
    const record = answers[idNumber];
    return (
      record?.retrying ||
      (record?.submitted == null && [record?.draft].flat().some((part) => part?.trim()))
    );
  });
  const mistake = ids.find((idNumber) => answers[idNumber]?.result === "wrong");
  const waiting = ids.find((idNumber) => answers[idNumber]?.result === "pending_eval");
  const number =
    draft ?? mistake ?? waiting ?? ids.find((n) => answers[n]?.result !== "correct") ?? first;
  if (!draft && mistake) {
    return { number, label: `回到第 ${number} 题` };
  }
  const start = !draft && !summary.completed && number === first;
  return { number, label: start ? "进入练习" : `继续第 ${number} 题` };
}

function readerPath(id, panel) {
  return `/reader/${id}${panel ? `/${panel}` : ""}`;
}

function openMaterial(id, panel, number) {
  if (number) {
    document.querySelector("pl-reader-view")?.openQuestion?.(id, number);
  }
  touchMaterial(id);
  navigateTo(readerPath(id, panel));
}

function resumeMaterial(id) {
  const m = getMaterialById(id);
  if (!m) {
    return;
  }
  const summary = getPracticeSummary(m);
  if (summary.hasDraft || summary.mistakes) {
    openMaterial(id, "practice", targetQuestion(m, summary)?.number);
  } else {
    openMaterial(id);
  }
}

function materialLink(material, className, panel, number) {
  const link = element("a", className);
  setRouteLink(link, readerPath(material.id, panel), () => {
    openMaterial(material.id, panel, number);
  });
  return link;
}

function bookDescription(m) {
  return `${m.format} 教材 · ${m.sections.length} ${m.format === "PDF" ? "页" : "个小节"}`;
}

function independentCount(material, questions) {
  const { byNumber } = groupQuestions({ ...material, questions });
  return questions.filter((q) => byNumber.get(q.number).index === null).length;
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
  const names = [...new Set(questions.map((q) => TYPE_SHORT_NAMES[q.type] || "练习"))];
  return names.join(" / ");
}

function readingPosText(material) {
  const unit = material.format === "PDF" ? "页" : "节";
  return `第 ${material.selectedSectionIndex + 1} / ${material.sections.length} ${unit}`;
}

function confirmQuizReplacement(material, nextName, summary, applyReplacement, trigger, questions) {
  const draftCount = Object.values(material.answers || {}).filter(
    (r) => r.retrying || (r.submitted == null && [r.draft].flat().some((part) => part?.trim())),
  ).length;
  const assessedCount = material.questions.filter((question) => {
    if (!["short_answer", "essay"].includes(question.type)) {
      return false;
    }
    const record = material.answers[question.number];
    const rated = (answer) => ["correct", "wrong"].includes(answer?.result);
    return rated(record) || record?.history?.some(rated);
  }).length;
  const content = document.createDocumentFragment();
  const lead = document.createElement("p");
  lead.textContent =
    "更换后会清空这本教材的作答历史、草稿、自评和错题，无法撤销。阅读进度和笔记会保留。";
  const dl = document.createElement("dl");
  dl.className = "dialog-kv";
  const rowOld = document.createElement("div");
  rowOld.className = "dialog-kv__row";
  const dtOld = document.createElement("dt");
  dtOld.textContent = "原题库";
  const ddOld = document.createElement("dd");
  ddOld.textContent = material.quizFileName || "配套题库.json";
  rowOld.append(dtOld, ddOld);
  const rowNew = document.createElement("div");
  rowNew.className = "dialog-kv__row";
  const dtNew = document.createElement("dt");
  dtNew.textContent = "新题库";
  const ddNew = document.createElement("dd");
  ddNew.textContent = nextName;
  const independent = independentCount(material, questions);
  if (independent) {
    const linked = questions.length - independent;
    ddNew.append(
      element(
        "span",
        "dialog-independent",
        `${linked ? `${linked} 题已关联教材，` : ""}${independent} 题按题库章节独立练习。`,
      ),
    );
  }
  rowNew.append(dtNew, ddNew);
  dl.append(rowOld, rowNew);
  const counts = document.createElement("p");
  counts.className = "dialog-danger-counts";
  counts.append(
    element("span", "", "已作答 ", summary.completed, " 题"),
    element("span", "", "草稿 ", draftCount, " 题"),
    element("span", "", "自评 ", assessedCount, " 题"),
  );
  content.append(lead, dl, counts);

  window.dispatchEvent(
    new CustomEvent("pl:open-confirm", {
      detail: {
        title: "确认更换题库？",
        contentNode: content,
        confirmLabel: "确认更换",
        danger: true,
        trigger,
        onConfirm: applyReplacement,
      },
    }),
  );
}

function statDot(className = "") {
  const node = element("span", `hero-card__dot ${className}`.trim(), "·");
  node.setAttribute("aria-hidden", "true");
  return node;
}

function parseBookTitle(label) {
  const match = label.match(/^(#\d+)\s*·\s*(.*)$/);
  const duplicateTag = match ? match[1] : null;
  const full = match ? match[2] : label;
  const authorMatch = full.match(/^(.*?)\s*[（(]([^（）()]+)[）)]\s*$/);
  return {
    title: (authorMatch ? authorMatch[1] : full).trim() || full,
    author: authorMatch ? authorMatch[2].trim() : null,
    duplicateTag,
  };
}

function createHeroStats(material, summary, multiple) {
  const { total, mastered, mistakes, hasDraft } = summary;
  const totalSections = material.sections?.length || 1;
  const currentSection = Math.min(totalSections, (material.selectedSectionIndex ?? 0) + 1);
  const ratio = Math.round((currentSection / totalSections) * 100);
  const progress = element("span", "progress hero-card__progress");
  progress.setAttribute("aria-hidden", "true");
  progress.style.setProperty("--_ratio", `${ratio}%`);
  progress.append(element("span", "progress__track", element("span", "progress__fill")));
  const position = element("span", "hero-card__reading", progress, readingPosText(material), ` (${ratio}%)`);
  const stats = element("p", "hero-card__stats", position);
  const showMastered = !multiple && total;
  if (showMastered) {
    stats.append(
      element(
        "span",
        "",
        statDot("hero-card__dot--wide"),
        "已掌握 ",
        mastered,
        " / ",
        total,
        " 题",
      ),
    );
  }
  stats.append(
    element(
      "span",
      "",
      statDot(showMastered ? "" : "hero-card__dot--wide"),
      "笔记 ",
      collectAnnotationEntries(material).length,
      " 条",
    ),
  );
  if (mistakes) {
    const link = materialLink(
      material,
      "btn btn--link btn--xs btn--pill hero-card__mistakes",
      "mistakes",
    );
    link.append("待订正 ", mistakes, " 题");
    stats.append(link);
  }
  if (hasDraft) {
    stats.append(element("span", "badge badge--neutral", "有作答草稿"));
  }
  return stats;
}

function createRemoveButton(material, summary, label, refocus) {
  const remove = button(
    "btn btn--link btn--sm hero-card__remove",
    createIcon("trash", { size: "xs" }),
    "移除教材",
  );
  remove.setAttribute("aria-haspopup", "dialog");
  remove.addEventListener("click", () => {
    const content = document.createDocumentFragment();
    const lead = element("p", "", "将清除这本教材的阅读进度、标注和笔记");
    if (summary.total) {
      lead.append("，以及配套题库、作答记录和草稿");
    }
    lead.append("。此操作无法撤销，原始文件会保留。");
    const box = element("div", "dialog-summary-box", element("strong", "", label));
    if (summary.total) {
      box.append(element("span", "", "配套题库 · ", material.quizFileName));
    }
    content.append(lead, box);
    window.dispatchEvent(
      new CustomEvent("pl:open-confirm", {
        detail: {
          title: "确认移除教材？",
          contentNode: content,
          confirmLabel: "确认移除",
          danger: true,
          trigger: remove,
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

function renderCatalogRow(row, mat, origIndex, label) {
  const summary = getPracticeSummary(mat);
  const info = summary.total ? `${mat.format} + ${summary.total} 题配套题库` : bookDescription(mat);
  const description = mat.author ? `${mat.author} · ${info}` : info;
  const title = element("strong", "catalog-row__title", label);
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
    masteryCol.textContent = "未添加";
  }
  const value = mat.selectedSectionIndex + 1;
  const total = mat.sections.length;
  const track = element("span", "progress__track", element("span", "progress__fill"));
  const progress = element("span", "progress catalog-row__mini-progress", track);
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-label", `${label}阅读位置`);
  progress.setAttribute("aria-valuemin", "0");
  progress.setAttribute("aria-valuemax", String(total));
  progress.setAttribute("aria-valuenow", String(value));
  progress.setAttribute("aria-valuetext", readingPosText(mat));
  progress.style.setProperty("--_ratio", `${(100 * value) / total}%`);
  const posCol = element("span", "catalog-row__position", progress, readingPosText(mat));
  row.title = label;
  row.replaceChildren(bookCol, masteryCol, posCol);
}

function bindCatalogRow(row) {
  row.addEventListener("click", () => row.focus());
  row.addEventListener("focus", () => {
    const id = row.dataset.materialId;
    if (getState().selectedMaterialId !== id) {
      selectMaterial(id);
    }
  });
  row.addEventListener("dblclick", () => resumeMaterial(row.dataset.materialId));
  row.addEventListener("keydown", (event) => {
    if (!plainKey(event)) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) {
        resumeMaterial(row.dataset.materialId);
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

function fileInfo(name, description) {
  const title = element("strong", "file-card__name", name);
  title.title = name;
  const desc = element("span", "file-card__desc", description);
  desc.title = description;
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
  #filesSlot = null;
  #catalogSection = null;
  #catalogCount = null;
  #catalogTip = null;
  #recentSortBtn = null;
  #searchInput = null;
  #filterSelect = null;
  #nameSortBtn = null;
  #masterySortBtn = null;
  #listSlot = null;
  #quizPicker = null;
  #quizPickerTargetId = null;
  #quizRequest = 0;
  #catalogRows = new Map();
  #filterMenu;
  #activeMaterial;
  #activeLabel;
  #multiple;
  #quizChange;
  #quizAdd;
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
        const row = this.#catalogRows.get(getState().materials[0]?.id)?.row;
        const target = fresh || this.#catalogSection.hidden
          ? this.#heroSlot?.querySelector(".btn--primary")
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

    this.#headImportBtn = document.createElement("button");
    this.#headImportBtn.type = "button";
    this.#headImportBtn.className = "btn btn--secondary";
    this.#headImportBtn.append(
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

    this.#recentSortBtn = document.createElement("button");
    this.#recentSortBtn.type = "button";
    this.#recentSortBtn.className = "btn btn--link btn--xs btn--pill";
    this.#recentSortBtn.title = "按最近打开的顺序排列";
    this.#recentSortBtn.textContent = "最近学习优先";

    this.#catalogTip = element("span", "catalog-tip", "单击选择，双击打开");
    this.#catalogTip.id = "catalog-tip";

    const right = document.createElement("div");
    right.className = "catalog-toolbar__right";

    this.#searchInput = document.createElement("input");
    this.#searchInput.type = "search";
    this.#searchInput.className = "catalog-search";
    this.#searchInput.setAttribute("aria-keyshortcuts", "Control+F Meta+F");
    this.#searchInput.title = "查找资料（Ctrl+F / ⌘F）";
    this.#searchInput.dataset.role = "library-search";
    this.#searchInput.placeholder = "搜索书名或题库…";
    this.#searchInput.setAttribute("aria-label", "搜索书名或题库");

    this.#filterSelect = document.createElement("select");
    this.#filterSelect.className = "catalog-filter";
    this.#filterSelect.title = "全部答对且没有重答草稿时计为全部掌握";
    this.#filterSelect.setAttribute("aria-label", "筛选掌握进度");
    for (const opt of [
      { value: "all", label: "全部进度" },
      { value: "needs_practice", label: "仍需练习" },
      { value: "mastered", label: "全部掌握" },
    ]) {
      const o = document.createElement("option");
      o.value = opt.value;
      o.textContent = opt.label;
      this.#filterSelect.append(o);
    }

    const query = element(
      "span",
      "catalog-query",
      createIcon("search", { size: "xs", tone: "muted" }),
      this.#searchInput,
    );
    query.addEventListener("mousedown", (event) => {
      if (event.target !== this.#searchInput) {
        event.preventDefault();
        this.#searchInput.focus();
      }
    });
    right.append(query, this.#filterSelect);
    toolbar.append(catH2, this.#catalogCount, this.#recentSortBtn, this.#catalogTip, right);

    const gridHead = document.createElement("div");
    gridHead.className = "catalog-grid-head";

    this.#nameSortBtn = document.createElement("button");
    this.#nameSortBtn.type = "button";
    this.#nameSortBtn.className = "btn btn--link btn--xs catalog-sort-btn";

    this.#masterySortBtn = document.createElement("button");
    this.#masterySortBtn.type = "button";
    this.#masterySortBtn.className = "btn btn--link btn--xs catalog-sort-btn";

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

    const importBtn = document.createElement("button");
    importBtn.type = "button";
    importBtn.className = "btn btn--ink btn--lg btn--empty-import";
    importBtn.append(createIcon("plus", { size: "sm" }), "导入学习资料");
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
    const detail = element("div", "", getState().loadError || "本地资料库索引无法完成校验。");
    const banner = element("div", "startup-error__banner", createIcon("close"), detail);
    banner.setAttribute("role", "alert");
    const message = element("p", "", "已暂停自动保存，原有资料不会被空白记录覆盖。");
    const retry = button("btn btn--primary", "重新读取");
    retry.addEventListener("click", () => {
      if (getState().loadError) {
        retryPersist();
      } else {
        switchDemoPreview(getState().resumeDemo);
      }
    });
    const maintain = button("btn btn--secondary", "进入恢复维护");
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
      () => setLibraryControls({ librarySort: "recent", librarySortDir: -1 }),
      { signal },
    );

    this.#searchInput.addEventListener(
      "input",
      () => setLibraryControls({ libraryQuery: this.#searchInput.value }),
      { signal },
    );

    attachImeEnterGuard(
      this.#searchInput,
      (event) => {
        if (
          this.#activeMaterial &&
          !event.repeat &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.shiftKey
        ) {
          resumeMaterial(this.#activeMaterial.id);
        }
      },
      { signal },
    );
    this.#searchInput.addEventListener(
      "keydown",
      (event) => {
        if (!plainKey(event)) {
          return;
        }
        if (event.key === "Escape" && this.#searchInput.value) {
          event.preventDefault();
          setLibraryControls({ libraryQuery: "" });
        } else if (event.key === "ArrowDown" && this.#activeMaterial) {
          event.preventDefault();
          this.#catalogRows.get(this.#activeMaterial.id)?.row.focus();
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
    this.#quizRequest++;
    this.#quizPickerTargetId = null;
    this.#observer?.disconnect();
    this.#observer = null;
    this.#heroSlot?.remove();
    this.#filesSlot?.remove();
    this.#heroSlot = null;
    this.#filesSlot = null;
    this.#quizChange = null;
    this.#quizAdd = null;
    this.#remove = null;
    this.#activeMaterial = null;
  }

  #syncSelection(state) {
    const labels = materialLabels(state.materials);
    const filtered = filteredMaterials(state, labels);
    const material =
      filtered.find((m) => m.id === state.selectedMaterialId) ??
      filtered.find((m) => m === state.materials[0]) ??
      filtered[0];
    const multiple = state.materials.length > 1;
    const before = this.#activeMaterial;
    const label = labels.get(material?.id);
    this.#emptySlot.hidden = true;
    this.#catalogSection.hidden = !multiple;

    // 预览卡和配套文件随教材切换，搜索栏、筛选框和列表保留各自的焦点。
    if (before?.id !== material?.id) {
      this.#clearSelection();
    }
    if (
      this.#activeMaterial !== material ||
      this.#activeLabel !== label ||
      this.#multiple !== multiple
    ) {
      this.#activeMaterial = material;
      this.#activeLabel = label;
      this.#multiple = multiple;
      this.#quizRequest++;
      if (material) {
        if (!this.#heroSlot) {
          this.#heroSlot = element("section", "hero-card");
          this.#filesSlot = element("section", "files-section");
          this.#filesSlot.setAttribute("aria-labelledby", "files-section-title");
          this.#catalogSection.before(this.#heroSlot, this.#filesSlot);
        }
        const index = state.materials.indexOf(material);
        const sameBook = before?.id === material.id && before.sections === material.sections;
        this.#syncHeroCard(material, index, multiple, sameBook);
        this.#syncFilesSection(material);
        this.#observeHeroCard();
      } else {
        this.#compact = false;
      }
      this.#syncHeaderCompact(material);
    }
    if (multiple) {
      this.#syncCatalogSection(state, material, filtered, labels);
      if (!before && material && this.#searchInput === document.activeElement) {
        this.#searchInput.scrollIntoView({ block: "center" });
      }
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
    const title = element("strong", "quick-actions__title", this.#activeLabel);
    title.title = this.#activeLabel;
    const link = materialLink(material, "btn btn--primary btn--sm");
    link.textContent = "打开";
    const nodes = [title, link];
    const target = targetQuestion(material, getPracticeSummary(material));
    if (target) {
      const practice = materialLink(
        material,
        "btn btn--secondary btn--sm",
        "practice",
        target.number,
      );
      practice.textContent = "练习";
      nodes.push(practice);
    }
    const notes = materialLink(material, "btn btn--link btn--sm", "notes");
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
    const opener = this.#heroSlot?.querySelector(".btn--primary");
    const fallback = this.#catalogSection.hidden
      ? this.querySelector(".library-empty__actions button")
      : this.#searchInput;
    (opener ?? fallback)?.focus();
  }

  #chooseQuiz(material) {
    this.#quizPickerTargetId = material.id;
    this.#quizPicker.click();
  }

  #quizError(message) {
    const banner = this.#filesSlot.querySelector(".files-feedback");
    banner.hidden = !message;
    banner.querySelector(".files-feedback__text").textContent = message;
    for (const control of [this.#quizChange, this.#quizAdd]) {
      if (!control) {
        continue;
      }
      if (message) {
        control.setAttribute("aria-describedby", "library-quiz-error");
      } else {
        control.removeAttribute("aria-describedby");
      }
    }
  }

  #quizLoading(loading) {
    if (loading) {
      this.#quizChange.setAttribute("aria-disabled", "true");
    } else {
      this.#quizChange.removeAttribute("aria-disabled");
    }
    this.#remove.disabled = loading;
    if (this.#quizAdd) {
      this.#quizAdd.disabled = loading;
    }
    const label = loading ? "正在核对…" : this.#quizAdd ? "添加题库" : "更换题库";
    if (this.#quizChange.firstChild.textContent !== label) {
      this.#quizChange.firstChild.textContent = label;
    }
  }

  async #onQuizFile(signal) {
    const file = this.#quizPicker.files?.[0];
    this.#quizPicker.value = "";
    const material = this.#activeMaterial;
    const targetId = this.#quizPickerTargetId;
    this.#quizPickerTargetId = null;
    if (!file || !material || targetId !== material.id) {
      return;
    }
    const request = ++this.#quizRequest;
    const current = () =>
      !signal.aborted &&
      request === this.#quizRequest &&
      getMaterialById(targetId) === material &&
      !this.#root.hidden;
    this.#quizChange.focus({ preventScroll: true });
    this.#quizError("");
    this.#quizLoading(true);
    try {
      const rawQuizJson = await readQuizText(file);
      if (!current()) {
        return;
      }
      const { questions, error } = parseQuizJson(rawQuizJson, file.name);
      if (error) {
        this.#quizError(error);
        return;
      }
      const summary = getPracticeSummary(material);
      const apply = () => {
        if (!current()) {
          return;
        }
        const result = replaceQuiz(targetId, { quizFileName: file.name, rawQuizJson });
        if (result.error) {
          this.#quizError(result.error);
        }
        if (this.#activeMaterial?.id === targetId) {
          this.#quizChange.focus({ preventScroll: true });
        } else {
          this.#focusReading();
        }
      };
      if (!isSameQuiz(material, questions, file.name) && (summary.completed || summary.hasDraft)) {
        confirmQuizReplacement(material, file.name, summary, apply, this.#quizChange, questions);
      } else {
        apply();
      }
    } catch (error) {
      if (current()) {
        this.#quizError(error.message);
      }
    } finally {
      if (current()) {
        this.#quizLoading(false);
      }
    }
  }

  #syncHeroCard(material, index, multiple, sameBook) {
    const isMostRecent = index === 0;
    const summary = getPracticeSummary(material);
    const context = isMostRecent ? "最近学习" : "所选资料";
    const stats = createHeroStats(material, summary, multiple);
    const remove = createRemoveButton(material, summary, this.#activeLabel, () =>
      this.#focusReading(),
    );
    remove.className = "btn btn--link btn--sm hero-menu__item hero-menu__item--danger";
    this.#heroSlot.dataset.multiple = String(multiple);
    this.#heroSlot.setAttribute("aria-label", context);
    const parsed = parseBookTitle(this.#activeLabel);
    const eyebrowText = [context, parsed.duplicateTag, parsed.author].filter(Boolean).join(" · ");
    // 同一教材更换题库时，封面、阅读入口和文件选择器的触发按钮留在原位。
    if (sameBook) {
      const eyebrow = this.#heroSlot.querySelector(".hero-card__eyebrow");
      if (eyebrow.textContent !== eyebrowText) {
        eyebrow.textContent = eyebrowText;
      }
      const title = this.#heroSlot.querySelector(".hero-card__title");
      if (title.title !== this.#activeLabel) {
        title.textContent = parsed.title;
        title.title = this.#activeLabel;
      }
      this.#remove.replaceWith(remove);
      this.#remove = remove;
      this.#heroSlot.querySelector(".hero-card__stats").replaceWith(stats);
      this.#syncActions(
        this.#heroSlot.querySelector(".hero-card__actions"),
        material,
        summary,
        isMostRecent,
      );
      return;
    }
    const eyebrow = element("p", "hero-card__eyebrow", eyebrowText);
    this.#remove = remove;
    const replace = button("btn btn--link btn--sm hero-menu__item");
    replace.addEventListener("click", () => {
      menu.hidePopover();
      if (!replace.hasAttribute("aria-disabled")) {
        this.#chooseQuiz(material);
      }
    });
    this.#quizChange = replace;
    remove.addEventListener("click", () => menu.hidePopover(), { capture: true });
    const menu = element("div", "popover-panel hero-menu", replace, remove);
    menu.id = `hero-more-menu-${material.id}`;
    menu.popover = "auto";
    menu.setAttribute("role", "menu");
    const more = button("btn btn--tool btn--circle hero-card__more", createIcon("ellipsis"));
    more.setAttribute("aria-label", "更多操作");
    more.setAttribute("popovertarget", menu.id);
    more.setAttribute("aria-controls", menu.id);
    more.setAttribute("aria-expanded", "false");
    menu.addEventListener("beforetoggle", (event) => {
      more.setAttribute("aria-expanded", String(event.newState === "open"));
    });
    const top = element("div", "hero-card__top", eyebrow, more, menu);
    const h2 = element("h2", "t-hero hero-card__title", parsed.title);
    h2.title = this.#activeLabel;
    const body = element("div", "hero-card__body", h2, stats);
    const actions = this.#actions(material);
    this.#syncActions(actions, material, summary, isMostRecent);
    const commands = element("div", "hero-card__commands", actions);
    const cover = element("div", "hero-card__cover", createBookCover(material, index));
    this.#heroSlot.replaceChildren(top, body, commands, cover);
  }

  #actions(material) {
    const open = materialLink(material, "btn btn--primary");
    const notes = materialLink(material, "btn btn--link", "notes");
    notes.textContent = "查看笔记";
    const links = element("div", "hero-card__links", notes);
    return element("div", "hero-card__actions", open, links);
  }

  #syncActions(actions, material, summary, recent) {
    const open = actions.firstElementChild;
    const text = !recent ? "打开资料" : "继续阅读";
    if (open.textContent !== text) {
      open.textContent = text;
    }
    actions.querySelector(".btn--secondary")?.remove();
    const target = targetQuestion(material, summary);
    if (target) {
      const practice = materialLink(material, "btn btn--secondary", "practice", target.number);
      practice.textContent = target.label;
      open.after(practice);
    }
    const replace = this.#quizChange;
    replace.removeAttribute("aria-disabled");
    replace.removeAttribute("aria-describedby");
    replace.textContent = summary.total ? "更换题库" : "添加题库";
    if (summary.completed || summary.hasDraft) {
      replace.title = "更换题库前会请你确认是否清空作答、草稿和自评记录";
      replace.setAttribute("aria-description", replace.title);
      replace.append(createIcon("info", { size: "xs" }));
    } else {
      replace.removeAttribute("title");
      replace.removeAttribute("aria-description");
    }
  }

  #fileHeading() {
    const h2 = element("h2", "t-h2", "配套题库");
    h2.id = "files-section-title";
    const text = element("div", "files-feedback__text");
    const banner = element(
      "div",
      "files-feedback__banner",
      createIcon("close"),
      element("div", "", text),
    );
    banner.id = "library-quiz-error";
    banner.setAttribute("role", "alert");
    const close = button("btn btn--link btn--sm", "关闭");
    close.setAttribute("aria-label", "关闭题库错误提示");
    close.addEventListener("click", () => {
      this.#quizError("");
      this.#quizChange.focus();
    });
    const feedback = element("div", "files-feedback", banner, close);
    feedback.hidden = true;
    return element("div", "files-heading", h2, feedback);
  }

  #syncFilesSection(material) {
    const quiz = button("file-card");
    const total = material.questions.length;
    this.#quizAdd = total ? null : quiz;
    if (total) {
      const description = summarizeQuizTypes(material.questions);
      const tail = element("span", "file-card__tail", element("span", "", total, " 题"));
      quiz.append(
        createIcon("square-menu", { size: "xl" }),
        fileInfo(material.quizFileName, description),
        tail,
      );
      quiz.setAttribute("aria-haspopup", "dialog");
      quiz.addEventListener("click", () =>
        window.dispatchEvent(
          new CustomEvent("pl:open-quiz-preview", { detail: { material, trigger: quiz } }),
        ),
      );
    } else {
      quiz.append(
        createIcon("square-menu", { size: "xl", tone: "muted" }),
        fileInfo("添加配套题库", ""),
        createIcon("plus"),
      );
      quiz.addEventListener("click", () => this.#chooseQuiz(material));
    }
    this.#filesSlot.replaceChildren(
      this.#fileHeading(),
      element("div", "files-strip files-strip--single", quiz),
    );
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
    if (this.#searchInput.value !== state.libraryQuery) {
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
    const message = filter === "mastered" ? "还没有全部掌握的资料" : "没有仍需练习的资料";
    const emptyFilter = element(
      "div",
      "catalog-none",
      element("p", "", query ? "没有找到匹配的教材或题库" : message),
    );
    const clearBtn = button("btn btn--link", filter === "all" ? "清空搜索" : "清除筛选");
    clearBtn.addEventListener("click", () => {
      this.#searchInput.focus();
      setLibraryControls({ libraryFilter: "all", libraryQuery: "" });
    });
    emptyFilter.append(clearBtn);
    this.#listSlot.replaceChildren(emptyFilter);
  }

  #syncCatalogRows(filtered, activeMaterial, state, labels) {
    const focused = this.#listSlot.contains(document.activeElement);
    const currentId = focused ? document.activeElement.dataset.materialId : null;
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
    const tabId = filtered.some((m) => m.id === activeId) ? activeId : filtered[0].id;
    const indices = new Map(state.materials.map((m, index) => [m.id, index]));
    list.className = "catalog-list";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "学习资料列表");
    list.setAttribute("aria-describedby", "catalog-tip");
    for (const mat of filtered) {
      const entry = this.#catalogEntry(mat, indices.get(mat.id), labels.get(mat.id));
      entry.row.tabIndex = mat.id === tabId ? 0 : -1;
      entry.row.setAttribute("aria-selected", String(mat.id === activeId));
      next.set(mat.id, entry);
    }
    this.#reorderCatalog(list, next);
    if (focused) {
      const target =
        next.get(currentId)?.row || list.children[Math.min(Math.max(0, before), next.size - 1)];
      target.focus({ preventScroll: true });
    }
  }

  #catalogEntry(mat, origIndex, label) {
    const previous = this.#catalogRows.get(mat.id);
    const row = previous?.row || document.createElement("button");
    if (!previous) {
      row.dataset.materialId = mat.id;
      row.type = "button";
      row.className = "catalog-row";
      row.setAttribute("role", "option");
      bindCatalogRow(row);
    }
    if (previous?.mat !== mat || previous.origIndex !== origIndex || previous.label !== label) {
      renderCatalogRow(row, mat, origIndex, label);
    }
    return { row, mat, origIndex, label };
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
