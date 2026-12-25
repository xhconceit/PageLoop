import { buildAnswerPrompt } from "./pl-dialogs.js";
import { createIcon } from "../icons.js";
import { attachImeEnterGuard } from "../ime.js";
import { navigateTo } from "../router.js";
import {
  addAnnotation,
  cancelRetryQuestion,
  deleteNote,
  getMaterialById,
  getPracticeSummary,
  getState,
  restoreNote,
  selfEvaluateQuestion,
  setReadingFontSize,
  setSectionIndex,
  startRetryQuestion,
  submitQuestion,
  subscribe,
  updateDraft,
} from "../store.js";

const TYPE_LABELS = {
  single_choice: "单选题",
  multiple_choice: "多选题",
  fill_blank: "填空题",
  short_answer: "简答题",
  essay: "论述题",
};

class PlReaderView extends HTMLElement {
  #initialized = false;
  #abort = null;
  #unsubscribe = null;
  #root = null;
  #materialId = null;
  #activeTool = "practice"; // "practice" | "notes"
  #reviewingMistakes = false;
  #pendingReturnNumber = null;
  #collapsed = null; // null | "left" | "right"
  #activeQuestionNumber = null;
  #locatedQuote = "";
  #selectedText = "";
  #heading = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#root = document.createElement("div");
      this.#root.className = "view-reader";
      this.#root.hidden = true;
      this.replaceChildren(this.#root);
      this.#initialized = true;
    }

