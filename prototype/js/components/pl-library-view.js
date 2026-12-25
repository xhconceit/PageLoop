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
  retryPersist,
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
  const hash = material.id
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), index);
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

class PlLibraryView extends HTMLElement {
  #initialized = false;
  #abort = null;
  #unsubscribe = null;
  #root = null;
  #headBar = null;
  #headBarInner = null;
  #scroll = null;
  #container = null;
  #heading = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#root = document.createElement("div");
      this.#root.className = "view-library";

      this.#scroll = document.createElement("div");
      this.#scroll.className = "library-scroll";

      this.#headBar = document.createElement("div");
      this.#headBar.className = "library-head-bar";
      this.#headBarInner = document.createElement("div");
      this.#headBarInner.className = "library-head-bar__inner";
      this.#headBar.append(this.#headBarInner);

      this.#container = document.createElement("div");
      this.#container.className = "library-container";
      this.#scroll.append(this.#headBar, this.#container);

      this.#root.append(this.#scroll);
      this.replaceChildren(this.#root);
      this.#initialized = true;
    }

    this.#unsubscribe = subscribe(() => {
      if (!this.#root.hidden) {
        this.#render();
      }
    });

    window.addEventListener(
      "keydown",
      (event) => {
        if (this.#root.hidden) {
          return;
        }
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
          const search = this.#root.querySelector('[data-role="library-search"]');
          if (search instanceof HTMLInputElement) {
            event.preventDefault();
            search.focus();
            search.select();
          }
        }
      },
      { signal },
    );

    this.#render();
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
    this.#unsubscribe?.();
    this.#unsubscribe = null;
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
      this.#render();
      if (shouldFocusHeading && this.#heading) {
        this.#heading.focus({ preventScroll: true });
      }
    }
  }

  #render() {
    const activeEl = document.activeElement;
    const wasSearchFocused =
      activeEl instanceof HTMLInputElement && activeEl.dataset.role === "library-search";
    const selectionStart = wasSearchFocused ? activeEl.selectionStart : null;
    const selectionEnd = wasSearchFocused ? activeEl.selectionEnd : null;

    const state = getState();

    // 资料库固定页头（1:1 还原 material-catalog.tsx：左「资料库」，右「+ 导入学习资料」次级按钮）
    const h1 = document.createElement("h1");
    h1.className = "t-display";
    h1.tabIndex = -1;
    h1.textContent = "资料库";
    this.#heading = h1;

    const isEmpty = state.materials.length === 0 && !state.simulatedError;
    this.#headBar.dataset.empty = String(isEmpty);
    const headNodes = [h1];
    if (state.materials.length > 0 && !state.simulatedError) {
      const importBtn = document.createElement("button");
      importBtn.type = "button";
      importBtn.className = "btn btn--secondary";
      importBtn.append(createIcon("plus", { size: "sm" }), "导入学习资料");
      importBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-import", { detail: { trigger: importBtn } }),
        );
      });
      headNodes.push(importBtn);
    }
    this.#headBarInner.replaceChildren(...headNodes);

    const frag = document.createDocumentFragment();

    if (state.storageError) {
      const alertBanner = document.createElement("div");
      alertBanner.className = "banner banner--error";
      alertBanner.setAttribute("role", "alert");
      const msg = document.createElement("span");
      msg.textContent = state.storageError;
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn--secondary btn--xs";
      retryBtn.textContent = "重试保存";
      retryBtn.addEventListener("click", () => {
        if (retryPersist()) {
          window.dispatchEvent(
            new CustomEvent("pl:toast", { detail: { message: "学习记录已重新保存", tone: "success" } }),
          );
        }
      });
      alertBanner.append(createIcon("alert-circle", { size: "sm", tone: "error" }), msg, retryBtn);
      frag.append(alertBanner);
    }

    if (state.simulatedError) {
      frag.append(this.#buildErrorState());
      this.#container.replaceChildren(frag);
      return;
    }

    if (state.materials.length === 0) {
      frag.append(this.#buildEmptyLibrary());
      this.#container.replaceChildren(frag);
      return;
    }

    const activeMaterial =
      getMaterialById(state.selectedMaterialId) || state.materials[0];
    const activeIdx = state.materials.findIndex((m) => m.id === activeMaterial.id);
    const isMostRecent = activeIdx === 0;
    const multiple = state.materials.length > 1;

    frag.append(this.#buildHeroCard(activeMaterial, activeIdx, isMostRecent, multiple));
    frag.append(this.#buildFilesSection(activeMaterial));
    if (multiple) {
      frag.append(this.#buildCatalogSection(state, activeMaterial));
    }

    this.#container.replaceChildren(frag);
    if (wasSearchFocused) {
      const nextSearch = this.#container.querySelector('[data-role="library-search"]');
      if (nextSearch instanceof HTMLInputElement) {
        nextSearch.focus({ preventScroll: true });
        if (selectionStart !== null && selectionEnd !== null) {
          nextSearch.setSelectionRange(selectionStart, selectionEnd);
        }
      }
    }
  }

  #buildErrorState() {
    const box = document.createElement("section");
    box.className = "state-box";
    box.setAttribute("role", "alert");

    const title = document.createElement("h2");
    title.className = "t-h2";
    title.textContent = "资料库暂时无法读取";

    const desc = document.createElement("p");
    desc.className = "t-body";
    desc.textContent = "检测到演示异常状态。你可以重试恢复当前学习会话，或重置为内置演示数据。";

    const actions = document.createElement("div");
    actions.className = "state-box__actions";

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn--primary";
    retryBtn.textContent = "重试页面";
    retryBtn.addEventListener("click", () => setSimulatedError(false));

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "btn btn--secondary";
    resetBtn.textContent = "载入示例数据";
    resetBtn.addEventListener("click", () => {
      loadSeedDemoData();
      window.dispatchEvent(
        new CustomEvent("pl:toast", { detail: { message: "已载入 3 份示例教材", tone: "success" } }),
      );
    });

    actions.append(retryBtn, resetBtn);
    box.append(createIcon("alert-circle", { size: "xl", tone: "error" }), title, desc, actions);
    return box;
  }

  #buildEmptyLibrary() {
    const section = document.createElement("section");
    section.className = "library-empty";
    section.setAttribute("aria-labelledby", "library-empty-title");

    const art = document.createElement("img");
    art.className = "library-empty__art";
    art.src = "./assets/media/open-book.svg";
    art.alt = "";
    art.draggable = false;

    const copy = document.createElement("div");
    copy.className = "library-empty__copy";

    const title = document.createElement("h2");
    title.id = "library-empty-title";
    title.className = "t-display";
    title.textContent = "从一本教材开始";

    const desc = document.createElement("p");
    desc.className = "t-body";
    desc.textContent = "选择教材，可同时添加 JSON 题库。";

    const actions = document.createElement("div");
    actions.className = "library-empty__actions";

    const importBtn = document.createElement("button");
    importBtn.type = "button";
    importBtn.className = "btn btn--ink btn--lg";
    importBtn.append(createIcon("plus", { size: "sm" }), "导入学习资料");
    importBtn.addEventListener("click", () => {
      window.dispatchEvent(
        new CustomEvent("pl:open-import", { detail: { trigger: importBtn } }),
      );
    });
    actions.append(importBtn);

    const hint = document.createElement("p");
    hint.className = "t-caption";
    hint.textContent = "教材支持 PDF（含扫描版）、DOCX、EPUB 和 TXT";

    copy.append(title, desc, actions, hint);
    section.append(art, copy);
    return section;
  }

  #buildHeroCard(material, index, isMostRecent, multiple) {
    const summary = getPracticeSummary(material);
    const currentSection = material.sections[material.selectedSectionIndex] || material.sections[0];

    const section = document.createElement("section");
    section.className = "hero-card";
    section.setAttribute("aria-label", isMostRecent ? "最近学习" : "所选资料");

    const top = document.createElement("div");
    top.className = "hero-card__top";

    const eyebrow = document.createElement("p");
    eyebrow.className = "hero-card__eyebrow";
    const ctxSpan = document.createElement("span");
    ctxSpan.textContent = isMostRecent ? "最近学习" : "所选资料";
    const dot = document.createElement("span");
    dot.setAttribute("aria-hidden", "true");
    dot.textContent = "·";
    const bookSpan = document.createElement("span");
    bookSpan.textContent = material.title;
    eyebrow.append(ctxSpan, dot, bookSpan);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn--tool btn--xs";
    removeBtn.append(createIcon("trash", { size: "xs" }), "移除教材");
    removeBtn.addEventListener("click", () => {
      window.dispatchEvent(
        new CustomEvent("pl:open-confirm", {
          detail: {
            title: "移除这份教材？",
            message: `将移除《${material.title}》及其配套题库、作答记录、标注与笔记，此操作无法撤销。`,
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
    h2.className = "t-hero";
    h2.textContent = currentSection.title;

    const stats = document.createElement("div");
    stats.className = "hero-card__stats";

    const posText = document.createElement("span");
    posText.textContent = readingPosText(material);
    stats.append(posText);

    if (summary.total > 0) {
      const answered = document.createElement("span");
      answered.textContent = multiple
        ? `· 已作答 ${summary.completed} / ${summary.total} 题`
        : `· 已作答 ${summary.completed} / ${summary.total} 题 · 已掌握 ${summary.mastered} / ${summary.total} 题`;
      stats.append(answered);
    }

    const noteCount = document.createElement("span");
    noteCount.textContent = `· 笔记 ${material.notes.length} 条`;
    stats.append(noteCount);

    if (summary.mistakes > 0) {
      const mistakeBtn = document.createElement("button");
      mistakeBtn.type = "button";
      mistakeBtn.className = "btn btn--link btn--xs btn--pill";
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
    notesBtn.className = "btn btn--link";
    notesBtn.textContent = "查看笔记";
    notesBtn.addEventListener("click", () => {
      touchMaterial(material.id);
      navigateTo(`/reader/${material.id}/notes`);
    });
    actions.append(notesBtn);

    // 1:1 还原 current-material.tsx「更换题库 / 添加题库」入口
    const quizPicker = document.createElement("input");
    quizPicker.type = "file";
    quizPicker.accept = ".json,application/json";
    quizPicker.hidden = true;
    quizPicker.addEventListener("change", async () => {
      const file = quizPicker.files?.[0];
      quizPicker.value = "";
      if (!file) {
        return;
      }
      const rawQuizJson = await file.text();
      const hasRecords = summary.completed > 0 || summary.hasDraft;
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
      if (hasRecords) {
        window.dispatchEvent(
          new CustomEvent("pl:open-confirm", {
            detail: {
              title: "更换配套题库？",
              message: `确认使用「${file.name}」替换当前题库？这会清空《${material.title}》已有的作答、草稿和自评记录，阅读进度与读书笔记会保留。`,
              confirmLabel: "确认更换",
              danger: true,
              trigger: replaceQuizBtn,
              onConfirm: applyReplacement,
            },
          }),
        );
      } else {
        applyReplacement();
      }
    });

    const replaceQuizBtn = document.createElement("button");
    replaceQuizBtn.type = "button";
    replaceQuizBtn.className = "btn btn--link";
    replaceQuizBtn.textContent = summary.total > 0 ? "更换题库" : "添加题库";
    replaceQuizBtn.addEventListener("click", () => quizPicker.click());
    actions.append(quizPicker, replaceQuizBtn);

    body.append(h2, stats, actions);

    const coverWrap = document.createElement("div");
    coverWrap.className = "hero-card__cover";
    coverWrap.append(createBookCover(material, index, false));

    section.append(top, body, coverWrap);
    return section;
  }

  #buildFilesSection(material) {
    const section = document.createElement("section");
    section.className = "files-section";
    section.setAttribute("aria-labelledby", "files-section-title");

    const h2 = document.createElement("h2");
    h2.id = "files-section-title";
    h2.className = "t-h2";
    h2.textContent = "当前教材配套文件";

    const strip = document.createElement("div");
    strip.className = "files-strip";

    // 教材文件卡（点击直达阅读）
    const bookBtn = document.createElement("button");
    bookBtn.type = "button";
    bookBtn.className = "file-card";
    const bookInfo = document.createElement("span");
    bookInfo.className = "file-card__info";
    const bookName = document.createElement("span");
    bookName.className = "file-card__name";
    bookName.textContent = material.fileName;
    const bookDesc = document.createElement("span");
    bookDesc.className = "file-card__desc";
    bookDesc.textContent = `${material.format} 教材 · 共 ${material.sections.length} 个小节`;
    bookInfo.append(bookName, bookDesc);
    const bookTail = document.createElement("span");
    bookTail.className = "file-card__tail";
    bookTail.textContent = readingPosText(material);
    bookBtn.append(createIcon("file-text", { size: "lg", tone: "accent" }), bookInfo, bookTail);
    bookBtn.addEventListener("click", () => {
      touchMaterial(material.id);
      navigateTo(`/reader/${material.id}/practice`);
    });

    // 题库文件卡（点击打开「题目与教材小节」预览弹窗）
    const quizBtn = document.createElement("button");
    quizBtn.type = "button";
    quizBtn.className = "file-card";
    const quizInfo = document.createElement("span");
    quizInfo.className = "file-card__info";
    const quizName = document.createElement("span");
    quizName.className = "file-card__name";
    const quizDesc = document.createElement("span");
    quizDesc.className = "file-card__desc";
    const quizTail = document.createElement("span");
    quizTail.className = "file-card__tail";

    if (material.questions.length > 0) {
      quizName.textContent = material.quizFileName || "配套题库.json";
      quizDesc.textContent = `JSON 题库 · ${summarizeQuizTypes(material.questions)}`;
      quizTail.textContent = `${material.questions.length} 题`;
      quizInfo.append(quizName, quizDesc);
      quizBtn.append(createIcon("square-check", { size: "lg" }), quizInfo, quizTail);
      quizBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-quiz-preview", {
            detail: { material, trigger: quizBtn },
          }),
        );
      });
    } else {
      quizName.textContent = "尚未添加配套题库";
      quizDesc.textContent = "点击导入带题库的教材资料";
      quizInfo.append(quizName, quizDesc);
      quizBtn.append(
        createIcon("square-check", { size: "lg", tone: "muted" }),
        quizInfo,
        createIcon("plus", { size: "sm" }),
      );
      quizBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-import", { detail: { trigger: quizBtn } }),
        );
      });
    }

    strip.append(bookBtn, quizBtn);
    section.append(h2, strip);
    return section;
  }

  #buildCatalogSection(state, activeMaterial) {
    const section = document.createElement("section");
    section.className = "catalog-section";
    section.setAttribute("aria-labelledby", "catalog-section-heading");

    const filtered = getFilteredMaterials();
    const total = state.materials.length;

    // 1:1 还原 catalog-list.tsx 顶栏：全部资料 + X 本教材 + 最近学习优先 + 单击选择，双击打开 + 右侧搜索 & 进度筛选
    const toolbar = document.createElement("div");
    toolbar.className = "catalog-toolbar";

    const h2 = document.createElement("h2");
    h2.id = "catalog-section-heading";
    h2.className = "t-h2";
    h2.textContent = "全部资料";

    const countSpan = document.createElement("span");
    countSpan.className = "t-caption t-num";
    countSpan.setAttribute("role", "status");
    countSpan.textContent =
      filtered.length === total ? `${total} 本教材` : `${filtered.length} / ${total} 本教材`;

    const recentBtn = document.createElement("button");
    recentBtn.type = "button";
    recentBtn.className = "btn btn--tool btn--xs btn--pill";
    recentBtn.setAttribute("aria-pressed", String(state.librarySort === "recent"));
    recentBtn.textContent = "最近学习优先";
    recentBtn.addEventListener("click", () => setLibraryControls({ librarySort: "recent" }));

    const tip = document.createElement("span");
    tip.id = "catalog-tip";
    tip.className = "catalog-tip";
    tip.textContent = "单击选择，双击打开";

    const right = document.createElement("div");
    right.className = "catalog-toolbar__right";

    const searchBox = document.createElement("div");
    searchBox.className = "search-box catalog-search";
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.className = "search-box__input";
    searchInput.dataset.role = "library-search";
    searchInput.placeholder = "搜索书名或题库…";
    searchInput.setAttribute("aria-label", "搜索书名或题库");
    searchInput.value = state.libraryQuery;
    searchInput.addEventListener("input", () => {
      setLibraryControls({ libraryQuery: searchInput.value });
    });
    attachImeEnterGuard(searchInput, () => {
      const first = getFilteredMaterials()[0];
      if (first) {
        touchMaterial(first.id);
        navigateTo(`/reader/${first.id}/practice`);
      }
    });
    searchBox.append(createIcon("search", { size: "xs", tone: "muted" }), searchInput);

    const filterSelect = document.createElement("select");
    filterSelect.className = "select catalog-filter";
    filterSelect.setAttribute("aria-label", "筛选掌握进度");
    const filterOptions = [
      { value: "all", label: "全部进度" },
      { value: "needs_practice", label: "仍需练习" },
      { value: "mastered", label: "全部掌握" },
    ];
    for (const opt of filterOptions) {
      const o = document.createElement("option");
      o.value = opt.value;
      o.textContent = opt.label;
      o.selected = state.libraryFilter === opt.value;
      filterSelect.append(o);
    }
    filterSelect.addEventListener("change", () => {
      setLibraryControls({ libraryFilter: filterSelect.value });
    });

    right.append(searchBox, filterSelect);
    toolbar.append(h2, countSpan, recentBtn, tip, right);
    section.append(toolbar);

    // 多列表头：资料名称 ↕ | 掌握进度 ↕ | 阅读位置
    const gridHead = document.createElement("div");
    gridHead.className = "catalog-grid-head";

    const nameSort = document.createElement("button");
    nameSort.type = "button";
    nameSort.className = "catalog-sort-btn";
    nameSort.setAttribute("aria-pressed", String(state.librarySort === "name"));
    nameSort.textContent = state.librarySort === "name" ? "资料名称 ↑" : "资料名称 ↕";
    nameSort.addEventListener("click", () => setLibraryControls({ librarySort: "name" }));

    const masterySort = document.createElement("button");
    masterySort.type = "button";
    masterySort.className = "catalog-sort-btn";
    masterySort.setAttribute("aria-pressed", String(state.librarySort === "mastery"));
    masterySort.textContent = state.librarySort === "mastery" ? "掌握进度 ↓" : "掌握进度 ↕";
    masterySort.addEventListener("click", () => setLibraryControls({ librarySort: "mastery" }));

    const posHead = document.createElement("span");
    posHead.textContent = "阅读位置";

    gridHead.append(nameSort, masterySort, posHead);
    section.append(gridHead);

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
      });
      emptyFilter.append(p, clearBtn);
      section.append(emptyFilter);
      return section;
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

      // Col 1: 微缩封面 + 书名 + 描述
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

      // Col 2: 掌握进度
      const masteryCol = document.createElement("span");
      masteryCol.className = "catalog-row__mastery";
      if (summary.total > 0) {
        const line1 = document.createElement("span");
        line1.textContent = `已掌握 ${summary.mastered} / ${summary.total} 题`;
        const line2 = document.createElement("span");
        line2.textContent = `已作答 ${summary.completed} 题`;
        masteryCol.append(line1, line2);
      } else {
        masteryCol.textContent = "未添加";
      }

      // Col 3: 迷你进度条 + 阅读位置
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

      const posLabel = document.createElement("span");
      posLabel.textContent = readingPosText(mat);
      posCol.append(miniProgress, posLabel);

      row.append(bookCol, masteryCol, posCol);

      row.addEventListener("click", () => {
        selectMaterial(mat.id);
      });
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
              const nextRows = this.#container.querySelectorAll(".catalog-row");
              nextRows[nextIdx]?.focus({ preventScroll: true });
            });
          }
        }
      });

      list.append(row);
    }

    section.append(list);
    return section;
  }
}

export function registerLibraryView() {
  if (!customElements.get("pl-library-view")) {
    customElements.define("pl-library-view", PlLibraryView);
  }
}
