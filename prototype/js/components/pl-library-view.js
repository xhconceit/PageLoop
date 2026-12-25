import { createIcon } from "../icons.js";
import { attachImeEnterGuard } from "../ime.js";
import { navigateTo } from "../router.js";
import {
  getFilteredMaterials,
  getMaterialById,
  getPracticeSummary,
  getState,
  loadSeedDemoData,
  removeMaterial,
  replaceQuiz,
  selectMaterial,
  setLibraryControls,
  setSimulatedError,
  subscribe,
  touchMaterial,
} from "../store.js";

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

function getCoverForMaterial(material, index) {
  const hash = material.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), index);
  return COVER_ASSETS[Math.abs(hash) % COVER_ASSETS.length];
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
    title.textContent = material.title;
    cover.append(title);
  }
  return cover;
}

function summarizeQuizTypes(questions) {
  const names = [...new Set(questions.map((q) => TYPE_SHORT_NAMES[q.type] || "练习"))];
  return names.join("、");
}

function readingPosText(material) {
  const unit = material.format === "PDF" ? "页" : "节";
  return `第 ${material.selectedSectionIndex + 1} / ${material.sections.length} ${unit}`;
}

function sortIconNode(active, dir) {
  const name = active ? (dir === 1 ? "arrow-up" : "arrow-down") : "arrow-up-down";
  return createIcon(name, { size: "xs" });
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
  #recentSortBtn = null;
  #searchInput = null;
  #filterSelect = null;
  #nameSortBtn = null;
  #masterySortBtn = null;
  #listSlot = null;
  #quizPicker = null;
  #quizPickerTargetId = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildShell();
      this.#initialized = true;
    }

    this.#bindEvents(signal);

    this.#unsubscribe = subscribe((_s, meta = {}) => {
      if (meta.reason === "note-draft" || meta.reason === "backup") {
        return;
      }
      if (!this.#root.hidden) {
        this.#sync();
      }
    });

    window.addEventListener(
      "keydown",
      (event) => {
        if (this.#root.hidden) {
          return;
        }
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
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
    if (visible) {
      this.#sync();
      if (shouldFocusHeading && this.#heading) {
        this.#heading.focus({ preventScroll: true });
      }
    }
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
    this.#headImportBtn.append(createIcon("plus", { size: "sm" }), "导入学习资料");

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

    // 持久主卡与配套文件槽位
    this.#heroSlot = document.createElement("section");
    this.#heroSlot.className = "hero-card";

    this.#filesSlot = document.createElement("section");
    this.#filesSlot.className = "files-section";
    this.#filesSlot.setAttribute("aria-labelledby", "files-section-title");

    // 持久隐藏题库文件选择器
    this.#quizPicker = document.createElement("input");
    this.#quizPicker.type = "file";
    this.#quizPicker.accept = ".json,application/json";
    this.#quizPicker.hidden = true;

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
    this.#catalogCount.className = "t-caption t-num";
    this.#catalogCount.setAttribute("role", "status");

    this.#recentSortBtn = document.createElement("button");
    this.#recentSortBtn.type = "button";
    this.#recentSortBtn.className = "btn btn--recent-sort btn--xs btn--pill";
    this.#recentSortBtn.textContent = "最近学习优先";

    const tip = document.createElement("span");
    tip.id = "catalog-tip";
    tip.className = "catalog-tip";
    tip.textContent = "单击选择，双击打开";

    const right = document.createElement("div");
    right.className = "catalog-toolbar__right";

    this.#searchInput = document.createElement("input");
    this.#searchInput.type = "search";
    this.#searchInput.className = "input catalog-search";
    this.#searchInput.dataset.role = "library-search";
    this.#searchInput.placeholder = "搜索书名或题库…";
    this.#searchInput.setAttribute("aria-label", "搜索书名或题库");

    this.#filterSelect = document.createElement("select");
    this.#filterSelect.className = "select catalog-filter";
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

    right.append(this.#searchInput, this.#filterSelect);
    toolbar.append(catH2, this.#catalogCount, this.#recentSortBtn, tip, right);

    const gridHead = document.createElement("div");
    gridHead.className = "catalog-grid-head";

    this.#nameSortBtn = document.createElement("button");
    this.#nameSortBtn.type = "button";
    this.#nameSortBtn.className = "catalog-sort-btn";

    this.#masterySortBtn = document.createElement("button");
    this.#masterySortBtn.type = "button";
    this.#masterySortBtn.className = "catalog-sort-btn";

    const posHead = document.createElement("span");
    posHead.textContent = "阅读位置";
    gridHead.append(this.#nameSortBtn, this.#masterySortBtn, posHead);

    this.#listSlot = document.createElement("div");
    this.#catalogSection.append(toolbar, gridHead, this.#listSlot);

    this.#container.append(
      this.#emptySlot,
      this.#heroSlot,
      this.#filesSlot,
      this.#catalogSection,
      this.#quizPicker,
    );

    this.#scroll.append(this.#headBar, this.#startupErrorSlot, this.#container);
    this.#root.append(this.#scroll);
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
    desc.textContent = "选择教材，可同时添加 JSON 题库。";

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
    const title = document.createElement("h2");
    title.className = "t-h3";
    title.textContent = "暂时无法打开本地资料库";

    const banner = document.createElement("div");
    banner.className = "banner banner--error";
    banner.setAttribute("role", "alert");
    banner.append(
      createIcon("x-circle", { size: "sm", tone: "error" }),
      "检测到演示故障状态，本地资料库索引无法完成校验。",
    );

    const p = document.createElement("p");
    p.className = "t-body";
    p.textContent = "已暂停自动保存，原有资料不会被空白记录覆盖。";

    const actions = document.createElement("div");
    actions.className = "startup-error__actions";

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn--primary";
    retryBtn.textContent = "重新读取";
    retryBtn.addEventListener("click", () => setSimulatedError(false));

    const maintBtn = document.createElement("button");
    maintBtn.type = "button";
    maintBtn.className = "btn btn--secondary";
    maintBtn.textContent = "进入恢复维护";
    maintBtn.addEventListener("click", () => {
      window.dispatchEvent(
        new CustomEvent("pl:open-confirm", {
          detail: {
            title: "重启并进入恢复维护？",
            message: "进入后可选择备份或保留的旧库。只有重新预检并确认后，才会切换整份资料库。",
            confirmLabel: "重启并进入维护",
            danger: false,
            trigger: maintBtn,
            onConfirm: () => navigateTo("/recovery"),
          },
        }),
      );
    });

    const seedBtn = document.createElement("button");
    seedBtn.type = "button";
    seedBtn.className = "btn btn--link";
    seedBtn.textContent = "载入示例数据";
    seedBtn.addEventListener("click", () => {
      loadSeedDemoData();
      window.dispatchEvent(
        new CustomEvent("pl:toast", { detail: { message: "已载入 3 份示例教材", tone: "success" } }),
      );
    });

    actions.append(retryBtn, maintBtn, seedBtn);
    this.#startupErrorSlot.replaceChildren(title, banner, p, actions);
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
      () => {
        const first = getFilteredMaterials()[0];
        if (first) {
          touchMaterial(first.id);
          navigateTo(`/reader/${first.id}/practice`);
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

    this.#quizPicker.addEventListener(
      "change",
      async () => {
        const file = this.#quizPicker.files?.[0];
        this.#quizPicker.value = "";
        const targetId = this.#quizPickerTargetId;
        this.#quizPickerTargetId = null;
        if (!file || !targetId) {
          return;
        }
        const material = getMaterialById(targetId);
        if (!material) {
          return;
        }
        const summary = getPracticeSummary(material);
        const rawQuizJson = await file.text();
        const applyReplacement = () => {
          const res = replaceQuiz(material.id, { quizFileName: file.name, rawQuizJson });
          if (res.error) {
            window.dispatchEvent(
              new CustomEvent("pl:toast", { detail: { message: res.error, tone: "error" } }),
            );
          } else {
            window.dispatchEvent(
              new CustomEvent("pl:toast", {
                detail: { message: `已更新题库（共 ${res.count} 题）`, tone: "success" },
              }),
            );
          }
        };
        if (summary.completed > 0 || summary.hasDraft) {
          const draftCount = Object.values(material.answers || {}).filter(
            (r) => r.retrying || (r.submitted === null && Boolean(r.draft)),
          ).length;
          const assessedCount = Object.values(material.answers || {}).filter(
            (r) => r.result === "correct" || r.result === "wrong",
          ).length;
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
          ddNew.textContent = file.name;
          rowNew.append(dtNew, ddNew);
          dl.append(rowOld, rowNew);
          const counts = document.createElement("p");
          counts.className = "dialog-danger-counts";
          counts.append(
            Object.assign(document.createElement("span"), { textContent: `已作答 ${summary.completed} 题` }),
            Object.assign(document.createElement("span"), { textContent: `草稿 ${draftCount} 题` }),
            Object.assign(document.createElement("span"), { textContent: `自评 ${assessedCount} 题` }),
          );
          content.append(lead, dl, counts);

          window.dispatchEvent(
            new CustomEvent("pl:open-confirm", {
              detail: {
                title: "确认更换题库？",
                contentNode: content,
                confirmLabel: "确认更换",
                danger: true,
                onConfirm: applyReplacement,
              },
            }),
          );
        } else {
          applyReplacement();
        }
      },
      { signal },
    );
  }

  #sync() {
    const state = getState();
    const isError = Boolean(state.simulatedError);
    const isEmpty = !isError && state.materials.length === 0;
    const hasData = !isError && state.materials.length > 0;

    this.#headBar.dataset.empty = String(isEmpty);
    this.#headImportBtn.hidden = !hasData;

    this.#startupErrorSlot.hidden = !isError;
    this.#container.hidden = isError;

    if (isError) {
      this.#heading.className = "t-display";
      this.#quickActionsSlot.hidden = true;
      this.#headBar.dataset.compact = "false";
      this.#buildStartupError();
      this.#observer?.disconnect();
      this.#observer = null;
      return;
    }

    if (isEmpty) {
      this.#heading.className = "t-display";
      this.#quickActionsSlot.hidden = true;
      this.#headBar.dataset.compact = "false";
      this.#emptySlot.hidden = false;
      this.#heroSlot.hidden = true;
      this.#filesSlot.hidden = true;
      this.#catalogSection.hidden = true;
      this.#observer?.disconnect();
      this.#observer = null;
      return;
    }

    const activeMaterial = getMaterialById(state.selectedMaterialId) || state.materials[0];
    const activeIdx = state.materials.findIndex((m) => m.id === activeMaterial.id);
    const isMostRecent = activeIdx === 0;
    const multiple = state.materials.length > 1;

    this.#emptySlot.hidden = true;
    this.#heroSlot.hidden = false;
    this.#filesSlot.hidden = false;
    this.#catalogSection.hidden = !multiple;

    this.#syncHeaderCompact(activeMaterial);
    this.#syncHeroCard(activeMaterial, activeIdx, isMostRecent, multiple);
    this.#syncFilesSection(activeMaterial);
    if (multiple) {
      this.#syncCatalogSection(state, activeMaterial);
    }
    this.#observeHeroCard();
  }

  #syncHeaderCompact(material) {
    const isCompact = Boolean(material && this.#compact);
    this.#headBar.dataset.compact = String(isCompact);
    if (!isCompact) {
      this.#heading.className = "t-display";
      this.#quickActionsSlot.hidden = true;
      return;
    }
    this.#heading.className = "sr-only";
    this.#quickActionsSlot.hidden = false;

    const summary = getPracticeSummary(material);
    const title = document.createElement("strong");
    title.className = "quick-actions__title";
    title.textContent = material.title;
    title.title = material.title;

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "btn btn--primary btn--sm";
    openBtn.textContent = "打开";
    openBtn.addEventListener("click", () => {
      touchMaterial(material.id);
      navigateTo(`/reader/${material.id}/practice`);
    });

    const nodes = [title, openBtn];
    if (summary.total > 0) {
      const practiceBtn = document.createElement("button");
      practiceBtn.type = "button";
      practiceBtn.className = "btn btn--secondary btn--sm";
      practiceBtn.textContent = "练习";
      practiceBtn.addEventListener("click", () => {
        touchMaterial(material.id);
        navigateTo(`/reader/${material.id}/practice`);
      });
      nodes.push(practiceBtn);
    }
    const notesBtn = document.createElement("button");
    notesBtn.type = "button";
    notesBtn.className = "btn btn--link btn--sm";
    notesBtn.textContent = "笔记";
    notesBtn.addEventListener("click", () => {
      touchMaterial(material.id);
      navigateTo(`/reader/${material.id}/notes`);
    });
    nodes.push(notesBtn);
    this.#quickActionsSlot.replaceChildren(...nodes);
  }

  #observeHeroCard() {
    if (this.#observer || typeof IntersectionObserver === "undefined") {
      return;
    }
    this.#observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry || this.#heroSlot.hidden) {
          return;
        }
        const nextCompact = !entry.isIntersecting;
        if (nextCompact !== this.#compact) {
          this.#compact = nextCompact;
          const activeMaterial =
            getMaterialById(getState().selectedMaterialId) || getState().materials[0];
          if (activeMaterial) {
            this.#syncHeaderCompact(activeMaterial);
          }
        }
      },
      { root: this.#scroll, threshold: 0 },
    );
    this.#observer.observe(this.#heroSlot);
  }

  #syncHeroCard(material, index, isMostRecent, multiple) {
    const summary = getPracticeSummary(material);
    const currentSection = material.sections[material.selectedSectionIndex] || material.sections[0];

    this.#heroSlot.dataset.multiple = String(multiple);
    this.#heroSlot.setAttribute("aria-label", isMostRecent ? "最近学习" : "所选资料");

    const top = document.createElement("div");
    top.className = "hero-card__top";

    const eyebrow = document.createElement("p");
    eyebrow.className = "hero-card__eyebrow";
    eyebrow.append(
      Object.assign(document.createElement("span"), { textContent: isMostRecent ? "最近学习" : "所选资料" }),
      Object.assign(document.createElement("span"), { textContent: "·" }),
      Object.assign(document.createElement("span"), { textContent: material.title }),
    );
    eyebrow.children[1].setAttribute("aria-hidden", "true");

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn--link-muted btn--link-danger-hover btn--xs";
    removeBtn.append(createIcon("trash", { size: "xs" }), "移除教材");
    removeBtn.addEventListener("click", () => {
      const content = document.createDocumentFragment();
      const lead = document.createElement("p");
      lead.textContent = `将清除这本教材的阅读进度、标注和笔记${summary.total > 0 ? "，以及配套题库、作答记录和草稿" : ""}。此操作无法撤销，原始文件会保留。`;
      const box = document.createElement("div");
      box.className = "dialog-summary-box";
      const boxTitle = document.createElement("strong");
      boxTitle.textContent = material.title;
      box.append(boxTitle);
      if (summary.total > 0) {
        const boxQuiz = document.createElement("span");
        boxQuiz.textContent = `配套题库 · ${material.quizFileName || "配套题库.json"}`;
        box.append(boxQuiz);
      }
      content.append(lead, box);
      window.dispatchEvent(
        new CustomEvent("pl:open-confirm", {
          detail: {
            title: "确认移除教材？",
            contentNode: content,
            confirmLabel: "确认移除",
            danger: true,
            trigger: removeBtn,
            onConfirm: () => {
              removeMaterial(material.id);
              window.dispatchEvent(
                new CustomEvent("pl:toast", {
                  detail: { message: `已移除《${material.title}》`, tone: "neutral" },
                }),
              );
            },
          },
        }),
      );
    });
    top.append(eyebrow, removeBtn);

    const body = document.createElement("div");
    body.className = "hero-card__body";

    const h2 = document.createElement("h2");
    h2.className = "t-hero hero-card__title";
    h2.textContent = currentSection.title;

    const stats = document.createElement("div");
    stats.className = "hero-card__stats";
    stats.append(Object.assign(document.createElement("span"), { textContent: readingPosText(material) }));

    if (summary.total > 0) {
      stats.append(
        Object.assign(document.createElement("span"), {
          textContent: multiple
            ? `· 已作答 ${summary.completed} / ${summary.total} 题`
            : `· 已作答 ${summary.completed} / ${summary.total} 题 · 已掌握 ${summary.mastered} / ${summary.total} 题`,
        }),
      );
    }
    stats.append(
      Object.assign(document.createElement("span"), { textContent: `· 笔记 ${material.notes.length} 条` }),
    );

    if (summary.mistakes > 0) {
      const mistakeBtn = document.createElement("button");
      mistakeBtn.type = "button";
      mistakeBtn.className = "btn btn--mistake-pill btn--xs btn--pill";
      mistakeBtn.textContent = `待订正 ${summary.mistakes} 题`;
      mistakeBtn.addEventListener("click", () => {
        touchMaterial(material.id);
        navigateTo(`/reader/${material.id}/mistakes`);
      });
      stats.append(mistakeBtn);
    }

    if (summary.hasDraft) {
      const draftBadge = document.createElement("span");
      draftBadge.className = "badge badge--neutral";
      draftBadge.textContent = "有作答草稿";
      stats.append(draftBadge);
    }

    const actions = document.createElement("div");
    actions.className = "hero-card__actions";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "btn btn--primary";
    openBtn.textContent = !isMostRecent
      ? "打开学习资料"
      : summary.total > 0
        ? "继续阅读与做题"
        : "继续阅读";
    openBtn.addEventListener("click", () => {
      touchMaterial(material.id);
      navigateTo(`/reader/${material.id}/practice`);
    });
    actions.append(openBtn);

    if (summary.mistakes > 0) {
      const reviewBtn = document.createElement("button");
      reviewBtn.type = "button";
      reviewBtn.className = "btn btn--secondary";
      reviewBtn.textContent = "订正错题";
      reviewBtn.addEventListener("click", () => {
        touchMaterial(material.id);
        navigateTo(`/reader/${material.id}/mistakes`);
      });
      actions.append(reviewBtn);
    } else if (summary.finished) {
      const reviewDoneBtn = document.createElement("button");
      reviewDoneBtn.type = "button";
      reviewDoneBtn.className = "btn btn--secondary";
      reviewDoneBtn.textContent = "回顾练习";
      reviewDoneBtn.addEventListener("click", () => {
        touchMaterial(material.id);
        navigateTo(`/reader/${material.id}/practice`);
      });
      actions.append(reviewDoneBtn);
    }

    const notesBtn = document.createElement("button");
    notesBtn.type = "button";
    notesBtn.className = "btn btn--link-muted btn--sm";
    notesBtn.textContent = "查看笔记";
    notesBtn.addEventListener("click", () => {
      touchMaterial(material.id);
      navigateTo(`/reader/${material.id}/notes`);
    });
    actions.append(notesBtn);

    const hasQuizRecords = summary.completed > 0 || summary.hasDraft;
    const replaceQuizBtn = document.createElement("button");
    replaceQuizBtn.type = "button";
    replaceQuizBtn.className = "btn btn--link-muted btn--sm";
    replaceQuizBtn.textContent = summary.total > 0 ? "更换题库" : "添加题库";
    if (hasQuizRecords) {
      replaceQuizBtn.title = "更换题库前会请你确认是否清空作答、草稿和自评记录";
      replaceQuizBtn.append(createIcon("info", { size: "xs" }));
    }
    replaceQuizBtn.addEventListener("click", () => {
      this.#quizPickerTargetId = material.id;
      this.#quizPicker.click();
    });
    actions.append(replaceQuizBtn);

    body.append(h2, stats, actions);

    const coverWrap = document.createElement("div");
    coverWrap.className = "hero-card__cover";
    coverWrap.append(createBookCover(material, index, false));

    this.#heroSlot.replaceChildren(top, body, coverWrap);
  }

  #syncFilesSection(material) {
    const h2 = document.createElement("h2");
    h2.id = "files-section-title";
    h2.className = "t-h2";
    h2.textContent = "当前教材配套文件";

    const strip = document.createElement("div");
    strip.className = "files-strip";

    const bookBtn = document.createElement("button");
    bookBtn.type = "button";
    bookBtn.className = "file-card";
    const bookInfo = document.createElement("span");
    bookInfo.className = "file-card__info";
    bookInfo.append(
      Object.assign(document.createElement("span"), { className: "file-card__name", textContent: material.fileName }),
      Object.assign(document.createElement("span"), {
        className: "file-card__desc",
        textContent: `${material.format} 教材 · 共 ${material.sections.length} 个小节`,
      }),
    );
    const bookTail = document.createElement("span");
    bookTail.className = "file-card__tail";
    bookTail.textContent = readingPosText(material);
    bookBtn.append(createIcon("file-text", { size: "lg", tone: "accent" }), bookInfo, bookTail);
    bookBtn.addEventListener("click", () => {
      touchMaterial(material.id);
      navigateTo(`/reader/${material.id}/practice`);
    });

    const quizBtn = document.createElement("button");
    quizBtn.type = "button";
    quizBtn.className = "file-card";
    const quizInfo = document.createElement("span");
    quizInfo.className = "file-card__info";
    const quizName = document.createElement("span");
    quizName.className = "file-card__name";
    const quizDesc = document.createElement("span");
    quizDesc.className = "file-card__desc";

    if (material.questions.length > 0) {
      quizName.textContent = material.quizFileName || "配套题库.json";
      quizDesc.textContent = `JSON 题库 · ${summarizeQuizTypes(material.questions)}`;
      const quizTail = document.createElement("span");
      quizTail.className = "file-card__tail";
      quizTail.textContent = `${material.questions.length} 题`;
      quizInfo.append(quizName, quizDesc);
      quizBtn.append(createIcon("square-menu", { size: "lg" }), quizInfo, quizTail);
      quizBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-quiz-preview", {
            detail: { material, trigger: quizBtn },
          }),
        );
      });
    } else {
      quizName.textContent = "添加配套题库";
      quizDesc.textContent = "选择 JSON 文件，章节不同也可练习";
      quizInfo.append(quizName, quizDesc);
      quizBtn.append(
        createIcon("square-menu", { size: "lg", tone: "muted" }),
        quizInfo,
        createIcon("plus", { size: "sm" }),
      );
      quizBtn.addEventListener("click", () => {
        this.#quizPickerTargetId = material.id;
        this.#quizPicker.click();
      });
    }

    strip.append(bookBtn, quizBtn);
    this.#filesSlot.replaceChildren(h2, strip);
  }

  #syncCatalogSection(state, activeMaterial) {
    const filtered = getFilteredMaterials();
    const total = state.materials.length;

    this.#catalogCount.textContent =
      filtered.length === total ? `${total} 本教材` : `${filtered.length} / ${total} 本教材`;

    this.#recentSortBtn.setAttribute("aria-pressed", String(state.librarySort === "recent"));

    if (this.#searchInput.value !== state.libraryQuery) {
      this.#searchInput.value = state.libraryQuery;
    }
    if (this.#filterSelect.value !== state.libraryFilter) {
      this.#filterSelect.value = state.libraryFilter;
    }

    const nameActive = state.librarySort === "name";
    this.#nameSortBtn.setAttribute("aria-pressed", String(nameActive));
    this.#nameSortBtn.setAttribute(
      "aria-label",
      `资料名称排序${nameActive ? (state.librarySortDir === 1 ? "，当前升序" : "，当前降序") : ""}`,
    );
    this.#nameSortBtn.replaceChildren(
      "资料名称",
      sortIconNode(nameActive, nameActive ? state.librarySortDir : 1),
    );

    const masteryActive = state.librarySort === "mastery";
    this.#masterySortBtn.setAttribute("aria-pressed", String(masteryActive));
    this.#masterySortBtn.setAttribute(
      "aria-label",
      `掌握进度排序${masteryActive ? (state.librarySortDir === 1 ? "，当前升序" : "，当前降序") : ""}`,
    );
    this.#masterySortBtn.replaceChildren(
      "掌握进度",
      sortIconNode(masteryActive, masteryActive ? state.librarySortDir : -1),
    );

    if (filtered.length === 0) {
      const emptyFilter = document.createElement("div");
      emptyFilter.className = "state-box";
      const p = document.createElement("p");
      p.textContent = state.libraryQuery.trim()
        ? `没有找到匹配「${state.libraryQuery.trim()}」的教材或题库`
        : "没有符合当前筛选条件的资料";
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "btn btn--link btn--sm";
      clearBtn.textContent = "清除筛选";
      clearBtn.addEventListener("click", () => {
        setLibraryControls({ libraryFilter: "all", libraryQuery: "" });
        this.#searchInput.focus();
      });
      emptyFilter.append(p, clearBtn);
      this.#listSlot.replaceChildren(emptyFilter);
      return;
    }

    const list = document.createElement("div");
    list.className = "catalog-list";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "学习资料列表");
    list.setAttribute("aria-describedby", "catalog-tip");

    for (const mat of filtered) {
      const summary = getPracticeSummary(mat);
      const origIndex = state.materials.findIndex((m) => m.id === mat.id);
      const isSelected = mat.id === activeMaterial.id;

      const row = document.createElement("button");
      row.type = "button";
      row.className = "catalog-row";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(isSelected));

      const bookCol = document.createElement("span");
      bookCol.className = "catalog-row__book";
      const meta = document.createElement("span");
      meta.className = "catalog-row__meta";
      const titleEl = document.createElement("strong");
      titleEl.className = "catalog-row__title";
      titleEl.textContent = mat.title;
      const descEl = document.createElement("span");
      descEl.className = "catalog-row__desc";
      descEl.textContent =
        summary.total > 0
          ? `${mat.format} + ${summary.total} 题配套题库`
          : `${mat.format} 教材 · 共 ${mat.sections.length} 个小节`;
      meta.append(titleEl, descEl);
      bookCol.append(createBookCover(mat, origIndex, true), meta);

      const masteryCol = document.createElement("span");
      masteryCol.className = "catalog-row__mastery";
      if (summary.total > 0) {
        masteryCol.append(
          Object.assign(document.createElement("span"), {
            textContent: `已掌握 ${summary.mastered} / ${summary.total} 题`,
          }),
          Object.assign(document.createElement("span"), {
            textContent: `已作答 ${summary.completed} 题`,
          }),
        );
      } else {
        masteryCol.textContent = "未添加";
      }

      const posCol = document.createElement("span");
      posCol.className = "catalog-row__position";
      const posRatio = Math.round(
        ((mat.selectedSectionIndex + 1) / Math.max(1, mat.sections.length)) * 100,
      );
      const miniProgress = document.createElement("span");
      miniProgress.className = "progress catalog-row__mini-progress";
      miniProgress.setAttribute("role", "progressbar");
      miniProgress.setAttribute("aria-label", `${mat.title}阅读位置`);
      miniProgress.setAttribute("aria-valuenow", String(posRatio));
      miniProgress.setAttribute("aria-valuemin", "0");
      miniProgress.setAttribute("aria-valuemax", "100");
      miniProgress.style.setProperty("--_ratio", `${posRatio}%`);
      const track = document.createElement("span");
      track.className = "progress__track";
      const fill = document.createElement("span");
      fill.className = "progress__fill";
      track.append(fill);
      miniProgress.append(track);

      posCol.append(miniProgress, Object.assign(document.createElement("span"), { textContent: readingPosText(mat) }));
      row.append(bookCol, masteryCol, posCol);

      row.addEventListener("click", () => selectMaterial(mat.id));
      row.addEventListener("dblclick", () => {
        touchMaterial(mat.id);
        navigateTo(`/reader/${mat.id}/practice`);
      });
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          touchMaterial(mat.id);
          navigateTo(`/reader/${mat.id}/practice`);
          return;
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          const rows = [...list.querySelectorAll(".catalog-row")];
          const curIdx = rows.indexOf(row);
          const nextIdx =
            event.key === "ArrowDown"
              ? Math.min(rows.length - 1, curIdx + 1)
              : Math.max(0, curIdx - 1);
          const targetMat = filtered[nextIdx];
          if (targetMat && nextIdx !== curIdx) {
            event.preventDefault();
            selectMaterial(targetMat.id);
            window.requestAnimationFrame(() => {
              const nextRows = this.#listSlot.querySelectorAll(".catalog-row");
              nextRows[nextIdx]?.focus({ preventScroll: true });
            });
          }
        }
      });

      list.append(row);
    }

    this.#listSlot.replaceChildren(list);
  }
}

export function registerLibraryView() {
  if (!customElements.get("pl-library-view")) {
    customElements.define("pl-library-view", PlLibraryView);
  }
}