    this.#unsubscribe = subscribe(() => {
      if (!this.#root.hidden && this.#materialId) {
        this.#render();
      }
    });

    document.addEventListener(
      "selectionchange",
      () => {
        if (this.#root.hidden) {
          return;
        }
        const article = this.#root.querySelector('[data-role="reading-article"]');
        const sel = window.getSelection();
        if (!article || !sel || sel.isCollapsed || !sel.rangeCount) {
          return;
        }
        const anchor = sel.anchorNode;
        if (anchor && article.contains(anchor)) {
          const text = sel.toString().trim();
          if (text.length >= 2 && text.length <= 160 && text !== this.#selectedText) {
            this.#selectedText = text;
            this.#updateSelectionBar();
          }
        }
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
    this.#unsubscribe?.();
    this.#unsubscribe = null;
  }

  getScrollContainer() {
    return this.#root?.querySelector('[data-role="reading-scroll"]') || null;
  }

  open(materialId, panel = "practice", shouldFocusHeading = false) {
    const material = getMaterialById(materialId);
    if (!material) {
      navigateTo("/library");
      return;
    }
    const changedMaterial = this.#materialId !== materialId;
    this.#materialId = materialId;
    if (panel === "notes") {
      this.#activeTool = "notes";
      this.#reviewingMistakes = false;
      if (this.#collapsed === "right") {
        this.#collapsed = null;
      }
    } else if (panel === "mistakes") {
      this.#activeTool = "practice";
      this.#reviewingMistakes = true;
      if (this.#collapsed === "right") {
        this.#collapsed = null;
      }
    } else {
      this.#activeTool = "practice";
      this.#reviewingMistakes = false;
    }

    if (changedMaterial) {
      this.#collapsed = null;
      this.#locatedQuote = "";
      this.#selectedText = "";
      this.#pendingReturnNumber = null;
      this.#activeQuestionNumber = null;
    }

    this.#root.hidden = false;
    this.#render();
    if (shouldFocusHeading && this.#heading) {
      this.#heading.focus({ preventScroll: true });
    }
  }

  hide() {
    if (this.#root) {
      this.#root.hidden = true;
    }
  }

  #toggleTool(tool) {
    if (this.#collapsed !== "right" && this.#activeTool === tool) {
      this.#collapsed = "right";
    } else {
      this.#activeTool = tool;
      if (tool === "practice") {
        this.#reviewingMistakes = false;
      }
      if (this.#collapsed === "right") {
        this.#collapsed = null;
      }
    }
    this.#render();
  }

  #getActiveQuestion(material) {
    if (!material.questions.length) {
      return null;
    }
    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    const sectionQs = material.questions.filter((q) => q.section === section.title);
    const pool = sectionQs.length ? sectionQs : material.questions;
    const found = pool.find((q) => q.number === this.#activeQuestionNumber);
    if (found) {
      return found;
    }
    const anyFound = material.questions.find((q) => q.number === this.#activeQuestionNumber);
    if (anyFound && sectionQs.length === 0) {
      return anyFound;
    }
    this.#activeQuestionNumber = pool[0].number;
    return pool[0];
  }

  #locateQuoteInBook(material, sectionTitle, quote, returnQuestionNumber = null) {
    const targetIdx = material.sections.findIndex((s) => s.title === sectionTitle);
    if (targetIdx >= 0 && targetIdx !== material.selectedSectionIndex) {
      setSectionIndex(material.id, targetIdx);
    }
    this.#locatedQuote = quote || "";
    this.#pendingReturnNumber = returnQuestionNumber;
    if (this.#collapsed === "left") {
      this.#collapsed = null;
    }
    this.#render();

    window.requestAnimationFrame(() => {
      const locatedEl = this.#root.querySelector('[data-located="true"]');
      if (locatedEl) {
        locatedEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  #render() {
    const material = getMaterialById(this.#materialId);
    if (!material) {
      navigateTo("/library");
      return;
    }
    const state = getState();
    const activeQuestion = this.#getActiveQuestion(material);

    const shell = document.createElement("div");
    shell.className = "reader-shell";

    const workspace = document.createElement("div");
    workspace.className = "reader-workspace";
    if (this.#collapsed) {
      workspace.dataset.collapsed = this.#collapsed;
    }

    workspace.append(
      this.#buildReadingPane(material, state, activeQuestion),
      this.#buildExpander(),
      this.#buildStudyPane(material),
    );

    shell.append(workspace, this.#buildStudyRail());

    const mobileBar = document.createElement("nav");
    mobileBar.className = "mobile-study-bar";
    mobileBar.setAttribute("aria-label", "学习工具");

    const mPractice = document.createElement("button");
    mPractice.type = "button";
    mPractice.className = "btn btn--tool btn--sm";
    mPractice.setAttribute("aria-pressed", String(this.#activeTool === "practice"));
    mPractice.append(createIcon("square-check", { size: "sm" }), "练习");
    mPractice.addEventListener("click", () => {
      this.#activeTool = "practice";
      this.#collapsed = null;
      this.#render();
    });

    const mNotes = document.createElement("button");
    mNotes.type = "button";
    mNotes.className = "btn btn--tool btn--sm";
    mNotes.setAttribute("aria-pressed", String(this.#activeTool === "notes"));
    mNotes.append(createIcon("notebook-pen", { size: "sm" }), "笔记");
    mNotes.addEventListener("click", () => {
      this.#activeTool = "notes";
      this.#collapsed = null;
      this.#render();
    });

    mobileBar.append(mPractice, mNotes);
    this.#root.replaceChildren(shell, mobileBar);
  }

  #buildStudyRail() {
    const rail = document.createElement("nav");
    rail.className = "study-rail";
    rail.setAttribute("aria-label", "学习工具");

    const items = [
      { id: "practice", label: "练习", icon: "square-check" },
      { id: "notes", label: "笔记", icon: "notebook-pen" },
    ];

    for (const item of items) {
      const isActive = this.#collapsed !== "right" && this.#activeTool === item.id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "study-rail__btn";
      btn.setAttribute("aria-pressed", String(isActive));
      btn.setAttribute("aria-expanded", String(isActive));
      btn.setAttribute("aria-controls", "study-pane");
      btn.append(createIcon(item.icon, { size: "sm" }), item.label);
      btn.addEventListener("click", () => this.#toggleTool(item.id));
      btn.addEventListener("keydown", (event) => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const nextTool = item.id === "practice" ? "notes" : "practice";
          this.#toggleTool(nextTool);
          window.requestAnimationFrame(() => {
            const buttons = this.#root.querySelectorAll(".study-rail__btn");
            const idx = nextTool === "practice" ? 0 : 1;
            buttons[idx]?.focus({ preventScroll: true });
          });
        }
      });
      rail.append(btn);
    }

    return rail;
  }

  #buildReadingPane(material, state, activeQuestion) {
    const pane = document.createElement("section");
    pane.id = "reading-pane";
    pane.className = "reading-pane";
    pane.setAttribute("aria-label", "教材阅读");

    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    const unit = material.format === "PDF" ? "页" : "节";

    // 1:1 还原 reading-toolbar.tsx：书本图标 + 当前小节标题 + 右侧 Aa 字号 + 目录 Popover
    const bar = document.createElement("header");
    bar.className = "reading-pane__bar";

    const titleWrap = document.createElement("div");
    titleWrap.className = "reading-pane__title";
    const titleSpan = document.createElement("span");
    titleSpan.className = "reading-pane__title-text";
    titleSpan.textContent = section.title;
    titleWrap.append(createIcon("book-open", { size: "sm", tone: "muted" }), titleSpan);

    const rightGroup = document.createElement("div");
    rightGroup.className = "reading-pane__bar-group";

    const fontGroup = document.createElement("div");
    fontGroup.className = "tabs";
    fontGroup.setAttribute("role", "group");
    fontGroup.setAttribute("aria-label", "正文字号");

    const fontSizes = [
      { key: "sm", label: "小" },
      { key: "md", label: "标准" },
      { key: "lg", label: "大" },
    ];
    for (const fs of fontSizes) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tabs__btn";
      btn.setAttribute("aria-pressed", String(state.readingFontSize === fs.key));
      btn.textContent = fs.label;
      btn.addEventListener("click", () => setReadingFontSize(fs.key));
      fontGroup.append(btn);
    }

    const tocId = "reader-toc-popover";
    const tocBtn = document.createElement("button");
    tocBtn.type = "button";
    tocBtn.className = "btn btn--tool btn--sm toc-anchor-btn";
    tocBtn.setAttribute("popovertarget", tocId);
    tocBtn.append(createIcon("list", { size: "xs" }), "目录");

    const tocPopover = document.createElement("div");
    tocPopover.id = tocId;
    tocPopover.setAttribute("popover", "auto");
    tocPopover.className = "popover-panel popover-panel--toc";
    const tocList = document.createElement("div");
    tocList.className = "menu-list";
    tocList.setAttribute("role", "menu");
    tocList.setAttribute("aria-label", "教材目录");

    material.sections.forEach((sec, idx) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "menu-item";
      item.setAttribute("role", "menuitem");
      if (idx === material.selectedSectionIndex) {
        item.setAttribute("aria-current", "true");
      }
      const qCount = material.questions.filter((q) => q.section === sec.title).length;
      const secTitle = document.createElement("span");
      secTitle.textContent = sec.title;
      item.append(secTitle);
      if (qCount > 0) {
        const badge = document.createElement("span");
        badge.className = "badge badge--neutral t-num";
        badge.textContent = `${qCount} 题`;
        item.append(badge);
      }
      item.addEventListener("click", () => {
        this.#locatedQuote = "";
        setSectionIndex(material.id, idx);
        tocPopover.hidePopover?.();
      });
      tocList.append(item);
    });
    tocPopover.append(tocList);

    rightGroup.append(fontGroup, tocBtn, tocPopover);
    bar.append(titleWrap, rightGroup);
    pane.append(bar);

    // 划词标注动作条
    const selBar = document.createElement("div");
    selBar.className = "reading-selection-bar";
    selBar.dataset.role = "selection-bar";
    selBar.hidden = !this.#selectedText;
    this.#populateSelectionBar(selBar, material);
    pane.append(selBar);

    // 教材正文滚区
    const scroll = document.createElement("div");
    scroll.className = "reading-pane__scroll";
    scroll.dataset.role = "reading-scroll";

    const article = document.createElement("article");
    article.className = "reading-article t-prose";
    article.dataset.role = "reading-article";
    article.dataset.fontSize = state.readingFontSize;

    const secIndexLabel = document.createElement("p");
    secIndexLabel.className = "reading-article__section-index";
    secIndexLabel.textContent = `第 ${material.selectedSectionIndex + 1} ${unit}`;

    const h1 = document.createElement("h1");
    h1.className = "t-hero";
    h1.tabIndex = -1;
    h1.textContent = section.title;
    this.#heading = h1;

    article.append(secIndexLabel, h1);

    const sectionHighlights = material.highlights.filter(
      (h) => h.sectionIndex === material.selectedSectionIndex,
    );

    for (const paraText of section.paragraphs) {
      const p = document.createElement("p");
      p.className = "reading-paragraph";
      this.#renderAnnotatedParagraph(p, paraText, sectionHighlights, this.#locatedQuote);
      article.append(p);
    }

    scroll.append(article);
    pane.append(scroll);

    // 1:1 还原 reading-pane.tsx 底栏：左「记笔记」 | 中「< 2 / 2 节 >」 | 右「定位到当前题目出处 / 回第 X 题重答」
    const footer = document.createElement("footer");
    footer.className = "reading-pane__footer";

    const footerLeft = document.createElement("div");
    footerLeft.className = "reading-pane__footer-left";
    const noteBtn = document.createElement("button");
    noteBtn.type = "button";
    noteBtn.className = "btn btn--tool btn--sm";
    noteBtn.append(createIcon("notebook-pen", { size: "xs" }), "记笔记");
    noteBtn.addEventListener("click", () => {
      window.dispatchEvent(
        new CustomEvent("pl:open-note-dialog", {
          detail: {
            materialId: material.id,
            sectionIndex: material.selectedSectionIndex,
            quote: this.#selectedText,
            trigger: noteBtn,
          },
        }),
      );
    });
    footerLeft.append(noteBtn);

    const pager = document.createElement("nav");
    pager.className = "pager";
    pager.setAttribute("aria-label", material.format === "PDF" ? "教材页码" : "教材小节");

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn--secondary btn--circle";
    prevBtn.setAttribute("aria-label", `上一${unit}`);
    prevBtn.disabled = material.selectedSectionIndex <= 0;
    prevBtn.append(createIcon("chevron-left", { size: "xs" }));
    prevBtn.addEventListener("click", () => {
      this.#locatedQuote = "";
      setSectionIndex(material.id, material.selectedSectionIndex - 1);
    });

    const status = document.createElement("span");
    status.className = "pager__status";
    status.textContent = `${material.selectedSectionIndex + 1} / ${material.sections.length} ${unit}`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn--secondary btn--circle";
    nextBtn.setAttribute("aria-label", `下一${unit}`);
    nextBtn.disabled = material.selectedSectionIndex >= material.sections.length - 1;
    nextBtn.append(createIcon("chevron-right", { size: "xs" }));
    nextBtn.addEventListener("click", () => {
      this.#locatedQuote = "";
      setSectionIndex(material.id, material.selectedSectionIndex + 1);
    });
    pager.append(prevBtn, status, nextBtn);

    const footerRight = document.createElement("div");
    footerRight.className = "reading-pane__footer-right";
    if (this.#pendingReturnNumber !== null) {
      const retBtn = document.createElement("button");
      retBtn.type = "button";
      retBtn.className = "btn btn--link btn--sm";
      const longRet = document.createElement("span");
      longRet.className = "reading-pane__footer-long";
      longRet.textContent = "重答";
      retBtn.append(`回第 ${this.#pendingReturnNumber} 题`, longRet);
      retBtn.addEventListener("click", () => {
        const qNum = this.#pendingReturnNumber;
        this.#pendingReturnNumber = null;
        this.#activeTool = "practice";
        this.#reviewingMistakes = false;
        this.#activeQuestionNumber = qNum;
        if (this.#collapsed === "right") {
          this.#collapsed = null;
        }
        startRetryQuestion(material.id, qNum);
        this.#render();
      });
      footerRight.append(retBtn);
    } else if (activeQuestion?.quote) {
      const locateBtn = document.createElement("button");
      locateBtn.type = "button";
      locateBtn.className = "btn btn--link btn--sm";
      locateBtn.setAttribute("aria-label", "定位到当前题目出处");
      const longLoc = document.createElement("span");
      longLoc.className = "reading-pane__footer-long";
      longLoc.textContent = "到当前题目";
      locateBtn.append("定位", longLoc, "出处");
      locateBtn.addEventListener("click", () => {
        this.#locateQuoteInBook(material, activeQuestion.section, activeQuestion.quote);
      });
      footerRight.append(locateBtn);
    }

    footer.append(footerLeft, pager, footerRight);
    pane.append(footer);

    return pane;
  }

  #updateSelectionBar() {
    const selBar = this.#root?.querySelector('[data-role="selection-bar"]');
    const material = getMaterialById(this.#materialId);
    if (!selBar || !material) {
      return;
    }
    selBar.hidden = !this.#selectedText;
    this.#populateSelectionBar(selBar, material);
  }

  #populateSelectionBar(selBar, material) {
    const preview = document.createElement("span");
    const clipped =
      this.#selectedText.length > 26
        ? `${this.#selectedText.slice(0, 26)}…`
        : this.#selectedText;
    preview.textContent = clipped ? `已选中：“${clipped}”` : "";

    const actions = document.createElement("div");
    actions.className = "reading-selection-bar__actions";

    const hlBtn = document.createElement("button");
    hlBtn.type = "button";
    hlBtn.className = "btn btn--secondary btn--xs";
    hlBtn.append(createIcon("highlighter", { size: "xs" }), "高亮");
    hlBtn.addEventListener("click", () => {
      addAnnotation(material.id, material.selectedSectionIndex, this.#selectedText, "highlight");
      this.#selectedText = "";
      window.getSelection()?.removeAllRanges();
      window.dispatchEvent(
        new CustomEvent("pl:toast", { detail: { message: "已更新划词高亮", tone: "success" } }),
      );
    });

    const ulBtn = document.createElement("button");
    ulBtn.type = "button";
    ulBtn.className = "btn btn--secondary btn--xs";
    ulBtn.append(createIcon("underline", { size: "xs" }), "下划线");
    ulBtn.addEventListener("click", () => {
      addAnnotation(material.id, material.selectedSectionIndex, this.#selectedText, "underline");
      this.#selectedText = "";
      window.getSelection()?.removeAllRanges();
      window.dispatchEvent(
        new CustomEvent("pl:toast", { detail: { message: "已更新下划线标注", tone: "success" } }),
      );
    });

    const noteBtn = document.createElement("button");
    noteBtn.type = "button";
    noteBtn.className = "btn btn--primary btn--xs";
    noteBtn.textContent = "摘录记笔记";
    noteBtn.addEventListener("click", () => {
      const quote = this.#selectedText;
      this.#selectedText = "";
      window.getSelection()?.removeAllRanges();
      window.dispatchEvent(
        new CustomEvent("pl:open-note-dialog", {
          detail: {
            materialId: material.id,
            sectionIndex: material.selectedSectionIndex,
            quote,
            trigger: noteBtn,
          },
        }),
      );
    });

    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "btn btn--tool btn--xs";
    dismissBtn.setAttribute("aria-label", "取消选区");
    dismissBtn.append(createIcon("close", { size: "xs" }));
    dismissBtn.addEventListener("click", () => {
      this.#selectedText = "";
      window.getSelection()?.removeAllRanges();
      selBar.hidden = true;
    });

    actions.append(hlBtn, ulBtn, noteBtn, dismissBtn);
    selBar.replaceChildren(preview, actions);
  }

  #renderAnnotatedParagraph(container, text, highlights, locatedQuote) {
    const spans = [];
    if (locatedQuote) {
      const idx = text.indexOf(locatedQuote);
      if (idx >= 0) {
        spans.push({ start: idx, end: idx + locatedQuote.length, kind: "located" });
      }
    }
    for (const h of highlights) {
      const idx = text.indexOf(h.quote);
      if (idx >= 0) {
        const overlaps = spans.some((s) => !(idx + h.quote.length <= s.start || idx >= s.end));
        if (!overlaps) {
          spans.push({ start: idx, end: idx + h.quote.length, kind: h.style });
        }
      }
    }
    if (spans.length === 0) {
      container.textContent = text;
      return;
    }
    spans.sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const span of spans) {
      if (span.start > cursor) {
        container.append(document.createTextNode(text.slice(cursor, span.start)));
      }
      const mark = document.createElement("mark");
      if (span.kind === "located") {
        mark.className = "text-located";
        mark.dataset.located = "true";
      } else if (span.kind === "underline") {
        mark.className = "text-underline";
      } else {
        mark.className = "text-mark";
      }
      mark.textContent = text.slice(span.start, span.end);
      container.append(mark);
      cursor = span.end;
    }
    if (cursor < text.length) {
      container.append(document.createTextNode(text.slice(cursor)));
    }
  }

  #buildExpander() {
    const slot = document.createElement("div");
    slot.className = "expander-slot";

    const capsule = document.createElement("div");
    capsule.className = "expander";
    capsule.setAttribute("role", "group");
    capsule.setAttribute("aria-label", "分栏显隐控件");

    if (this.#collapsed === null) {
      const leftBtn = document.createElement("button");
      leftBtn.type = "button";
      leftBtn.className = "expander__btn";
      leftBtn.setAttribute("aria-label", "向左收起教材栏");
      leftBtn.setAttribute("aria-controls", "reading-pane");
      leftBtn.append(createIcon("chevron-left", { size: "xs" }));
      leftBtn.addEventListener("click", () => {
        this.#collapsed = "left";
        this.#render();
      });

      const rightBtn = document.createElement("button");
      rightBtn.type = "button";
      rightBtn.className = "expander__btn";
      rightBtn.setAttribute("aria-label", "向右收起练习栏");
      rightBtn.setAttribute("aria-controls", "study-pane");
      rightBtn.append(createIcon("chevron-right", { size: "xs" }));
      rightBtn.addEventListener("click", () => {
        this.#collapsed = "right";
        this.#render();
      });

      capsule.append(leftBtn, rightBtn);
    } else if (this.#collapsed === "left") {
      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "expander__btn";
      restoreBtn.setAttribute("aria-label", "向右恢复双栏");
      restoreBtn.setAttribute("aria-controls", "reading-pane");
      restoreBtn.append(createIcon("chevron-right", { size: "sm" }));
      restoreBtn.addEventListener("click", () => {
        this.#collapsed = null;
        this.#render();
      });
      capsule.append(restoreBtn);
    } else {
      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "expander__btn";
      restoreBtn.setAttribute("aria-label", "向左恢复双栏");
      restoreBtn.setAttribute("aria-controls", "study-pane");
      restoreBtn.append(createIcon("chevron-left", { size: "sm" }));
      restoreBtn.addEventListener("click", () => {
        this.#collapsed = null;
        this.#render();
      });
      capsule.append(restoreBtn);
    }

    slot.append(capsule);
    return slot;
  }

  #buildStudyPane(material) {
    const pane = document.createElement("aside");
    pane.id = "study-pane";
    pane.className = "study-pane";
    pane.setAttribute("aria-label", this.#activeTool === "notes" ? "读书笔记" : "配套练习");

    const summary = getPracticeSummary(material);

    // 1:1 还原 practice-panel.tsx / notes-panel.tsx 顶部标题栏
    const header = document.createElement("header");
    header.className = "study-pane__header";

    if (this.#activeTool === "notes") {
      const h2 = document.createElement("h2");
      h2.className = "study-pane__title";
      h2.append(createIcon("notebook-pen", { size: "sm", tone: "accent" }), "读书笔记");

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "btn btn--tool btn--circle";
      closeBtn.setAttribute("aria-label", "关闭笔记");
      closeBtn.append(createIcon("close", { size: "sm" }));
      closeBtn.addEventListener("click", () => this.#toggleTool("notes"));

      header.append(h2, closeBtn);
    } else {
      const h2 = document.createElement("h2");
      h2.className = "study-pane__title";
      h2.append(createIcon("square-check", { size: "sm", tone: "accent" }), "配套练习");
      header.append(h2);

      if (material.questions.length > 0) {
        const mistakeBtn = document.createElement("button");
        mistakeBtn.type = "button";
        mistakeBtn.className = "btn btn--link btn--sm";
        mistakeBtn.textContent = this.#reviewingMistakes
          ? "返回练习"
          : `错题回看（${summary.mistakes}）`;
        mistakeBtn.addEventListener("click", () => {
          this.#reviewingMistakes = !this.#reviewingMistakes;
          this.#render();
        });
        header.append(mistakeBtn);
      }
    }

    pane.append(header);

    const scroll = document.createElement("div");
    scroll.className = "study-pane__scroll";

    if (this.#activeTool === "notes") {
      this.#renderNotesPanel(scroll, material);
    } else if (this.#reviewingMistakes) {
      this.#renderMistakesPanel(scroll, material);
    } else {
      this.#renderPracticePanel(scroll, material, summary);
    }

    pane.append(scroll);

    if (this.#activeTool === "practice") {
      const footer = document.createElement("div");
      footer.className = "study-pane__footer";

      const footerLabel = document.createElement("span");
      footerLabel.className = "t-caption t-num";
      footerLabel.textContent =
        summary.total > 0
          ? `全书已掌握 ${summary.mastered} / ${summary.total} 题`
          : "当前教材暂无配套题库";

      const progress = document.createElement("div");
      progress.className = "progress";
      progress.setAttribute("role", "progressbar");
      progress.setAttribute("aria-label", "全书掌握度");
      progress.setAttribute("aria-valuenow", String(summary.ratio));
      progress.setAttribute("aria-valuemin", "0");
      progress.setAttribute("aria-valuemax", "100");
      progress.style.setProperty("--_ratio", `${summary.ratio}%`);

      const track = document.createElement("div");
      track.className = "progress__track";
      const fill = document.createElement("div");
      fill.className = "progress__fill";
      track.append(fill);

      const pct = document.createElement("span");
      pct.className = "progress__label";
      pct.textContent = `${summary.ratio}%`;

      progress.append(track, pct);
      footer.append(footerLabel, progress);
      pane.append(footer);
    }

    return pane;
  }

  #renderPracticePanel(scroll, material, summary) {
    if (material.questions.length === 0) {
      const empty = document.createElement("div");
      empty.className = "state-box";
      const p = document.createElement("p");
      p.textContent = "尚未添加配套题库";
      const back = document.createElement("button");
      back.type = "button";
      back.className = "btn btn--link btn--sm";
      back.textContent = "前往资料库添加题库";
      back.addEventListener("click", () => navigateTo("/library"));
      empty.append(createIcon("square-check", { size: "xl", tone: "muted" }), p, back);
      scroll.append(empty);
      return;
    }

    const question = this.#getActiveQuestion(material);
    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    const sectionQuestions = material.questions.filter((q) => q.section === section.title);
    const activePool = sectionQuestions.length ? sectionQuestions : material.questions;
    const indexInPool = activePool.findIndex((q) => q.number === question.number);

    const nav = document.createElement("div");
    nav.className = "practice-nav";

    const secSelect = document.createElement("select");
    secSelect.className = "select practice-section-select";
    secSelect.setAttribute("aria-label", "选择练习章节");
    const uniqueSections = [...new Set(material.questions.map((q) => q.section))];
    for (const sTitle of uniqueSections) {
      const opt = document.createElement("option");
      opt.value = sTitle;
      const count = material.questions.filter((q) => q.section === sTitle).length;
      opt.textContent = `${sTitle}（${count} 题）`;
      opt.selected = question.section === sTitle;
      secSelect.append(opt);
    }
    secSelect.addEventListener("change", () => {
      const targetSec = secSelect.value;
      const firstQ = material.questions.find((q) => q.section === targetSec);
      if (firstQ) {
        this.#activeQuestionNumber = firstQ.number;
      }
      const matSecIdx = material.sections.findIndex((s) => s.title === targetSec);
      if (matSecIdx >= 0) {
        setSectionIndex(material.id, matSecIdx);
      } else {
        this.#render();
      }
    });

    const qPager = document.createElement("div");
    qPager.className = "pager";
    const prevQ = document.createElement("button");
    prevQ.type = "button";
    prevQ.className = "btn btn--tool btn--circle";
    prevQ.setAttribute("aria-label", "上一题");
    prevQ.disabled = indexInPool <= 0;
    prevQ.append(createIcon("chevron-left", { size: "xs" }));
    prevQ.addEventListener("click", () => {
      if (indexInPool > 0) {
        this.#activeQuestionNumber = activePool[indexInPool - 1].number;
        this.#render();
      }
    });

    const qStat = document.createElement("span");
    qStat.className = "pager__status";
    qStat.textContent = `本节 ${indexInPool + 1} / ${activePool.length}`;

    const nextQ = document.createElement("button");
    nextQ.type = "button";
    nextQ.className = "btn btn--tool btn--circle";
    nextQ.setAttribute("aria-label", "下一题");
    nextQ.disabled = indexInPool >= activePool.length - 1;
    nextQ.append(createIcon("chevron-right", { size: "xs" }));
    nextQ.addEventListener("click", () => {
      if (indexInPool < activePool.length - 1) {
        this.#activeQuestionNumber = activePool[indexInPool + 1].number;
        this.#render();
      }
    });
    qPager.append(qStat, prevQ, nextQ);
    nav.append(secSelect, qPager);
    scroll.append(nav);

    if (summary.finished) {
      const doneBanner = document.createElement("div");
      doneBanner.className = "banner banner--success";
      doneBanner.setAttribute("role", "status");
      doneBanner.append(
        createIcon("check", { size: "sm", tone: "success" }),
        "本组练习已完成！可继续回顾解析或点击「再练一次」。",
      );
      scroll.append(doneBanner);
    }

    scroll.append(this.#buildQuestionCard(material, question, activePool, indexInPool));
  }

  #buildQuestionCard(material, question, activePool, indexInPool) {
    const card = document.createElement("div");
    card.className = "question-card";

    const record = material.answers[question.number] || {
      submitted: null,
      draft: null,
      result: null,
      retrying: false,
      history: [],
    };
    const isSubmitted = record.submitted !== null && !record.retrying;

    // 1:1 还原 practice-question.tsx 极简顶部元数据行（题型 · 教材小节 + 右侧下拉跳题）
    const metaBar = document.createElement("div");
    metaBar.className = "question-meta-bar";

    const typeSpan = document.createElement("span");
    const comparing =
      (question.type === "short_answer" || question.type === "essay") &&
      record.result === "pending_eval";
    typeSpan.textContent = `${TYPE_LABELS[question.type] || "练习题"}${comparing ? " · 自评对照" : ""}`;

    const dot = document.createElement("span");
    dot.setAttribute("aria-hidden", "true");
    dot.textContent = "·";

    const locSpan = document.createElement("span");
    locSpan.textContent = `教材 ${question.section}`;

    const rightWrap = document.createElement("div");
    rightWrap.className = "question-meta-bar__right";

    const aiBtn = document.createElement("button");
    aiBtn.type = "button";
    aiBtn.className = "btn btn--link btn--xs";
    aiBtn.textContent = "AI 答题提示词";
    aiBtn.addEventListener("click", () => {
      window.dispatchEvent(
        new CustomEvent("pl:open-ai-prompt", {
          detail: {
            title: "AI 答题提示词",
            description: isSubmitted
              ? "已附带本题、你的作答、参考答案与解析，方便 AI 对照讲解。"
              : "提交前仅附带本题与当次试答，请 AI 引导思考而不剧透答案。",
            content: buildAnswerPrompt(question, record),
            trigger: aiBtn,
          },
        }),
      );
    });
    rightWrap.append(aiBtn);

    if (activePool.length > 1) {
      const jumpSelect = document.createElement("select");
      jumpSelect.className = "select question-jump-select";
      jumpSelect.setAttribute("aria-label", "跳转到题目");
      for (const item of activePool) {
        const opt = document.createElement("option");
        opt.value = String(item.number);
        const doneMark = material.answers[item.number]?.result === "correct" ? " ✓" : "";
        opt.textContent =
          item.number === question.number
            ? `题库第 ${item.number} 题`
            : `第 ${item.number} 题${doneMark}`;
        opt.selected = item.number === question.number;
        jumpSelect.append(opt);
      }
      jumpSelect.addEventListener("change", () => {
        this.#activeQuestionNumber = Number(jumpSelect.value);
        this.#render();
      });
      rightWrap.append(jumpSelect);
    } else {
      const onlyNum = document.createElement("span");
      onlyNum.className = "t-num";
      onlyNum.textContent = `题库第 ${question.number} 题`;
      rightWrap.append(onlyNum);
    }

    metaBar.append(typeSpan, dot, locSpan, rightWrap);

    const prompt = document.createElement("h3");
    prompt.className = "question-prompt";
    prompt.textContent = question.prompt;

    card.append(metaBar, prompt);

    const validationErr = document.createElement("p");
    validationErr.className = "field__error";
    validationErr.setAttribute("role", "alert");

    let getCurrentValue = () => null;

    if (question.type === "single_choice") {
      const currentVal = record.draft ?? "";
      const list = document.createElement("div");
      list.className = "choice-list";
      list.setAttribute("role", "radiogroup");
      list.setAttribute("aria-label", "单选题选项");

      for (const [key, text] of Object.entries(question.options || {})) {
        const label = document.createElement("label");
        label.className = "choice-item";
        if (isSubmitted) {
          if (key === question.answer) {
            label.dataset.state = "correct";
          } else if (key === record.submitted && record.result === "wrong") {
            label.dataset.state = "wrong";
          }
        }
        const input = document.createElement("input");
        input.type = "radio";
        input.className = "choice-item__input";
        input.name = `q-${question.number}`;
        input.value = key;
        input.checked = currentVal === key;
        input.disabled = isSubmitted;
        input.addEventListener("change", () => {
          validationErr.textContent = "";
          updateDraft(material.id, question.number, key);
        });
        const keyEl = document.createElement("span");
        keyEl.className = "choice-item__key";
        keyEl.textContent = `${key}.`;
        const textEl = document.createElement("span");
        textEl.className = "choice-item__text";
        textEl.textContent = text;
        label.append(input, keyEl, textEl);
        list.append(label);
      }
      card.append(list);
      getCurrentValue = () => {
        const checked = list.querySelector("input:checked");
        return checked ? checked.value : "";
      };
    } else if (question.type === "multiple_choice") {
      const selectedSet = new Set(Array.isArray(record.draft) ? record.draft : []);
      const list = document.createElement("div");
      list.className = "choice-list";
      list.setAttribute("role", "group");
      list.setAttribute("aria-label", "多选题选项");

      for (const [key, text] of Object.entries(question.options || {})) {
        const label = document.createElement("label");
        label.className = "choice-item";
        if (isSubmitted) {
          const isExpected = (question.answer || []).includes(key);
          const wasPicked = (record.submitted || []).includes(key);
          if (isExpected) {
            label.dataset.state = "correct";
          } else if (wasPicked && !isExpected) {
            label.dataset.state = "wrong";
          }
        }
        const input = document.createElement("input");
        input.type = "checkbox";
        input.className = "choice-item__input";
        input.name = `q-${question.number}`;
        input.value = key;
        input.checked = selectedSet.has(key);
        input.disabled = isSubmitted;
        input.addEventListener("change", () => {
          validationErr.textContent = "";
          if (input.checked) {
            selectedSet.add(key);
          } else {
            selectedSet.delete(key);
          }
          updateDraft(material.id, question.number, [...selectedSet]);
        });
        const keyEl = document.createElement("span");
        keyEl.className = "choice-item__key";
        keyEl.textContent = `${key}.`;
        const textEl = document.createElement("span");
        textEl.className = "choice-item__text";
        textEl.textContent = text;
        label.append(input, keyEl, textEl);
        list.append(label);
      }
      card.append(list);
      getCurrentValue = () => [...selectedSet];
    } else if (question.type === "fill_blank") {
      const blanks = question.labels || (question.answer || []).map((_, i) => `空位 ${i + 1}`);
      const values = Array.isArray(record.draft) ? [...record.draft] : blanks.map(() => "");
      const inputs = [];

      const stack = document.createElement("div");
      stack.className = "card-stack";
      blanks.forEach((lbl, idx) => {
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.className = "field__label";
        label.htmlFor = `q-${question.number}-blank-${idx}`;
        label.textContent = `（${idx + 1}）${lbl}`;
        const input = document.createElement("input");
        input.id = `q-${question.number}-blank-${idx}`;
        input.type = "text";
        input.className = "input";
        input.value = values[idx] || "";
        input.disabled = isSubmitted;
        input.placeholder = `填写${lbl}`;
        if (isSubmitted && Array.isArray(record.blankResults) && record.blankResults[idx] === false) {
          input.setAttribute("aria-invalid", "true");
        }
        input.addEventListener("input", () => {
          validationErr.textContent = "";
          values[idx] = input.value;
          updateDraft(material.id, question.number, [...values]);
        });
        attachImeEnterGuard(input, () => {
          if (!isSubmitted) {
            handleSubmit();
          }
        });
        inputs.push(input);
        field.append(label, input);
        stack.append(field);
      });
      card.append(stack);
      getCurrentValue = () => inputs.map((el) => el.value.trim());
    } else {
      const field = document.createElement("div");
      field.className = "field";
      const label = document.createElement("label");
      label.className = "field__label";
      label.htmlFor = `q-${question.number}-written`;
      label.textContent = question.type === "essay" ? "论述作答" : "简答作答";

      const textarea = document.createElement("textarea");
      textarea.id = `q-${question.number}-written`;
      textarea.className = "textarea";
      textarea.rows = question.type === "essay" ? 7 : 4;
      textarea.placeholder = "结合左侧教材原文写下你的思路…";
      textarea.value = typeof record.draft === "string" ? record.draft : "";
      textarea.disabled = isSubmitted;

      const countHint = document.createElement("span");
      countHint.className = "field__hint t-num";
      countHint.textContent = `已输入 ${textarea.value.trim().length} 字`;

      textarea.addEventListener("input", () => {
        validationErr.textContent = "";
        textarea.removeAttribute("aria-invalid");
        countHint.textContent = `已输入 ${textarea.value.trim().length} 字`;
        updateDraft(material.id, question.number, textarea.value);
      });

      field.append(label, textarea, countHint);
      card.append(field);
      getCurrentValue = () => textarea.value.trim();
    }

    card.append(validationErr);

    const handleSubmit = () => {
      const value = getCurrentValue();
      const isEmpty =
        (typeof value === "string" && !value) ||
        (Array.isArray(value) && (value.length === 0 || value.every((v) => !v)));
      if (isEmpty) {
        validationErr.textContent =
          question.type === "multiple_choice"
            ? "请至少选择一个选项后再提交。"
            : "请先完成作答后再提交。";
        return;
      }
      submitQuestion(material.id, question.number, value);
    };

    const actions = document.createElement("div");
    actions.className = "question-actions";

    if (!isSubmitted) {
      const submitBtn = document.createElement("button");
      submitBtn.type = "button";
      submitBtn.className = "btn btn--primary";
      submitBtn.textContent =
        question.type === "short_answer" || question.type === "essay"
          ? "提交并对照参考答案"
          : "提交答案";
      submitBtn.addEventListener("click", handleSubmit);
      actions.append(submitBtn);

      if (record.retrying) {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn--secondary";
        cancelBtn.textContent = "取消重答";
        cancelBtn.addEventListener("click", () => {
          cancelRetryQuestion(material.id, question.number);
        });
        actions.append(cancelBtn);
      }
    } else {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn--secondary";
      retryBtn.textContent = record.result === "wrong" ? "重新作答" : "再练一次";
      retryBtn.addEventListener("click", () => {
        startRetryQuestion(material.id, question.number);
      });
      actions.append(retryBtn);

      if (indexInPool < activePool.length - 1) {
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "btn btn--primary";
        nextBtn.textContent = "下一题";
        nextBtn.addEventListener("click", () => {
          this.#activeQuestionNumber = activePool[indexInPool + 1].number;
          this.#render();
        });
        actions.append(nextBtn);
      }
    }

    if (question.quote) {
      const locateBtn = document.createElement("button");
      locateBtn.type = "button";
      locateBtn.className = "btn btn--link btn--sm";
      locateBtn.textContent = record.result === "wrong" ? "回看原文" : "回到教材原文";
      locateBtn.addEventListener("click", () => {
        this.#locateQuoteInBook(material, question.section, question.quote);
      });
      actions.append(locateBtn);
    }

    card.append(actions);

    if (isSubmitted) {
      if (record.result === "correct") {
        const banner = document.createElement("div");
        banner.className = "banner banner--success";
        banner.setAttribute("role", "status");
        banner.append(
          createIcon("check", { size: "sm", tone: "success" }),
          "回答正确，已计入掌握进度。",
        );
        card.append(banner);
      } else if (record.result === "wrong") {
        const banner = document.createElement("div");
        banner.className = "banner banner--error";
        banner.setAttribute("role", "alert");
        banner.append(
          createIcon("alert-circle", { size: "sm", tone: "error" }),
          "作答有误，已自动加入「错题回看」。建议回到教材原文核对后重新作答。",
        );
        card.append(banner);
      }

      if (question.referenceAnswer || question.explanation) {
        const refBox = document.createElement("div");
        refBox.className = "reference-box";
        const refTitle = document.createElement("span");
        refTitle.className = "t-caption";
        refTitle.textContent = question.referenceAnswer ? "参考答案与解析" : "答案解析";
        const refText = document.createElement("p");
        refText.className = "reference-box__text";
        refText.textContent = [question.referenceAnswer, question.explanation]
          .filter(Boolean)
          .join("\n\n");
        refBox.append(refTitle, refText);
        card.append(refBox);
      }

      if (
        (question.type === "short_answer" || question.type === "essay") &&
        record.result === "pending_eval"
      ) {
        const evalBox = document.createElement("div");
        evalBox.className = "self-eval";
        const evalLabel = document.createElement("span");
        evalLabel.className = "t-body";
        evalLabel.textContent = "对照参考答案，请给本次作答自评：";
        const evalActions = document.createElement("div");
        evalActions.className = "self-eval__actions";

        const rightBtn = document.createElement("button");
        rightBtn.type = "button";
        rightBtn.className = "btn btn--primary btn--sm";
        rightBtn.textContent = "自评：答对";
        rightBtn.addEventListener("click", () => {
          selfEvaluateQuestion(material.id, question.number, "correct");
        });

        const wrongBtn = document.createElement("button");
        wrongBtn.type = "button";
        wrongBtn.className = "btn btn--danger btn--sm";
        wrongBtn.textContent = "自评：答错";
        wrongBtn.addEventListener("click", () => {
          selfEvaluateQuestion(material.id, question.number, "wrong");
        });

        evalActions.append(rightBtn, wrongBtn);
        evalBox.append(evalLabel, evalActions);
        card.append(evalBox);
      }
    }

    return card;
  }

  #renderMistakesPanel(scroll, material) {
    const mistakes = material.questions.filter(
      (q) => material.answers[q.number]?.result === "wrong",
    );

    if (mistakes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "state-box";
      const title = document.createElement("h3");
      title.className = "t-h3";
      title.textContent = "暂无待订正错题";
      const desc = document.createElement("p");
      desc.textContent = "所有已提交的错题均已完成订正，继续保持！";
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "btn btn--primary btn--sm";
      backBtn.textContent = "返回配套练习";
      backBtn.addEventListener("click", () => {
        this.#reviewingMistakes = false;
        this.#render();
      });
      empty.append(createIcon("check", { size: "xl", tone: "success" }), title, desc, backBtn);
      scroll.append(empty);
      return;
    }

    const head = document.createElement("div");
    head.className = "practice-nav";
    const h3 = document.createElement("h3");
    h3.className = "t-h3";
    h3.textContent = `错题回看（共 ${mistakes.length} 题）`;
    head.append(h3);
    scroll.append(head);

    const stack = document.createElement("div");
    stack.className = "card-stack";

    for (const q of mistakes) {
      const rec = material.answers[q.number];
      const card = document.createElement("article");
      card.className = "study-card";

      const top = document.createElement("div");
      top.className = "study-card__top";
      const meta = document.createElement("span");
      meta.className = "t-caption";
      meta.textContent = `${q.section} · 第 ${q.number} 题`;
      const badge = document.createElement("span");
      badge.className = "badge badge--error";
      badge.textContent = TYPE_LABELS[q.type] || "错题";
      top.append(meta, badge);

      const prompt = document.createElement("p");
      prompt.className = "study-card__content";
      prompt.textContent = q.prompt;

      const myAns = document.createElement("p");
      myAns.className = "t-caption";
      const formattedAns = Array.isArray(rec.submitted)
        ? rec.submitted.join("、")
        : String(rec.submitted ?? "");
      myAns.textContent = `最近作答：${formattedAns}`;

      const actions = document.createElement("div");
      actions.className = "study-card__actions";

      const leftActs = document.createElement("div");
      leftActs.className = "question-actions";

      if (q.quote) {
        const readBtn = document.createElement("button");
        readBtn.type = "button";
        readBtn.className = "btn btn--secondary btn--xs";
        readBtn.append(createIcon("book-open", { size: "xs" }), "回看原文");
        readBtn.addEventListener("click", () => {
          this.#locateQuoteInBook(material, q.section, q.quote, q.number);
        });
        leftActs.append(readBtn);
      }

      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn--primary btn--xs";
      retryBtn.textContent = "去订正";
      retryBtn.addEventListener("click", () => {
        this.#reviewingMistakes = false;
        this.#activeQuestionNumber = q.number;
        startRetryQuestion(material.id, q.number);
        this.#render();
      });
      leftActs.append(retryBtn);

      actions.append(leftActs);
      card.append(top, prompt, myAns, actions);
      stack.append(card);
    }

    scroll.append(stack);
  }

  #renderNotesPanel(scroll, material) {
    const unit = material.format === "PDF" ? "页" : "节";
    const summaryBar = document.createElement("div");
    summaryBar.className = "notes-summary";
    const info = document.createElement("span");
    info.className = "t-caption t-num";
    info.textContent = `共 ${material.notes.length} 条笔记 · ${material.title}`;
    summaryBar.append(info);
    scroll.append(summaryBar);

    if (material.notes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "state-box";
      const p = document.createElement("p");
      p.textContent = "还没有读书笔记";
      const hint = document.createElement("p");
      hint.className = "t-caption";
      hint.textContent = "选中教材文字即可添加批注。";
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn btn--primary btn--sm";
      addBtn.textContent = `记本${unit}笔记`;
      addBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-note-dialog", {
            detail: {
              materialId: material.id,
              sectionIndex: material.selectedSectionIndex,
              quote: "",
              trigger: addBtn,
            },
          }),
        );
      });
      empty.append(createIcon("notebook-pen", { size: "xl", tone: "muted" }), p, hint, addBtn);
      scroll.append(empty);
      return;
    }

    const list = document.createElement("ol");
    list.className = "notes-list";

    for (const note of material.notes) {
      const li = document.createElement("li");
      li.className = "note-row";

      const head = document.createElement("div");
      head.className = "note-row__head";

      const locEl = document.createElement("span");
      locEl.textContent = `第 ${note.sectionIndex + 1} ${unit} · ${note.sectionTitle}`;

      const acts = document.createElement("div");
      acts.className = "note-row__actions";

      const jumpBtn = document.createElement("button");
      jumpBtn.type = "button";
      jumpBtn.className = "btn btn--link btn--xs";
      jumpBtn.textContent = "跳到原文";
      jumpBtn.addEventListener("click", () => {
        this.#locateQuoteInBook(material, note.sectionTitle, note.quote);
      });

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn--link btn--xs";
      editBtn.textContent = "编辑";
      editBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-note-dialog", {
            detail: {
              materialId: material.id,
              id: note.id,
              sectionIndex: note.sectionIndex,
              quote: note.quote,
              content: note.content,
              trigger: editBtn,
            },
          }),
        );
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn--tool btn--xs";
      delBtn.setAttribute("aria-label", "删除此条笔记");
      delBtn.append(createIcon("trash", { size: "xs" }));
      delBtn.addEventListener("click", () => {
        const removed = deleteNote(material.id, note.id);
        if (removed) {
          window.dispatchEvent(
            new CustomEvent("pl:toast", {
              detail: {
                message: "已删除一条笔记",
                tone: "neutral",
                undoLabel: "撤销",
                onUndo: () => restoreNote(material.id, removed),
              },
            }),
          );
        }
      });

      acts.append(jumpBtn, editBtn, delBtn);
      head.append(locEl, acts);
      li.append(head);

      if (note.quote) {
        const quote = document.createElement("blockquote");
        quote.className = "note-row__quote";
        quote.textContent = note.quote;
        li.append(quote);
      }

      const content = document.createElement("p");
      content.className = "note-row__content";
      content.textContent = note.content;
      li.append(content);

      list.append(li);
    }

    scroll.append(list);
  }
}

export function registerReaderView() {
  if (!customElements.get("pl-reader-view")) {
    customElements.define("pl-reader-view", PlReaderView);
  }
}
