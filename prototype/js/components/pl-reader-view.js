import { createIcon } from "../icons.js";
import { attachImeEnterGuard } from "../ime.js";
import { navigateTo } from "../router.js";
import {
  addAnnotation,
  cancelRetryQuestion,
  deleteNote,
  getMaterialById,
  getNoteDraftsForMaterial,
  getPracticeSummary,
  getState,
  restoreNote,
  selfEvaluateQuestion,
  setPdfDisplay,
  setReadingFontSize,
  setSectionIndex,
  startRetryQuestion,
  submitQuestion,
  subscribe,
  updateDraft,
} from "../store.js";
import { AI_QUIZ_PROMPT, buildAnswerPrompt } from "./pl-dialogs.js";

const TYPE_LABELS = {
  single_choice: "单选题",
  multiple_choice: "多选题",
  fill_blank: "填空题",
  short_answer: "简答题",
  essay: "论述题",
};

const DISPLAY_OPTIONS = [
  { mode: "original", short: "原版", label: "原版阅读", hint: "保留原图和排版，自由缩放", icon: "file-text" },
  { mode: "fit", short: "整页", label: "适合整页", hint: "整页显示，随窗口自动缩放", icon: "panel-left" },
  { mode: "text", short: "文字", label: "文字重排", hint: "可调字号，扫描页在本机识别", icon: "book" },
];

const EFFECT_OPTIONS = [
  { key: "slide", label: "平移", hint: "两页并排，一起移动" },
  { key: "cover", label: "覆盖", hint: "新页从侧面滑入，盖住当前页" },
  { key: "none", label: "无动画", hint: "直接切换到新页" },
];

const ZOOM_OPTIONS = [
  { key: "75%", label: "75%" },
  { key: "100%", label: "适宽" },
  { key: "150%", label: "150%" },
  { key: "200%", label: "200%" },
];

const FONT_OPTIONS = [
  { key: "sm", label: "小" },
  { key: "md", label: "标准" },
  { key: "lg", label: "大" },
  { key: "xl", label: "特大" },
];

const INITIAL_AREA = { left: 2000, top: 3000, right: 8000, bottom: 7000 };
const PAGE_UNITS = 10000;

function readCssPx(name) {
  const v = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(v) ? v : 0;
}

function compareChoices(selected, expected) {
  const selSet = new Set(selected || []);
  const expSet = new Set(expected || []);
  const missing = [...expSet].filter((k) => !selSet.has(k));
  const extra = [...selSet].filter((k) => !expSet.has(k));
  return { missing, extra };
}

class PlReaderView extends HTMLElement {
  #initialized = false;
  #abort = null;
  #unsubscribe = null;
  #root = null;
  #workspace = null;
  #readingPane = null;
  #barTitleText = null;
  #areaSelectBtn = null;
  #areaFullBtn = null;
  #areaHintEl = null;
  #pdfDispBtn = null;
  #pdfDispBtnLabel = null;
  #pdfDispPopover = null;
  #pdfDispOptBtns = new Map();
  #pdfDispChecks = new Map();
  #pdfEffectWrap = null;
  #pdfEffectBtns = new Map();
  #pdfEffectHint = null;
  #pdfNightRow = null;
  #pdfNightCheckbox = null;
  #sizeBtn = null;
  #sizeBtnLabel = null;
  #sizePopover = null;
  #sizePopoverTitle = null;
  #sizeSeg = null;
  #tocBtn = null;
  #tocPopover = null;
  #tocCount = null;
  #tocList = null;
  #readingScroll = null;
  #article = null;
  #selBar = null;
  #selHlBtn = null;
  #selUlBtn = null;
  #selNoteBtn = null;
  #noteBtn = null;
  #pagerNav = null;
  #pagerPrev = null;
  #pagerStatus = null;
  #pagerNext = null;
  #footerRightSlot = null;
  #expLeftBtn = null;
  #expRightBtn = null;
  #expRestoreBtn = null;
  #studyPane = null;
  #studyHeaderTitle = null;
  #studyHeaderAction = null;
  #studyScroll = null;
  #practiceFooter = null;
  #practiceFooterLabel = null;
  #practiceFooterNav = null;
  #practiceFooterPrev = null;
  #practiceFooterNext = null;
  #railPracticeBtn = null;
  #railNotesBtn = null;
  #mobPracticeBtn = null;
  #mobNotesBtn = null;
  #drawerDialog = null;
  #drawerSlot = null;
  #drawerPracticeBtn = null;
  #drawerNotesBtn = null;
  #drawerTrigger = null;
  #heading = null;
  #activeWordCountEl = null;
  #activeSectionIndex = -1;
  #activePdfOverlay = null;
  #activeAreaRect = null;
  #areaDragAnchor = null;
  #areaValue = null;
  #areaSelecting = false;

  #materialId = null;
  #activeTool = "practice"; // "practice" | "notes"
  #reviewingMistakes = false;
  #mistakeDetailNumber = null;
  #pendingReturnNumber = null;
  #collapsed = null; // null | "left" | "right"
  #beforeNotesCollapsed = null;
  #activeQuestionNumber = null;
  #locatedQuote = "";
  #selectedText = "";
  #selectedRange = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildShell();
      this.#initialized = true;
    }

    this.#bindEvents(signal);

    this.#unsubscribe = subscribe((state, meta = {}) => {
      if (this.#root.hidden || !this.#materialId) {
        return;
      }
      if (meta.reason === "backup" || meta.reason === "storage") {
        return;
      }
      if (meta.reason === "draft") {
        this.#syncActiveDraftHint();
        return;
      }
      if (meta.reason === "pdf-display") {
        const mat = getMaterialById(this.#materialId);
        if (mat) {
          this.#syncToolbar(mat, state);
          this.#syncArticle(mat, state, 0);
        }
        return;
      }
      if (meta.reason === "reading-font") {
        const mat = getMaterialById(this.#materialId);
        if (mat) {
          this.#syncSizeMenu(mat, state);
          if (this.#article.classList.contains("t-prose")) {
            this.#article.dataset.fontSize = state.readingFontSize;
          }
        }
        return;
      }
      if (meta.reason === "note-draft") {
        if (this.#activeTool === "notes") {
          const mat = getMaterialById(this.#materialId);
          if (mat) {
            this.#syncStudyPane(mat);
          }
        }
        return;
      }
      this.#sync();
    });
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
    this.#unsubscribe?.();
    this.#unsubscribe = null;
  }

  getScrollContainer() {
    return this.#readingScroll;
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
      this.#beforeNotesCollapsed = null;
      this.#locatedQuote = "";
      this.#selectedText = "";
      this.#selectedRange = null;
      this.#pendingReturnNumber = null;
      this.#activeQuestionNumber = null;
      this.#mistakeDetailNumber = null;
      this.#areaSelecting = false;
      this.#areaValue = null;
      this.#activeSectionIndex = material.selectedSectionIndex;
    }

    this.#root.hidden = false;
    this.#sync();
    if (shouldFocusHeading && this.#heading) {
      this.#heading.focus({ preventScroll: true });
    }
  }

  hide() {
    if (this.#drawerDialog?.open) {
      this.#drawerDialog.close();
    }
    if (this.#root) {
      this.#root.hidden = true;
    }
  }

  #buildShell() {
    this.#root = document.createElement("div");
    this.#root.className = "view-reader";
    this.#root.hidden = true;

    const shell = document.createElement("div");
    shell.className = "reader-shell";

    this.#workspace = document.createElement("div");
    this.#workspace.className = "reader-workspace";

    // === 左侧阅读栏（持久外壳） ===
    this.#readingPane = document.createElement("section");
    this.#readingPane.id = "reading-pane";
    this.#readingPane.className = "reading-pane";
    this.#readingPane.setAttribute("aria-label", "教材阅读");

    const bar = document.createElement("header");
    bar.className = "reading-pane__bar";

    const titleWrap = document.createElement("div");
    titleWrap.className = "reading-pane__title";
    this.#barTitleText = document.createElement("span");
    this.#barTitleText.className = "reading-pane__title-text";
    titleWrap.append(createIcon("book", { size: "sm", tone: "muted" }), this.#barTitleText);

    const barGroup = document.createElement("div");
    barGroup.className = "reading-pane__bar-group";

    // PDF 框选摘录按钮
    this.#areaSelectBtn = document.createElement("button");
    this.#areaSelectBtn.type = "button";
    this.#areaSelectBtn.className = "btn btn--tool btn--sm";
    this.#areaSelectBtn.textContent = "框选";
    this.#areaSelectBtn.setAttribute("aria-pressed", "false");
    this.#areaSelectBtn.hidden = true;

    this.#areaFullBtn = document.createElement("button");
    this.#areaFullBtn.type = "button";
    this.#areaFullBtn.className = "btn btn--tool btn--sm";
    this.#areaFullBtn.textContent = "整页";
    this.#areaFullBtn.hidden = true;

    // 持久 PDF 显示方式 Popover
    const dispId = "reader-pdf-display-popover";
    this.#pdfDispBtn = document.createElement("button");
    this.#pdfDispBtn.type = "button";
    this.#pdfDispBtn.className = "btn btn--tool btn--sm pdf-display-anchor-btn";
    this.#pdfDispBtn.setAttribute("popovertarget", dispId);
    this.#pdfDispBtn.setAttribute("aria-label", "PDF 显示方式");
    this.#pdfDispBtnLabel = document.createElement("span");
    this.#pdfDispBtn.append(this.#pdfDispBtnLabel, createIcon("chevron-down", { size: "xs" }));
    this.#pdfDispBtn.hidden = true;

    this.#pdfDispPopover = document.createElement("div");
    this.#pdfDispPopover.id = dispId;
    this.#pdfDispPopover.setAttribute("popover", "auto");
    this.#pdfDispPopover.className = "popover-panel popover-panel--pdf-display";
    const dispLabel = document.createElement("p");
    dispLabel.className = "popover-label";
    dispLabel.textContent = "显示方式";
    this.#pdfDispPopover.append(dispLabel);

    for (const opt of DISPLAY_OPTIONS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "display-option";
      b.setAttribute("aria-pressed", "false");
      const txt = document.createElement("span");
      txt.className = "display-option__text";
      txt.append(
        Object.assign(document.createElement("span"), { className: "display-option__label", textContent: opt.label }),
        Object.assign(document.createElement("span"), { className: "display-option__hint", textContent: opt.hint }),
      );
      const checkIcon = createIcon("check", { size: "xs" });
      checkIcon.hidden = true;
      b.append(createIcon(opt.icon, { size: "sm" }), txt, checkIcon);
      b.addEventListener("click", () => {
        setPdfDisplay({ pdfMode: opt.mode });
        this.#pdfDispPopover.hidePopover?.();
      });
      this.#pdfDispOptBtns.set(opt.mode, b);
      this.#pdfDispChecks.set(opt.mode, checkIcon);
      this.#pdfDispPopover.append(b);
    }

    this.#pdfEffectWrap = document.createElement("div");
    this.#pdfEffectWrap.className = "pdf-effect-section";
    const effLabel = document.createElement("p");
    effLabel.className = "popover-label";
    effLabel.textContent = "翻页效果";
    const effSeg = document.createElement("div");
    effSeg.className = "demo-segment";
    effSeg.setAttribute("role", "group");
    effSeg.setAttribute("aria-label", "翻页效果");
    for (const e of EFFECT_OPTIONS) {
      const eb = document.createElement("button");
      eb.type = "button";
      eb.className = "demo-segment__btn";
      eb.setAttribute("aria-pressed", "false");
      eb.textContent = e.label;
      eb.addEventListener("click", () => setPdfDisplay({ pdfEffect: e.key }));
      this.#pdfEffectBtns.set(e.key, eb);
      effSeg.append(eb);
    }
    this.#pdfEffectHint = document.createElement("p");
    this.#pdfEffectHint.className = "t-caption";
    this.#pdfEffectWrap.append(effLabel, effSeg, this.#pdfEffectHint);
    this.#pdfDispPopover.append(this.#pdfEffectWrap);

    this.#pdfNightRow = document.createElement("label");
    this.#pdfNightRow.className = "pdf-night-row";
    this.#pdfNightCheckbox = document.createElement("input");
    this.#pdfNightCheckbox.type = "checkbox";
    this.#pdfNightCheckbox.addEventListener("change", () =>
      setPdfDisplay({ pdfNight: this.#pdfNightCheckbox.checked }),
    );
    this.#pdfNightRow.append(
      createIcon("moon", { size: "sm" }),
      Object.assign(document.createElement("span"), { textContent: "夜间纸张" }),
      this.#pdfNightCheckbox,
    );
    this.#pdfDispPopover.append(this.#pdfNightRow);

    // 持久字号 / PDF 缩放 Popover
    const sizeId = "reader-size-popover";
    this.#sizeBtn = document.createElement("button");
    this.#sizeBtn.type = "button";
    this.#sizeBtn.className = "btn btn--tool btn--sm size-anchor-btn";
    this.#sizeBtn.setAttribute("popovertarget", sizeId);
    this.#sizeBtnLabel = document.createElement("span");
    this.#sizeBtnLabel.className = "t-aa-label";
    this.#sizeBtnLabel.textContent = "Aa";
    this.#sizeBtn.append(this.#sizeBtnLabel);

    this.#sizePopover = document.createElement("div");
    this.#sizePopover.id = sizeId;
    this.#sizePopover.setAttribute("popover", "auto");
    this.#sizePopover.className = "popover-panel popover-panel--size";
    this.#sizePopoverTitle = document.createElement("p");
    this.#sizePopoverTitle.className = "popover-label";
    this.#sizeSeg = document.createElement("div");
    this.#sizeSeg.className = "demo-segment";
    this.#sizeSeg.setAttribute("role", "group");
    this.#sizePopover.append(this.#sizePopoverTitle, this.#sizeSeg);

    // 持久目录 Popover
    const tocId = "reader-toc-popover";
    this.#tocBtn = document.createElement("button");
    this.#tocBtn.type = "button";
    this.#tocBtn.className = "btn btn--tool btn--sm toc-anchor-btn";
    this.#tocBtn.setAttribute("popovertarget", tocId);
    this.#tocBtn.textContent = "目录";

    this.#tocPopover = document.createElement("nav");
    this.#tocPopover.id = tocId;
    this.#tocPopover.setAttribute("popover", "auto");
    this.#tocPopover.className = "popover-panel popover-panel--toc";
    const tocHead = document.createElement("div");
    tocHead.className = "toc-header";
    this.#tocCount = document.createElement("span");
    this.#tocCount.className = "toc-header__count";
    tocHead.append(Object.assign(document.createElement("span"), { textContent: "目录导航" }), this.#tocCount);
    this.#tocList = document.createElement("ol");
    this.#tocList.className = "toc-list";
    this.#tocPopover.append(tocHead, this.#tocList);

    this.#areaHintEl = document.createElement("p");
    this.#areaHintEl.className = "pdf-area-hint";
    this.#areaHintEl.textContent = "拖动框选图片或识别文字。方向键移动，Shift + 方向键调整大小，回车确认。";
    this.#areaHintEl.hidden = true;

    barGroup.append(
      this.#areaSelectBtn,
      this.#areaFullBtn,
      this.#pdfDispBtn,
      this.#pdfDispPopover,
      this.#sizeBtn,
      this.#sizePopover,
      this.#tocBtn,
      this.#tocPopover,
    );
    bar.append(titleWrap, barGroup, this.#areaHintEl);

    // 正文滚动容器 + 持久划词浮动条
    this.#readingScroll = document.createElement("div");
    this.#readingScroll.className = "reading-pane__scroll";
    this.#readingScroll.dataset.role = "reading-scroll";

    this.#article = document.createElement("article");
    this.#article.dataset.role = "reading-article";

    this.#selBar = document.createElement("fieldset");
    this.#selBar.className = "selection-popover";
    this.#selBar.setAttribute("aria-label", "阅读标注");
    this.#selBar.hidden = true;

    this.#selHlBtn = document.createElement("button");
    this.#selHlBtn.type = "button";
    this.#selHlBtn.className = "selection-popover__btn";
    this.#selUlBtn = document.createElement("button");
    this.#selUlBtn.type = "button";
    this.#selUlBtn.className = "selection-popover__btn";
    this.#selNoteBtn = document.createElement("button");
    this.#selNoteBtn.type = "button";
    this.#selNoteBtn.className = "selection-popover__btn";
    this.#selBar.append(this.#selHlBtn, this.#selUlBtn, this.#selNoteBtn);

    this.#readingScroll.append(this.#article, this.#selBar);

    // 底栏
    const footer = document.createElement("footer");
    footer.className = "reading-pane__footer";
    const footerLeft = document.createElement("div");
    footerLeft.className = "reading-pane__footer-left";
    this.#noteBtn = document.createElement("button");
    this.#noteBtn.type = "button";
    this.#noteBtn.className = "btn btn--tool btn--sm";
    this.#noteBtn.append(createIcon("pencil-line", { size: "xs" }), "记笔记");
    footerLeft.append(this.#noteBtn);

    this.#pagerNav = document.createElement("nav");
    this.#pagerNav.className = "pager";
    this.#pagerPrev = document.createElement("button");
    this.#pagerPrev.type = "button";
    this.#pagerPrev.className = "btn btn--secondary btn--circle";
    this.#pagerPrev.append(createIcon("chevron-left", { size: "xs" }));
    this.#pagerStatus = document.createElement("span");
    this.#pagerStatus.className = "pager__status";
    this.#pagerNext = document.createElement("button");
    this.#pagerNext.type = "button";
    this.#pagerNext.className = "btn btn--secondary btn--circle";
    this.#pagerNext.append(createIcon("chevron-right", { size: "xs" }));
    this.#pagerNav.append(this.#pagerPrev, this.#pagerStatus, this.#pagerNext);

    this.#footerRightSlot = document.createElement("div");
    this.#footerRightSlot.className = "reading-pane__footer-right";
    footer.append(footerLeft, this.#pagerNav, this.#footerRightSlot);

    this.#readingPane.append(bar, this.#readingScroll, footer);

    // === 持久分栏显隐胶囊 ===
    const expSlot = document.createElement("div");
    expSlot.className = "expander-slot";
    const capsule = document.createElement("div");
    capsule.className = "expander";
    capsule.setAttribute("role", "group");
    capsule.setAttribute("aria-label", "分栏显隐控件");

    this.#expLeftBtn = document.createElement("button");
    this.#expLeftBtn.type = "button";
    this.#expLeftBtn.className = "expander__btn";
    this.#expLeftBtn.setAttribute("aria-label", "向左收起教材栏");
    this.#expLeftBtn.setAttribute("aria-controls", "reading-pane");
    this.#expLeftBtn.append(createIcon("chevron-left", { size: "xs" }));

    this.#expRightBtn = document.createElement("button");
    this.#expRightBtn.type = "button";
    this.#expRightBtn.className = "expander__btn";
    this.#expRightBtn.setAttribute("aria-label", "向右收起练习栏");
    this.#expRightBtn.setAttribute("aria-controls", "study-pane");
    this.#expRightBtn.append(createIcon("chevron-right", { size: "xs" }));

    this.#expRestoreBtn = document.createElement("button");
    this.#expRestoreBtn.type = "button";
    this.#expRestoreBtn.className = "expander__btn";
    this.#expRestoreBtn.hidden = true;

    capsule.append(this.#expLeftBtn, this.#expRightBtn, this.#expRestoreBtn);
    expSlot.append(capsule);

    // === 持久学习面板（桌面常驻右侧 / 窄屏移入原生 <dialog> 抽屉） ===
    this.#studyPane = document.createElement("aside");
    this.#studyPane.id = "study-pane";
    this.#studyPane.className = "study-pane";

    const studyHeader = document.createElement("header");
    studyHeader.className = "study-pane__header";
    this.#studyHeaderTitle = document.createElement("h2");
    this.#studyHeaderTitle.className = "study-pane__title";
    this.#studyHeaderAction = document.createElement("div");
    studyHeader.append(this.#studyHeaderTitle, this.#studyHeaderAction);

    this.#studyScroll = document.createElement("div");
    this.#studyScroll.className = "study-pane__scroll";

    this.#practiceFooter = document.createElement("footer");
    this.#practiceFooter.className = "practice-footer";
    this.#practiceFooterLabel = document.createElement("span");
    this.#practiceFooterLabel.className = "t-num";
    this.#practiceFooterLabel.setAttribute("role", "status");
    this.#practiceFooterNav = document.createElement("nav");
    this.#practiceFooterNav.className = "practice-footer__nav";
    const switchLbl = document.createElement("span");
    switchLbl.className = "practice-footer__label";
    switchLbl.setAttribute("aria-hidden", "true");
    switchLbl.textContent = "切换章节";
    this.#practiceFooterPrev = document.createElement("button");
    this.#practiceFooterPrev.type = "button";
    this.#practiceFooterPrev.className = "btn btn--tool btn--circle";
    this.#practiceFooterPrev.append(createIcon("chevron-left", { size: "xs" }));
    this.#practiceFooterNext = document.createElement("button");
    this.#practiceFooterNext.type = "button";
    this.#practiceFooterNext.className = "btn btn--tool btn--circle";
    this.#practiceFooterNext.append(createIcon("chevron-right", { size: "xs" }));
    this.#practiceFooterNav.append(switchLbl, this.#practiceFooterPrev, this.#practiceFooterNext);
    this.#practiceFooter.append(this.#practiceFooterLabel, this.#practiceFooterNav);

    this.#studyPane.append(studyHeader, this.#studyScroll, this.#practiceFooter);

    this.#workspace.append(this.#readingPane, expSlot, this.#studyPane);

    // === 持久右侧竖排工具栏 ===
    const rail = document.createElement("nav");
    rail.className = "study-rail";
    rail.setAttribute("aria-label", "学习工具");

    this.#railPracticeBtn = document.createElement("button");
    this.#railPracticeBtn.type = "button";
    this.#railPracticeBtn.className = "study-rail__btn";
    this.#railPracticeBtn.setAttribute("aria-controls", "study-pane");
    this.#railPracticeBtn.append(createIcon("square-check", { size: "sm" }), "练习");

    this.#railNotesBtn = document.createElement("button");
    this.#railNotesBtn.type = "button";
    this.#railNotesBtn.className = "study-rail__btn";
    this.#railNotesBtn.setAttribute("aria-controls", "study-pane");
    this.#railNotesBtn.append(createIcon("pencil-line", { size: "sm" }), "笔记");

    rail.append(this.#railPracticeBtn, this.#railNotesBtn);
    shell.append(this.#workspace, rail);

    // === 持久窄屏底栏 ===
    const mobBar = document.createElement("nav");
    mobBar.className = "mobile-study-bar";
    mobBar.setAttribute("aria-label", "学习工具");
    this.#mobPracticeBtn = document.createElement("button");
    this.#mobPracticeBtn.type = "button";
    this.#mobPracticeBtn.className = "btn btn--tool btn--sm";
    this.#mobPracticeBtn.append(createIcon("square-check", { size: "sm" }), "练习");
    this.#mobNotesBtn = document.createElement("button");
    this.#mobNotesBtn.type = "button";
    this.#mobNotesBtn.className = "btn btn--tool btn--sm";
    this.#mobNotesBtn.append(createIcon("pencil-line", { size: "sm" }), "笔记");
    mobBar.append(this.#mobPracticeBtn, this.#mobNotesBtn);

    // === 持久窄屏原生 <dialog closedby="any"> 侧滑抽屉 ===
    this.#drawerDialog = document.createElement("dialog");
    this.#drawerDialog.className = "drawer-dialog";
    this.#drawerDialog.setAttribute("closedby", "any");
    this.#drawerDialog.setAttribute("aria-label", "学习工具抽屉");

    const drawerBar = document.createElement("div");
    drawerBar.className = "study-drawer-bar";
    const seg = document.createElement("div");
    seg.className = "demo-segment";
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", "学习工具切换");
    this.#drawerPracticeBtn = document.createElement("button");
    this.#drawerPracticeBtn.type = "button";
    this.#drawerPracticeBtn.className = "demo-segment__btn";
    this.#drawerPracticeBtn.textContent = "练习";
    this.#drawerNotesBtn = document.createElement("button");
    this.#drawerNotesBtn.type = "button";
    this.#drawerNotesBtn.className = "demo-segment__btn";
    this.#drawerNotesBtn.textContent = "笔记";
    seg.append(this.#drawerPracticeBtn, this.#drawerNotesBtn);
    const drawerClose = document.createElement("button");
    drawerClose.type = "button";
    drawerClose.className = "btn btn--tool btn--circle";
    drawerClose.setAttribute("aria-label", "关闭学习工具抽屉");
    drawerClose.append(createIcon("close", { size: "sm" }));
    drawerClose.addEventListener("click", () => this.#drawerDialog.close());
    drawerBar.append(seg, drawerClose);

    this.#drawerSlot = document.createElement("div");
    this.#drawerSlot.className = "view-reader";
    this.#drawerDialog.append(drawerBar, this.#drawerSlot);

    this.#root.append(shell, mobBar, this.#drawerDialog);
    this.replaceChildren(this.#root);
  }

  #bindEvents(signal) {
    // 框选按钮
    this.#areaSelectBtn.addEventListener(
      "click",
      () => {
        window.getSelection()?.removeAllRanges();
        this.#clearSelection();
        this.#areaSelecting = !this.#areaSelecting;
        this.#areaValue = this.#areaSelecting ? { ...INITIAL_AREA } : null;
        const mat = getMaterialById(this.#materialId);
        if (mat) {
          this.#syncToolbar(mat, getState());
          this.#syncPdfAreaLayer(mat);
        }
      },
      { signal },
    );

    this.#areaFullBtn.addEventListener(
      "click",
      () => {
        const mat = getMaterialById(this.#materialId);
        if (!mat) {
          return;
        }
        this.#areaSelecting = false;
        this.#areaValue = null;
        this.#syncToolbar(mat, getState());
        this.#syncPdfAreaLayer(mat);
        window.dispatchEvent(
          new CustomEvent("pl:open-note-dialog", {
            detail: {
              materialId: mat.id,
              sectionIndex: mat.selectedSectionIndex,
              area: { left: 0, top: 0, right: PAGE_UNITS, bottom: PAGE_UNITS },
              trigger: this.#areaSelectBtn,
            },
          }),
        );
      },
      { signal },
    );

    // 划词条按钮
    this.#selHlBtn.addEventListener(
      "click",
      () => {
        const mat = getMaterialById(this.#materialId);
        if (!mat || !this.#selectedText) {
          return;
        }
        const added = addAnnotation(mat.id, mat.selectedSectionIndex, this.#selectedText, "highlight");
        this.#clearSelection(true);
        window.dispatchEvent(
          new CustomEvent("pl:toast", {
            detail: { message: added ? "已添加高亮标注" : "已取消高亮标注", tone: "success" },
          }),
        );
      },
      { signal },
    );
    this.#selUlBtn.addEventListener(
      "click",
      () => {
        const mat = getMaterialById(this.#materialId);
        if (!mat || !this.#selectedText) {
          return;
        }
        const added = addAnnotation(mat.id, mat.selectedSectionIndex, this.#selectedText, "underline");
        this.#clearSelection(true);
        window.dispatchEvent(
          new CustomEvent("pl:toast", {
            detail: { message: added ? "已添加下划线标注" : "已取消下划线标注", tone: "success" },
          }),
        );
      },
      { signal },
    );
    this.#selNoteBtn.addEventListener(
      "click",
      () => {
        const mat = getMaterialById(this.#materialId);
        if (!mat || !this.#selectedText) {
          return;
        }
        const quote = this.#selectedText;
        const existing = mat.notes.find(
          (n) => n.sectionIndex === mat.selectedSectionIndex && n.quote === quote,
        );
        this.#clearSelection(true);
        window.dispatchEvent(
          new CustomEvent("pl:open-note-dialog", {
            detail: {
              materialId: mat.id,
              id: existing?.id,
              sectionIndex: mat.selectedSectionIndex,
              quote,
              content: existing?.content || "",
              trigger: this.#noteBtn,
            },
          }),
        );
      },
      { signal },
    );

    // 底栏记笔记 & 翻页
    this.#noteBtn.addEventListener(
      "click",
      () => {
        const mat = getMaterialById(this.#materialId);
        if (!mat) {
          return;
        }
        window.dispatchEvent(
          new CustomEvent("pl:open-note-dialog", {
            detail: {
              materialId: mat.id,
              sectionIndex: mat.selectedSectionIndex,
              quote: this.#selectedText,
              trigger: this.#noteBtn,
            },
          }),
        );
      },
      { signal },
    );

    this.#pagerPrev.addEventListener(
      "click",
      () => {
        const mat = getMaterialById(this.#materialId);
        if (mat && mat.selectedSectionIndex > 0) {
          this.#locatedQuote = "";
          setSectionIndex(mat.id, mat.selectedSectionIndex - 1);
        }
      },
      { signal },
    );

    this.#pagerNext.addEventListener(
      "click",
      () => {
        const mat = getMaterialById(this.#materialId);
        if (mat && mat.selectedSectionIndex < mat.sections.length - 1) {
          this.#locatedQuote = "";
          setSectionIndex(mat.id, mat.selectedSectionIndex + 1);
        }
      },
      { signal },
    );

    // 分栏显隐胶囊
    this.#expLeftBtn.addEventListener(
      "click",
      () => {
        this.#collapsed = "left";
        this.#syncLayoutControls();
      },
      { signal },
    );
    this.#expRightBtn.addEventListener(
      "click",
      () => {
        this.#collapsed = "right";
        this.#syncLayoutControls();
      },
      { signal },
    );
    this.#expRestoreBtn.addEventListener(
      "click",
      () => {
        this.#collapsed = null;
        this.#syncLayoutControls();
      },
      { signal },
    );

    // 右侧工具栏
    this.#railPracticeBtn.addEventListener("click", () => this.#toggleTool("practice"), { signal });
    this.#railNotesBtn.addEventListener("click", () => this.#toggleTool("notes"), { signal });
    const railKeyHandler = (event) => {
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const nextTool = this.#activeTool === "practice" ? "notes" : "practice";
        this.#toggleTool(nextTool);
        (nextTool === "practice" ? this.#railPracticeBtn : this.#railNotesBtn).focus({
          preventScroll: true,
        });
      }
    };
    this.#railPracticeBtn.addEventListener("keydown", railKeyHandler, { signal });
    this.#railNotesBtn.addEventListener("keydown", railKeyHandler, { signal });

    // 窄屏底栏与原生 <dialog> 抽屉
    const openDrawer = (tool, trigger) => {
      this.#activeTool = tool;
      this.#drawerTrigger = trigger;
      this.#drawerSlot.append(this.#studyPane);
      this.#syncDrawerTabs();
      const mat = getMaterialById(this.#materialId);
      if (mat) {
        this.#syncStudyPane(mat);
      }
      if (!this.#drawerDialog.open) {
        this.#drawerDialog.showModal();
      }
    };
    this.#mobPracticeBtn.addEventListener("click", () => openDrawer("practice", this.#mobPracticeBtn), { signal });
    this.#mobNotesBtn.addEventListener("click", () => openDrawer("notes", this.#mobNotesBtn), { signal });
    this.#drawerPracticeBtn.addEventListener(
      "click",
      () => {
        this.#activeTool = "practice";
        this.#syncDrawerTabs();
        const mat = getMaterialById(this.#materialId);
        if (mat) {
          this.#syncStudyPane(mat);
        }
      },
      { signal },
    );
    this.#drawerNotesBtn.addEventListener(
      "click",
      () => {
        this.#activeTool = "notes";
        this.#syncDrawerTabs();
        const mat = getMaterialById(this.#materialId);
        if (mat) {
          this.#syncStudyPane(mat);
        }
      },
      { signal },
    );
    this.#drawerDialog.addEventListener(
      "close",
      () => {
        this.#workspace.append(this.#studyPane);
        if (this.#drawerTrigger?.isConnected) {
          this.#drawerTrigger.focus({ preventScroll: true });
        }
        this.#drawerTrigger = null;
        this.#syncLayoutControls();
      },
      { signal },
    );

    // 练习底栏章节切换
    this.#practiceFooterPrev.addEventListener("click", () => this.#stepPracticeSection(-1), { signal });
    this.#practiceFooterNext.addEventListener("click", () => this.#stepPracticeSection(1), { signal });

    // 划词监听与滚动重定位、外部点击收起
    document.addEventListener(
      "selectionchange",
      () => {
        if (this.#root.hidden || this.#areaSelecting) {
          return;
        }
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) {
          return;
        }
        const range = sel.getRangeAt(0);
        if (this.#article.contains(range.commonAncestorContainer)) {
          const text = sel.toString().trim();
          if (text.length >= 2 && text.length <= 160) {
            this.#selectedText = text;
            this.#selectedRange = range.cloneRange();
            this.#positionSelectionBar();
          }
        }
      },
      { signal },
    );

    this.#readingScroll.addEventListener(
      "scroll",
      () => {
        if (this.#selectedRange) {
          this.#positionSelectionBar();
        }
      },
      { signal },
    );

    document.addEventListener(
      "pointerdown",
      (event) => {
        if (this.#root.hidden || !this.#selectedText) {
          return;
        }
        if (event.target instanceof Node && !this.#readingScroll.contains(event.target)) {
          this.#clearSelection(true);
        }
      },
      { signal },
    );

    window.addEventListener(
      "keydown",
      (event) => {
        if (this.#root.hidden || event.key !== "Escape" || event.defaultPrevented || event.isComposing) {
          return;
        }
        if (document.querySelector("dialog[open]") || document.querySelector(":popover-open")) {
          return;
        }
        if (this.#selectedText) {
          this.#clearSelection(true);
          return;
        }
        if (this.#areaSelecting) {
          this.#areaSelecting = false;
          this.#areaValue = null;
          const mat = getMaterialById(this.#materialId);
          if (mat) {
            this.#syncToolbar(mat, getState());
            this.#syncPdfAreaLayer(mat);
          }
        }
      },
      { signal },
    );
  }

  #clearSelection(clearNative = false) {
    this.#selectedText = "";
    this.#selectedRange = null;
    this.#selBar.hidden = true;
    if (clearNative) {
      window.getSelection()?.removeAllRanges();
    }
  }

  #positionSelectionBar() {
    const mat = getMaterialById(this.#materialId);
    if (!mat || !this.#selectedRange || !this.#selectedText) {
      this.#selBar.hidden = true;
      return;
    }
    const existingHl = mat.highlights.some(
      (h) => h.sectionIndex === mat.selectedSectionIndex && h.quote === this.#selectedText && h.style === "highlight",
    );
    const existingUl = mat.highlights.some(
      (h) => h.sectionIndex === mat.selectedSectionIndex && h.quote === this.#selectedText && h.style === "underline",
    );
    const existingNote = mat.notes.some(
      (n) => n.sectionIndex === mat.selectedSectionIndex && n.quote === this.#selectedText,
    );
    this.#selHlBtn.textContent = existingHl ? "取消高亮" : "高亮";
    this.#selUlBtn.textContent = existingUl ? "取消下划线" : "下划线";
    this.#selNoteBtn.textContent = existingNote ? "编辑笔记" : "记笔记";

    this.#selBar.hidden = false;
    const rect = this.#selectedRange.getBoundingClientRect();
    const scrollRect = this.#readingScroll.getBoundingClientRect();
    if (
      rect.width === 0 ||
      rect.bottom < scrollRect.top ||
      rect.top > scrollRect.bottom
    ) {
      this.#selBar.hidden = true;
      return;
    }
    const pad = readCssPx("--space-2");
    const minEdge = readCssPx("--space-1");
    const barW = this.#selBar.offsetWidth;
    const barH = this.#selBar.offsetHeight;
    const center = rect.left - scrollRect.left + this.#readingScroll.scrollLeft + rect.width / 2;
    const x = Math.max(
      minEdge,
      Math.min(center - barW / 2, this.#readingScroll.clientWidth - barW - minEdge),
    );
    const relTop = rect.top - scrollRect.top + this.#readingScroll.scrollTop;
    const relBottom = rect.bottom - scrollRect.top + this.#readingScroll.scrollTop;
    const above = relTop - barH - pad;
    const y = above >= this.#readingScroll.scrollTop + minEdge ? above : relBottom + pad;
    this.#selBar.style.setProperty("--_sel-x", `${Math.round(x)}px`);
    this.#selBar.style.setProperty("--_sel-y", `${Math.round(y)}px`);
  }

  #toggleTool(tool) {
    if (this.#collapsed !== "right" && this.#activeTool === tool) {
      if (tool === "notes") {
        this.#activeTool = "practice";
        this.#collapsed = this.#beforeNotesCollapsed;
        this.#beforeNotesCollapsed = null;
      } else {
        this.#collapsed = "right";
      }
    } else {
      if (tool === "notes" && this.#activeTool !== "notes") {
        this.#beforeNotesCollapsed = this.#collapsed;
      }
      this.#activeTool = tool;
      if (tool === "practice") {
        this.#reviewingMistakes = false;
        this.#mistakeDetailNumber = null;
      }
      if (this.#collapsed === "right") {
        this.#collapsed = null;
      }
    }
    this.#syncLayoutControls();
    const mat = getMaterialById(this.#materialId);
    if (mat) {
      this.#syncStudyPane(mat);
    }
  }

  #stepPracticeSection(delta) {
    const mat = getMaterialById(this.#materialId);
    if (!mat || !mat.questions.length) {
      return;
    }
    const uniqueSecs = [...new Set(mat.questions.map((q) => q.section))];
    const curSec = mat.sections[mat.selectedSectionIndex]?.title;
    const curIdx = uniqueSecs.indexOf(curSec);
    const targetIdx = curIdx === -1 ? (delta > 0 ? 0 : uniqueSecs.length - 1) : curIdx + delta;
    if (targetIdx < 0 || targetIdx >= uniqueSecs.length) {
      return;
    }
    const targetSec = uniqueSecs[targetIdx];
    const firstQ = mat.questions.find((q) => q.section === targetSec);
    if (firstQ) {
      this.#activeQuestionNumber = firstQ.number;
    }
    const matIdx = mat.sections.findIndex((s) => s.title === targetSec);
    if (matIdx >= 0) {
      setSectionIndex(mat.id, matIdx);
    } else {
      this.#syncStudyPane(mat);
    }
  }

  #getSectionPool(material) {
    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    return material.questions.filter((q) => q.section === section.title);
  }

  #getActiveQuestion(material) {
    const pool = this.#getSectionPool(material);
    if (pool.length === 0) {
      return null;
    }
    const found = pool.find((q) => q.number === this.#activeQuestionNumber);
    if (found) {
      return found;
    }
    this.#activeQuestionNumber = pool[0].number;
    return pool[0];
  }

  #locateQuoteInBook(material, sectionTitle, quote, returnQuestionNumber = null) {
    const targetIdx = material.sections.findIndex((s) => s.title === sectionTitle);
    this.#locatedQuote = quote || "";
    this.#pendingReturnNumber = returnQuestionNumber;
    if (this.#collapsed === "left") {
      this.#collapsed = null;
    }
    if (this.#drawerDialog.open) {
      this.#drawerDialog.close();
    }
    if (targetIdx >= 0 && targetIdx !== material.selectedSectionIndex) {
      setSectionIndex(material.id, targetIdx);
    } else {
      this.#sync();
    }
    window.requestAnimationFrame(() => {
      const el = this.#article.querySelector('[data-located="true"]');
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  #sync() {
    const mat = getMaterialById(this.#materialId);
    if (!mat) {
      navigateTo("/library");
      return;
    }
    const state = getState();
    const direction =
      this.#activeSectionIndex >= 0 && mat.selectedSectionIndex !== this.#activeSectionIndex
        ? mat.selectedSectionIndex > this.#activeSectionIndex
          ? 1
          : -1
        : 0;
    this.#activeSectionIndex = mat.selectedSectionIndex;

    this.#syncLayoutControls();
    this.#syncToolbar(mat, state);
    this.#syncArticle(mat, state, direction);
    this.#syncFooter(mat);
    this.#syncStudyPane(mat);
  }

  #syncLayoutControls() {
    if (this.#collapsed) {
      this.#workspace.dataset.collapsed = this.#collapsed;
    } else {
      delete this.#workspace.dataset.collapsed;
    }

    const centered = this.#collapsed === null;
    this.#expLeftBtn.hidden = !centered;
    this.#expRightBtn.hidden = !centered;
    this.#expRestoreBtn.hidden = centered;
    if (!centered) {
      const isLeft = this.#collapsed === "left";
      this.#expRestoreBtn.setAttribute("aria-label", isLeft ? "向右恢复双栏" : "向左恢复双栏");
      this.#expRestoreBtn.setAttribute("aria-controls", isLeft ? "reading-pane" : "study-pane");
      this.#expRestoreBtn.replaceChildren(
        createIcon(isLeft ? "chevron-right" : "chevron-left", { size: "sm" }),
      );
    }

    const pracActive = this.#collapsed !== "right" && this.#activeTool === "practice";
    const notesActive = this.#collapsed !== "right" && this.#activeTool === "notes";
    this.#railPracticeBtn.setAttribute("aria-pressed", String(pracActive));
    this.#railPracticeBtn.setAttribute("aria-expanded", String(pracActive));
    this.#railNotesBtn.setAttribute("aria-pressed", String(notesActive));
    this.#railNotesBtn.setAttribute("aria-expanded", String(notesActive));

    this.#mobPracticeBtn.setAttribute("aria-expanded", String(this.#drawerDialog.open && this.#activeTool === "practice"));
    this.#mobNotesBtn.setAttribute("aria-expanded", String(this.#drawerDialog.open && this.#activeTool === "notes"));
    this.#syncDrawerTabs();
  }

  #syncDrawerTabs() {
    this.#drawerPracticeBtn.setAttribute("aria-pressed", String(this.#activeTool === "practice"));
    this.#drawerNotesBtn.setAttribute("aria-pressed", String(this.#activeTool === "notes"));
  }

  #syncToolbar(material, state) {
    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    const isPdf = material.format === "PDF";
    const unit = isPdf ? "页" : "节";
    this.#barTitleText.textContent = section.title;

    const showAreaTool = isPdf && state.pdfMode !== "text";
    this.#areaSelectBtn.hidden = !showAreaTool;
    this.#areaSelectBtn.setAttribute("aria-pressed", String(this.#areaSelecting));
    this.#areaSelectBtn.textContent = this.#areaSelecting ? "取消" : "框选";
    this.#areaFullBtn.hidden = !(showAreaTool && this.#areaSelecting);
    this.#areaHintEl.hidden = !(showAreaTool && this.#areaSelecting);

    this.#pdfDispBtn.hidden = !isPdf;
    if (isPdf) {
      const curDisp = DISPLAY_OPTIONS.find((o) => o.mode === state.pdfMode) || DISPLAY_OPTIONS[0];
      this.#pdfDispBtnLabel.textContent = curDisp.short;
      for (const opt of DISPLAY_OPTIONS) {
        const active = opt.mode === curDisp.mode;
        this.#pdfDispOptBtns.get(opt.mode)?.setAttribute("aria-pressed", String(active));
        const chk = this.#pdfDispChecks.get(opt.mode);
        if (chk) {
          chk.hidden = !active;
        }
      }
      const nonText = curDisp.mode !== "text";
      this.#pdfEffectWrap.hidden = !nonText;
      this.#pdfNightRow.hidden = !nonText;
      if (nonText) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        for (const e of EFFECT_OPTIONS) {
          this.#pdfEffectBtns.get(e.key)?.setAttribute("aria-pressed", String(state.pdfEffect === e.key));
        }
        const curEff = EFFECT_OPTIONS.find((e) => e.key === state.pdfEffect) || EFFECT_OPTIONS[0];
        this.#pdfEffectHint.textContent = reduced
          ? "系统已开启减少动态效果，直接切页"
          : curEff.hint;
        this.#pdfNightCheckbox.checked = Boolean(state.pdfNight);
      }
    }

    this.#syncSizeMenu(material, state);

    // 目录（增量刷新列表）
    this.#tocPopover.setAttribute("aria-label", isPdf ? "页码目录" : "小节目录");
    this.#tocCount.textContent = `共 ${material.sections.length} ${unit}`;
    const items = document.createDocumentFragment();
    material.sections.forEach((sec, idx) => {
      const li = document.createElement("li");
      const item = document.createElement("button");
      item.type = "button";
      item.className = "toc-item";
      if (idx === material.selectedSectionIndex) {
        item.setAttribute("aria-current", "location");
      }
      const depthRaw = sec.title.split(/\s/, 1)[0]?.split(".").length ?? 1;
      const depth = Math.min(3, Math.max(0, depthRaw - 2));
      const secTitle = document.createElement("span");
      secTitle.className = "toc-item__title";
      secTitle.dataset.depth = String(depth);
      secTitle.textContent = sec.title;
      const num = document.createElement("span");
      num.className = "toc-item__num";
      num.setAttribute("aria-hidden", "true");
      num.textContent = String(idx + 1);
      item.append(secTitle, num);
      item.addEventListener("click", () => {
        this.#locatedQuote = "";
        setSectionIndex(material.id, idx);
        this.#tocPopover.hidePopover?.();
      });
      li.append(item);
      items.append(li);
    });
    this.#tocList.replaceChildren(items);
  }

  #syncSizeMenu(material, state) {
    const isPdf = material.format === "PDF";
    const showSize = !(isPdf && state.pdfMode === "fit");
    this.#sizeBtn.hidden = !showSize;
    if (!showSize) {
      return;
    }
    const pdfZoomMode = isPdf && state.pdfMode === "original";
    this.#sizeBtn.setAttribute("aria-label", pdfZoomMode ? "PDF 缩放" : "正文字号");
    this.#sizeBtnLabel.textContent = pdfZoomMode ? state.pdfZoom : "Aa";
    this.#sizePopoverTitle.textContent = pdfZoomMode ? "PDF 缩放" : "正文字号";
    this.#sizeSeg.setAttribute("aria-label", pdfZoomMode ? "PDF 缩放" : "正文字号");

    const opts = pdfZoomMode ? ZOOM_OPTIONS : FONT_OPTIONS;
    const activeVal = pdfZoomMode ? state.pdfZoom : state.readingFontSize;
    const btns = document.createDocumentFragment();
    for (const o of opts) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "demo-segment__btn";
      b.setAttribute("aria-pressed", String(activeVal === o.key));
      b.textContent = o.label;
      b.addEventListener("click", () => {
        if (pdfZoomMode) {
          setPdfDisplay({ pdfZoom: o.key });
        } else {
          setReadingFontSize(o.key);
        }
        this.#sizePopover.hidePopover?.();
      });
      btns.append(b);
    }
    this.#sizeSeg.replaceChildren(btns);
  }

  #syncArticle(material, state, direction) {
    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    const isPdf = material.format === "PDF";
    const unit = isPdf ? "页" : "节";
    const isSimulatedPdfPage = isPdf && state.pdfMode !== "text";

    this.#article.className = isSimulatedPdfPage ? "pdf-page-sheet" : "reading-article t-prose";
    if (isSimulatedPdfPage) {
      this.#article.dataset.zoom = state.pdfZoom;
      this.#article.dataset.mode = state.pdfMode;
      this.#article.dataset.night = String(Boolean(state.pdfNight));
      delete this.#article.dataset.fontSize;
    } else {
      delete this.#article.dataset.zoom;
      delete this.#article.dataset.mode;
      delete this.#article.dataset.night;
      this.#article.dataset.fontSize = state.readingFontSize;
    }

    const frag = document.createDocumentFragment();
    if (isSimulatedPdfPage) {
      const meta = document.createElement("div");
      meta.className = "pdf-page-sheet__meta";
      meta.append(
        Object.assign(document.createElement("span"), { textContent: material.fileName }),
        Object.assign(document.createElement("span"), {
          textContent: `${material.selectedSectionIndex + 1} / ${material.sections.length}`,
        }),
      );
      frag.append(meta);
    } else {
      const secIndexLabel = document.createElement("p");
      secIndexLabel.className = "reading-article__section-index";
      secIndexLabel.textContent = `第 ${material.selectedSectionIndex + 1} ${unit}`;
      frag.append(secIndexLabel);
    }

    const h1 = document.createElement("h1");
    h1.className = "t-reading-h1";
    h1.tabIndex = -1;
    h1.textContent = section.title;
    this.#heading = h1;
    frag.append(h1);

    const sectionHighlights = material.highlights.filter(
      (h) => h.sectionIndex === material.selectedSectionIndex,
    );
    for (const paraText of section.paragraphs) {
      const p = document.createElement("p");
      p.className = "reading-paragraph";
      this.#renderAnnotatedParagraph(p, paraText, sectionHighlights, this.#locatedQuote);
      frag.append(p);
    }

    this.#article.replaceChildren(frag);
    this.#syncPdfAreaLayer(material);

    // 真实翻页动画（仅在非减弱动态效果且非 "none" 时触发）
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (direction !== 0 && !reduced && state.pdfEffect !== "none" && this.#article.animate) {
      const dist = state.pdfEffect === "cover" ? 96 : 36;
      this.#article.animate(
        [
          { transform: `translate3d(${direction * dist}px, 0, 0)`, opacity: state.pdfEffect === "cover" ? 0.92 : 0.72 },
          { transform: "translate3d(0, 0, 0)", opacity: 1 },
        ],
        { duration: 160, easing: "ease-out" },
      );
    }
  }

  #syncPdfAreaLayer(material) {
    this.#article.querySelectorAll(".pdf-area-saved, .pdf-area-overlay").forEach((el) => el.remove());
    this.#activePdfOverlay = null;
    this.#activeAreaRect = null;

    if (material.format !== "PDF" || getState().pdfMode === "text") {
      return;
    }

    for (const note of material.notes) {
      if (note.sectionIndex === material.selectedSectionIndex && note.area) {
        const box = document.createElement("span");
        box.className = "pdf-area-saved";
        box.setAttribute("aria-hidden", "true");
        box.style.setProperty("--_left", `${note.area.left / 100}%`);
        box.style.setProperty("--_top", `${note.area.top / 100}%`);
        box.style.setProperty("--_width", `${(note.area.right - note.area.left) / 100}%`);
        box.style.setProperty("--_height", `${(note.area.bottom - note.area.top) / 100}%`);
        this.#article.append(box);
      }
    }

    if (!this.#areaSelecting) {
      return;
    }

    const overlay = document.createElement("button");
    overlay.type = "button";
    overlay.className = "pdf-area-overlay";
    overlay.setAttribute("aria-label", "框选 PDF 区域");
    const rectEl = document.createElement("span");
    rectEl.className = "pdf-area-rect";
    overlay.append(rectEl);
    this.#activePdfOverlay = overlay;
    this.#activeAreaRect = rectEl;

    const applyRect = (area) => {
      this.#areaValue = area;
      rectEl.style.setProperty("--_left", `${area.left / 100}%`);
      rectEl.style.setProperty("--_top", `${area.top / 100}%`);
      rectEl.style.setProperty("--_width", `${(area.right - area.left) / 100}%`);
      rectEl.style.setProperty("--_height", `${(area.bottom - area.top) / 100}%`);
    };
    applyRect(this.#areaValue || { ...INITIAL_AREA });

    const confirmArea = (area) => {
      this.#areaSelecting = false;
      this.#areaValue = null;
      this.#syncToolbar(material, getState());
      this.#syncPdfAreaLayer(material);
      window.dispatchEvent(
        new CustomEvent("pl:open-note-dialog", {
          detail: {
            materialId: material.id,
            sectionIndex: material.selectedSectionIndex,
            area,
            trigger: this.#areaSelectBtn,
          },
        }),
      );
    };

    const toPoint = (event) => {
      const b = overlay.getBoundingClientRect();
      const clamp = (f) => Math.round(PAGE_UNITS * Math.min(1, Math.max(0, f)));
      return { x: clamp((event.clientX - b.left) / b.width), y: clamp((event.clientY - b.top) / b.height) };
    };

    overlay.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) {
        return;
      }
      overlay.setPointerCapture(event.pointerId);
      this.#areaDragAnchor = toPoint(event);
    });
    overlay.addEventListener("pointermove", (event) => {
      if (!this.#areaDragAnchor || !overlay.hasPointerCapture(event.pointerId)) {
        return;
      }
      const p = toPoint(event);
      applyRect({
        left: Math.min(this.#areaDragAnchor.x, p.x),
        top: Math.min(this.#areaDragAnchor.y, p.y),
        right: Math.max(this.#areaDragAnchor.x, p.x),
        bottom: Math.max(this.#areaDragAnchor.y, p.y),
      });
    });
    overlay.addEventListener("pointerup", (event) => {
      if (!this.#areaDragAnchor) {
        return;
      }
      const p = toPoint(event);
      const area = {
        left: Math.min(this.#areaDragAnchor.x, p.x),
        top: Math.min(this.#areaDragAnchor.y, p.y),
        right: Math.max(this.#areaDragAnchor.x, p.x),
        bottom: Math.max(this.#areaDragAnchor.y, p.y),
      };
      this.#areaDragAnchor = null;
      if (area.right - area.left >= 500 && area.bottom - area.top >= 500) {
        confirmArea(area);
      }
    });
    overlay.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        confirmArea(this.#areaValue || { ...INITIAL_AREA });
        return;
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        return;
      }
      event.preventDefault();
      const area = this.#areaValue || { ...INITIAL_AREA };
      const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
      const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -200 : 200;
      const start = horizontal ? "left" : "top";
      const end = horizontal ? "right" : "bottom";
      const min = event.shiftKey ? area[start] + 200 - area[end] : -area[start];
      const delta = Math.max(min, Math.min(PAGE_UNITS - area[end], step));
      applyRect({ ...area, [start]: area[start] + (event.shiftKey ? 0 : delta), [end]: area[end] + delta });
    });

    this.#article.append(overlay);
    overlay.focus({ preventScroll: true });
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
      if (idx >= 0 && !spans.some((s) => !(idx + h.quote.length <= s.start || idx >= s.end))) {
        spans.push({ start: idx, end: idx + h.quote.length, kind: h.style });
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

  #syncFooter(material) {
    const isPdf = material.format === "PDF";
    const unit = isPdf ? "页" : "节";
    this.#pagerNav.setAttribute("aria-label", isPdf ? "教材页码" : "教材小节");
    this.#pagerPrev.setAttribute("aria-label", `上一${unit}`);
    this.#pagerPrev.disabled = material.selectedSectionIndex <= 0;
    this.#pagerStatus.textContent = `${material.selectedSectionIndex + 1} / ${material.sections.length} ${unit}`;
    this.#pagerNext.setAttribute("aria-label", `下一${unit}`);
    this.#pagerNext.disabled = material.selectedSectionIndex >= material.sections.length - 1;

    const activeQuestion = this.#getActiveQuestion(material);
    if (this.#pendingReturnNumber !== null) {
      const retBtn = document.createElement("button");
      retBtn.type = "button";
      retBtn.className = "btn btn--link btn--sm";
      const label = document.createElement("span");
      const longRet = document.createElement("span");
      longRet.className = "reading-pane__footer-long";
      longRet.textContent = "重答";
      label.append(`回第 ${this.#pendingReturnNumber} 题`, longRet);
      retBtn.append(label);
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
        this.#sync();
      });
      this.#footerRightSlot.replaceChildren(retBtn);
    } else if (activeQuestion?.quote) {
      const locateBtn = document.createElement("button");
      locateBtn.type = "button";
      locateBtn.className = "btn btn--link btn--sm";
      locateBtn.setAttribute("aria-label", "定位到当前题目出处");
      const label = document.createElement("span");
      const longLoc = document.createElement("span");
      longLoc.className = "reading-pane__footer-long";
      longLoc.textContent = "到当前题目";
      label.append("定位", longLoc, "出处");
      locateBtn.append(label);
      locateBtn.addEventListener("click", () => {
        this.#locateQuoteInBook(material, activeQuestion.section, activeQuestion.quote);
      });
      this.#footerRightSlot.replaceChildren(locateBtn);
    } else {
      this.#footerRightSlot.replaceChildren();
    }
  }

  #syncActiveDraftHint() {
    if (!this.#activeWordCountEl || !this.#materialId) {
      return;
    }
    const mat = getMaterialById(this.#materialId);
    const rec = mat?.answers?.[this.#activeQuestionNumber];
    if (rec && typeof rec.draft === "string") {
      this.#activeWordCountEl.textContent = `已输入 ${Array.from(rec.draft.trim()).length} 字`;
    }
  }

  #syncStudyPane(material) {
    this.#activeWordCountEl = null;
    const summary = getPracticeSummary(material);
    this.#studyPane.setAttribute("aria-label", this.#activeTool === "notes" ? "读书笔记" : "配套练习");

    if (this.#activeTool === "notes") {
      this.#studyHeaderTitle.replaceChildren(createIcon("pencil-line", { size: "sm", tone: "accent" }), "读书笔记");
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "btn btn--tool btn--circle";
      closeBtn.setAttribute("aria-label", "关闭笔记");
      closeBtn.append(createIcon("close", { size: "sm" }));
      closeBtn.addEventListener("click", () => {
        if (this.#drawerDialog.open) {
          this.#drawerDialog.close();
        } else {
          this.#toggleTool("notes");
        }
      });
      this.#studyHeaderAction.replaceChildren(closeBtn);
      this.#practiceFooter.hidden = true;
      this.#renderNotesPanel(material);
      return;
    }

    this.#studyHeaderTitle.replaceChildren(createIcon("square-check", { size: "sm", tone: "accent" }), "配套练习");
    if (material.questions.length > 0) {
      const mistakeBtn = document.createElement("button");
      mistakeBtn.type = "button";
      mistakeBtn.className =
        this.#reviewingMistakes || summary.mistakes > 0
          ? "btn btn--link btn--sm"
          : "btn btn--link-muted btn--sm";
      mistakeBtn.textContent = this.#reviewingMistakes
        ? "返回练习"
        : `错题回看（${summary.mistakes}）`;
      mistakeBtn.addEventListener("click", () => {
        this.#reviewingMistakes = !this.#reviewingMistakes;
        this.#mistakeDetailNumber = null;
        this.#syncStudyPane(material);
      });
      this.#studyHeaderAction.replaceChildren(mistakeBtn);
    } else {
      this.#studyHeaderAction.replaceChildren();
    }

    if (this.#reviewingMistakes) {
      this.#practiceFooter.hidden = true;
      this.#renderMistakesPanel(material);
      return;
    }

    this.#renderPracticePanel(material, summary);

    const showFooter = material.questions.length > 0;
    this.#practiceFooter.hidden = !showFooter;
    if (showFooter) {
      const unit = material.format === "PDF" ? "页" : "节";
      this.#practiceFooterLabel.textContent = `全书已掌握 ${summary.mastered} / ${summary.total} 题`;
      this.#practiceFooterNav.setAttribute("aria-label", material.format === "PDF" ? "练习页码" : "练习章节");
      const uniqueSecs = [...new Set(material.questions.map((q) => q.section))];
      const curSecTitle = material.sections[material.selectedSectionIndex]?.title;
      const curIdx = uniqueSecs.indexOf(curSecTitle);
      this.#practiceFooterPrev.setAttribute("aria-label", `上一${unit}练习`);
      this.#practiceFooterPrev.setAttribute("aria-disabled", String(curIdx <= 0));
      this.#practiceFooterPrev.tabIndex = curIdx <= 0 ? -1 : 0;
      this.#practiceFooterNext.setAttribute("aria-label", `下一${unit}练习`);
      this.#practiceFooterNext.setAttribute(
        "aria-disabled",
        String(curIdx >= uniqueSecs.length - 1),
      );
      this.#practiceFooterNext.tabIndex = curIdx >= uniqueSecs.length - 1 ? -1 : 0;
    }
  }

  #renderPracticePanel(material, summary) {
    const frag = document.createDocumentFragment();
    if (material.questions.length === 0) {
      const empty = document.createElement("div");
      empty.className = "state-box";
      const aiPromptBtn = document.createElement("button");
      aiPromptBtn.type = "button";
      aiPromptBtn.className = "btn btn--link btn--sm";
      aiPromptBtn.textContent = "AI 出题提示词";
      aiPromptBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-ai-prompt", {
            detail: {
              title: "AI 出题提示词",
              description: "把提示词和教材一起发给 AI，将返回的 JSON 保存为 .json 文件，再作为配套题库导入。",
              content: AI_QUIZ_PROMPT,
              trigger: aiPromptBtn,
            },
          }),
        );
      });
      const back = document.createElement("button");
      back.type = "button";
      back.className = "btn btn--link btn--sm";
      back.textContent = "前往资料库添加题库";
      back.addEventListener("click", () => navigateTo("/library"));
      empty.append(
        createIcon("square-check", { size: "xl", tone: "muted" }),
        Object.assign(document.createElement("p"), { textContent: "尚未添加配套题库" }),
        aiPromptBtn,
        back,
      );
      this.#studyScroll.replaceChildren(empty);
      return;
    }

    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    const activePool = this.#getSectionPool(material);
    const isPdf = material.format === "PDF";
    const unit = isPdf ? "页" : "节";

    // 章节选择下拉
    const nav = document.createElement("div");
    nav.className = "practice-nav";
    const secSelect = document.createElement("select");
    secSelect.className = "select practice-section-select";
    secSelect.setAttribute("aria-label", isPdf ? "选择页码" : "选择章节");
    const uniqueSections = [...new Set(material.questions.map((q) => q.section))];
    if (activePool.length === 0) {
      const noneOpt = document.createElement("option");
      noneOpt.value = "";
      noneOpt.textContent = section.title;
      noneOpt.selected = true;
      secSelect.append(noneOpt);
    }
    for (const sTitle of uniqueSections) {
      const opt = document.createElement("option");
      opt.value = sTitle;
      const count = material.questions.filter((q) => q.section === sTitle).length;
      opt.textContent = `${sTitle}（${count} 题）`;
      opt.selected = activePool.length > 0 && section.title === sTitle;
      secSelect.append(opt);
    }
    secSelect.addEventListener("change", () => {
      const targetSec = secSelect.value;
      if (!targetSec) {
        return;
      }
      const firstQ = material.questions.find((q) => q.section === targetSec);
      if (firstQ) {
        this.#activeQuestionNumber = firstQ.number;
      }
      const matIdx = material.sections.findIndex((s) => s.title === targetSec);
      if (matIdx >= 0) {
        setSectionIndex(material.id, matIdx);
      } else {
        this.#syncStudyPane(material);
      }
    });
    nav.append(secSelect);

    // 1:1 还原 NoQuestions 空态（例如《虚拟内存》第 3 页）
    if (activePool.length === 0) {
      frag.append(nav);
      const empty = document.createElement("div");
      empty.className = "state-box";
      empty.append(
        createIcon("square-check", { size: "xl", tone: "muted" }),
        Object.assign(document.createElement("p"), { textContent: `本${unit}暂无练习` }),
      );
      const nearestQ = material.questions[material.questions.length - 1];
      if (nearestQ) {
        const targetIdx = material.sections.findIndex((s) => s.title === nearestQ.section);
        const goBtn = document.createElement("button");
        goBtn.type = "button";
        goBtn.className = "btn btn--link";
        goBtn.textContent =
          targetIdx < 0
            ? "进入独立练习"
            : `前往${targetIdx > material.selectedSectionIndex ? "下一" : "上一"}个有练习的${isPdf ? "页面" : "小节"}`;
        goBtn.addEventListener("click", () => {
          this.#activeQuestionNumber = nearestQ.number;
          if (targetIdx >= 0) {
            setSectionIndex(material.id, targetIdx);
          }
        });
        empty.append(goBtn);
      }
      frag.append(empty);
      this.#studyScroll.replaceChildren(frag);
      return;
    }

    const question = this.#getActiveQuestion(material);
    const indexInPool = activePool.findIndex((q) => q.number === question.number);

    const qPager = document.createElement("div");
    qPager.className = "pager";
    const qStat = document.createElement("span");
    qStat.className = "pager__status";
    qStat.textContent = `本${unit} ${indexInPool + 1} / ${activePool.length}`;
    const prevQ = document.createElement("button");
    prevQ.type = "button";
    prevQ.className = "btn btn--tool btn--circle";
    prevQ.setAttribute("aria-label", "上一题");
    prevQ.disabled = indexInPool <= 0;
    prevQ.append(createIcon("chevron-left", { size: "xs" }));
    prevQ.addEventListener("click", () => {
      if (indexInPool > 0) {
        this.#activeQuestionNumber = activePool[indexInPool - 1].number;
        this.#syncStudyPane(material);
      }
    });
    const nextQ = document.createElement("button");
    nextQ.type = "button";
    nextQ.className = "btn btn--tool btn--circle";
    nextQ.setAttribute("aria-label", "下一题");
    nextQ.disabled = indexInPool >= activePool.length - 1;
    nextQ.append(createIcon("chevron-right", { size: "xs" }));
    nextQ.addEventListener("click", () => {
      if (indexInPool < activePool.length - 1) {
        this.#activeQuestionNumber = activePool[indexInPool + 1].number;
        this.#syncStudyPane(material);
      }
    });
    qPager.append(qStat, prevQ, nextQ);
    nav.append(qPager);
    frag.append(nav);

    if (summary.finished) {
      const doneBanner = document.createElement("div");
      doneBanner.className = "banner banner--success";
      doneBanner.setAttribute("role", "status");
      doneBanner.append(
        createIcon("check", { size: "sm", tone: "success" }),
        "本组练习已完成！可继续回顾解析或点击「再练一次」。",
      );
      frag.append(doneBanner);
    }

    frag.append(this.#buildQuestionCard(material, question, activePool, indexInPool));
    this.#studyScroll.replaceChildren(frag);
  }

  #buildQuestionCard(material, question, activePool, indexInPool) {
    const card = document.createElement("div");
    card.className = "question-card";

    const record = material.answers[question.number] || {
      submitted: null,
      draft: null,
      result: null,
      retrying: false,
      blankResults: null,
      lockedBlanks: null,
      history: [],
    };
    const isSubmitted = record.submitted !== null && !record.retrying;
    const isWritten = question.type === "short_answer" || question.type === "essay";

    // 顶部元数据行
    const metaBar = document.createElement("div");
    metaBar.className = "question-meta-bar";
    const comparing = isWritten && record.result === "pending_eval" && isSubmitted;
    metaBar.append(
      Object.assign(document.createElement("span"), {
        textContent: `${TYPE_LABELS[question.type] || "练习题"}${comparing ? " · 自评对照" : ""}`,
      }),
      Object.assign(document.createElement("span"), { textContent: "·" }),
      Object.assign(document.createElement("span"), { textContent: `教材 ${question.section}` }),
    );
    metaBar.children[1].setAttribute("aria-hidden", "true");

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
        const doneMark = material.answers[item.number]?.result === "correct" ? "（已完成）" : "";
        opt.textContent =
          item.number === question.number
            ? `题库第 ${item.number} 题`
            : `第 ${item.number} 题${doneMark}`;
        opt.selected = item.number === question.number;
        jumpSelect.append(opt);
      }
      jumpSelect.addEventListener("change", () => {
        this.#activeQuestionNumber = Number(jumpSelect.value);
        this.#syncStudyPane(material);
      });
      rightWrap.append(jumpSelect);
    } else {
      rightWrap.append(
        Object.assign(document.createElement("span"), {
          className: "t-num",
          textContent: `题库第 ${question.number} 题`,
        }),
      );
    }

    metaBar.append(rightWrap);

    const prompt = document.createElement("h3");
    prompt.className = "question-prompt";
    prompt.textContent = question.prompt;
    card.append(metaBar, prompt);

    const validationErr = document.createElement("p");
    validationErr.className = "field__error";
    validationErr.setAttribute("role", "alert");

    let getCurrentValue = () => null;

    // 1:1 主观题提交后对照卡（<dl>）
    if (isWritten && isSubmitted) {
      const dl = document.createElement("dl");
      dl.className = "mistake-record-dl";
      dl.setAttribute("aria-label", "自评对照");
      const dtMine = Object.assign(document.createElement("dt"), { textContent: "我的作答" });
      const ddMine = Object.assign(document.createElement("dd"), { textContent: String(record.submitted ?? "") });
      const dtRef = Object.assign(document.createElement("dt"), {
        className: "mistake-record-dl__sep",
        textContent: "参考答案",
      });
      const ddRef = Object.assign(document.createElement("dd"), { textContent: question.referenceAnswer || "" });
      dl.append(dtMine, ddMine, dtRef, ddRef);
      card.append(dl);

      const evalRow = document.createElement("div");
      evalRow.className = "self-eval-row";
      const hasNext = indexInPool < activePool.length - 1;

      if (record.result === "pending_eval") {
        const rightBtn = document.createElement("button");
        rightBtn.type = "button";
        rightBtn.className = "btn btn--success";
        rightBtn.append(createIcon("check", { size: "sm" }), hasNext ? "我答对了，下一题" : "我答对了");
        rightBtn.addEventListener("click", () => {
          selfEvaluateQuestion(material.id, question.number, "correct");
          if (hasNext) {
            this.#activeQuestionNumber = activePool[indexInPool + 1].number;
          }
          this.#syncStudyPane(getMaterialById(material.id));
        });

        const wrongBtn = document.createElement("button");
        wrongBtn.type = "button";
        wrongBtn.className = "btn btn--link btn--sm";
        wrongBtn.textContent = "我答错了";
        wrongBtn.addEventListener("click", () => {
          selfEvaluateQuestion(material.id, question.number, "wrong");
        });

        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn--link btn--sm";
        retryBtn.textContent = "再练一次";
        retryBtn.addEventListener("click", () => startRetryQuestion(material.id, question.number));

        evalRow.append(rightBtn, wrongBtn, retryBtn);
      } else {
        const isCorrect = record.result === "correct";
        const badge = document.createElement("span");
        badge.className = `badge ${isCorrect ? "badge--success" : "badge--error"}`;
        badge.setAttribute("role", "status");
        badge.append(createIcon(isCorrect ? "check" : "close", { size: "xs" }), isCorrect ? "答对" : "答错");
        evalRow.append(badge);

        if (isCorrect && hasNext) {
          const nextBtn = document.createElement("button");
          nextBtn.type = "button";
          nextBtn.className = "btn btn--primary btn--sm";
          nextBtn.textContent = "下一题";
          nextBtn.addEventListener("click", () => {
            this.#activeQuestionNumber = activePool[indexInPool + 1].number;
            this.#syncStudyPane(getMaterialById(material.id));
          });
          evalRow.append(nextBtn);
        }

        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = isCorrect && hasNext ? "btn btn--link btn--sm" : "btn btn--primary btn--sm";
        retryBtn.textContent = isCorrect ? "再练一次" : "重新作答";
        retryBtn.addEventListener("click", () => startRetryQuestion(material.id, question.number));
        evalRow.append(retryBtn);

        const flipBtn = document.createElement("button");
        flipBtn.type = "button";
        flipBtn.className = "btn btn--link-muted btn--sm";
        flipBtn.textContent = isCorrect ? "改评为答错" : "改评为答对";
        flipBtn.addEventListener("click", () =>
          selfEvaluateQuestion(material.id, question.number, isCorrect ? "wrong" : "correct"),
        );
        evalRow.append(flipBtn);
      }

      if (question.quote) {
        const locateBtn = document.createElement("button");
        locateBtn.type = "button";
        locateBtn.className = "btn btn--link btn--sm";
        locateBtn.textContent = record.result === "wrong" ? "回看原文" : "回到教材原文";
        locateBtn.addEventListener("click", () =>
          this.#locateQuoteInBook(material, question.section, question.quote),
        );
        evalRow.append(locateBtn);
      }

      card.append(evalRow);
      return card;
    }

    if (question.type === "single_choice") {
      const currentVal = record.draft ?? "";
      const list = document.createElement("div");
      list.className = "choice-list choice-list--single";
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
        const keyEl = Object.assign(document.createElement("span"), { className: "choice-item__key", textContent: key });
        const textEl = Object.assign(document.createElement("span"), { className: "choice-item__text", textContent: text });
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
        label.append(keyEl, textEl, input);
        list.append(label);
      }
      card.append(list);
      getCurrentValue = () => list.querySelector("input:checked")?.value || "";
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
          } else if (wasPicked) {
            label.dataset.state = "wrong";
          }
        }
        const keyEl = Object.assign(document.createElement("span"), { className: "choice-item__key", textContent: key });
        const textEl = Object.assign(document.createElement("span"), { className: "choice-item__text", textContent: text });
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
        label.append(keyEl, textEl, input);
        list.append(label);
      }
      card.append(list);
      getCurrentValue = () => [...selectedSet];
    } else if (question.type === "fill_blank") {
      const blanks = question.labels || (question.answer || []).map((_, i) => `空位 ${i + 1}`);
      const values = Array.isArray(record.draft) ? [...record.draft] : blanks.map(() => "");
      const lockedBlanks = record.retrying && Array.isArray(record.lockedBlanks) ? record.lockedBlanks : [];
      const inputs = [];

      const stack = document.createElement("div");
      stack.className = "card-stack";
      blanks.forEach((lbl, idx) => {
        const locked = Boolean(lockedBlanks[idx]);
        const field = document.createElement("div");
        field.className = "field";
        const label = document.createElement("label");
        label.className = "field__label";
        label.htmlFor = `q-${question.number}-blank-${idx}`;
        label.textContent = `第 ${idx + 1} 空 · ${lbl}`;
        if (locked) {
          label.append(
            Object.assign(document.createElement("span"), {
              className: "t-caption",
              textContent: " · 已答对",
            }),
          );
        }
        const input = document.createElement("input");
        input.id = `q-${question.number}-blank-${idx}`;
        input.type = "text";
        input.className = "input";
        input.value = values[idx] || "";
        input.disabled = isSubmitted || locked;
        input.placeholder = `填写${lbl}`;
        if (isSubmitted && Array.isArray(record.blankResults) && record.blankResults[idx] === false) {
          input.setAttribute("aria-invalid", "true");
        }
        input.addEventListener("input", () => {
          validationErr.textContent = "";
          values[idx] = input.value;
          updateDraft(material.id, question.number, [...values]);
        });
        attachImeEnterGuard(
          input,
          () => {
            if (!isSubmitted) {
              handleSubmit();
            }
          },
          { signal: this.#abort?.signal },
        );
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
      textarea.placeholder =
        question.type === "essay"
          ? "输入你的论述要点（支持分条作答，提交后可对照参考答案自评）…"
          : "用自己的话写下回答…";
      textarea.value = typeof record.draft === "string" ? record.draft : "";

      const countHint = document.createElement("span");
      countHint.className = "field__hint t-num";
      countHint.textContent = `已输入 ${Array.from(textarea.value.trim()).length} 字`;
      this.#activeWordCountEl = countHint;

      textarea.addEventListener("input", () => {
        validationErr.textContent = "";
        textarea.removeAttribute("aria-invalid");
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
      submitBtn.textContent = isWritten ? "提交并对照参考答案" : "提交答案";
      submitBtn.addEventListener("click", handleSubmit);
      actions.append(submitBtn);

      if (record.retrying) {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn--secondary";
        cancelBtn.textContent = "取消重答";
        cancelBtn.addEventListener("click", () => cancelRetryQuestion(material.id, question.number));
        actions.append(cancelBtn);
      }
    } else {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = record.result === "wrong" ? "btn btn--primary" : "btn btn--secondary";
      retryBtn.textContent = record.result === "wrong" ? "重新作答" : "再练一次";
      retryBtn.addEventListener("click", () => startRetryQuestion(material.id, question.number));
      actions.append(retryBtn);

      if (record.result === "correct" && indexInPool < activePool.length - 1) {
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "btn btn--primary";
        nextBtn.textContent = "下一题";
        nextBtn.addEventListener("click", () => {
          this.#activeQuestionNumber = activePool[indexInPool + 1].number;
          this.#syncStudyPane(material);
        });
        actions.append(nextBtn);
      }
    }

    if (question.quote) {
      const locateBtn = document.createElement("button");
      locateBtn.type = "button";
      locateBtn.className = "btn btn--link btn--sm";
      locateBtn.textContent = record.result === "wrong" ? "回看原文" : "回到教材原文";
      locateBtn.addEventListener("click", () =>
        this.#locateQuoteInBook(material, question.section, question.quote),
      );
      actions.append(locateBtn);
    }

    card.append(actions);

    if (isSubmitted) {
      if (record.result === "correct") {
        const banner = document.createElement("div");
        banner.className = "banner banner--success";
        banner.setAttribute("role", "status");
        banner.append(createIcon("check", { size: "sm", tone: "success" }), "回答正确，已计入掌握进度。");
        card.append(banner);
      } else if (record.result === "wrong") {
        const banner = document.createElement("div");
        banner.className = "banner banner--error";
        banner.setAttribute("role", "alert");
        const msgWrap = document.createElement("div");
        if (question.type === "multiple_choice") {
          const { missing, extra } = compareChoices(record.submitted, question.answer);
          const parts = [`已选 ${(record.submitted || []).join("、")}`];
          if (missing.length) {
            parts.push(`漏选 ${missing.join("、")}`);
          }
          if (extra.length) {
            parts.push(`多选 ${extra.join("、")}`);
          }
          msgWrap.append(
            "回答有误。",
            Object.assign(document.createElement("span"), {
              className: "choice-summary",
              textContent: parts.join("，"),
            }),
          );
        } else if (question.type === "fill_blank" && Array.isArray(record.blankResults)) {
          const missed = record.blankResults.flatMap((ok, i) => (ok ? [] : [i + 1]));
          msgWrap.textContent = `第 ${missed.join("、")} 空回答有误，已加入「错题回看」。`;
        } else {
          msgWrap.textContent = "作答有误，已自动加入「错题回看」。建议回到教材原文核对后重新作答。";
        }
        banner.append(createIcon("x-circle", { size: "sm", tone: "error" }), msgWrap);
        card.append(banner);
      }

      if (question.referenceAnswer || question.explanation) {
        const refBox = document.createElement("div");
        refBox.className = "reference-box";
        refBox.append(
          Object.assign(document.createElement("span"), {
            className: "t-caption",
            textContent: question.referenceAnswer ? "参考答案与解析" : "答案解析",
          }),
          Object.assign(document.createElement("p"), {
            className: "reference-box__text",
            textContent: [question.referenceAnswer, question.explanation].filter(Boolean).join("\n\n"),
          }),
        );
        card.append(refBox);
      }
    }

    return card;
  }

  #renderMistakesPanel(material) {
    const frag = document.createDocumentFragment();
    const mistakes = material.questions.filter((q) => material.answers[q.number]?.result === "wrong");
    const detailQ =
      this.#mistakeDetailNumber !== null
        ? mistakes.find((q) => q.number === this.#mistakeDetailNumber)
        : null;

    if (detailQ) {
      const rec = material.answers[detailQ.number];
      const topBar = document.createElement("div");
      topBar.className = "question-meta-bar";
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "btn btn--link btn--xs";
      backBtn.append(createIcon("chevron-left", { size: "xs" }), "错题列表");
      backBtn.addEventListener("click", () => {
        this.#mistakeDetailNumber = null;
        this.#syncStudyPane(material);
      });
      topBar.append(
        backBtn,
        Object.assign(document.createElement("span"), {
          textContent: `第 ${detailQ.number} 题 · ${TYPE_LABELS[detailQ.type] || "错题"}`,
        }),
        Object.assign(document.createElement("span"), { textContent: detailQ.section }),
      );

      const prompt = Object.assign(document.createElement("h3"), {
        className: "question-prompt",
        textContent: detailQ.prompt,
      });

      const dl = document.createElement("dl");
      dl.className = "mistake-record-dl";
      dl.append(
        Object.assign(document.createElement("dt"), { textContent: "我的作答" }),
        Object.assign(document.createElement("dd"), {
          textContent: Array.isArray(rec.submitted) ? rec.submitted.join("、") : String(rec.submitted ?? ""),
        }),
        Object.assign(document.createElement("dt"), {
          className: "mistake-record-dl__sep",
          textContent: "参考答案",
        }),
        Object.assign(document.createElement("dd"), {
          textContent:
            detailQ.referenceAnswer ||
            (Array.isArray(detailQ.answer) ? detailQ.answer.join("、") : String(detailQ.answer ?? "")),
        }),
      );
      if (detailQ.explanation) {
        dl.append(
          Object.assign(document.createElement("dt"), { textContent: "解析" }),
          Object.assign(document.createElement("dd"), { textContent: detailQ.explanation }),
        );
      }

      frag.append(topBar, prompt, dl);

      // 1:1 补齐历史作答折叠列表
      if (Array.isArray(rec.history) && rec.history.length > 0) {
        const details = document.createElement("details");
        details.className = "mistake-history";
        const summary = document.createElement("summary");
        summary.textContent = `历史作答（${rec.history.length} 次）`;
        const ol = document.createElement("ol");
        ol.className = "mistake-history__list";
        rec.history.forEach((h, i) => {
          const li = document.createElement("li");
          const round = h.round ?? rec.history.length - i;
          const label = h.result === "correct" ? "答对" : h.result === "wrong" ? "答错" : "未自评";
          li.append(
            Object.assign(document.createElement("p"), {
              className: "t-caption",
              textContent: `第 ${round} 次 · ${label}${h.time ? ` · ${h.time}` : ""}`,
            }),
            Object.assign(document.createElement("p"), {
              className: "mistake-history__val",
              textContent: Array.isArray(h.value) ? h.value.join("、") : String(h.value ?? ""),
            }),
          );
          ol.append(li);
        });
        details.append(summary, ol);
        frag.append(details);
      }

      const actions = document.createElement("div");
      actions.className = "question-actions";
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn--primary";
      retryBtn.textContent = rec.retrying ? "继续作答" : "重新作答";
      retryBtn.addEventListener("click", () => {
        this.#reviewingMistakes = false;
        this.#mistakeDetailNumber = null;
        this.#activeQuestionNumber = detailQ.number;
        startRetryQuestion(material.id, detailQ.number);
        this.#sync();
      });
      actions.append(retryBtn);
      if (detailQ.quote) {
        const readBtn = document.createElement("button");
        readBtn.type = "button";
        readBtn.className = "btn btn--link";
        readBtn.append(createIcon("book", { size: "xs" }), "回看原文");
        readBtn.addEventListener("click", () =>
          this.#locateQuoteInBook(material, detailQ.section, detailQ.quote, detailQ.number),
        );
        actions.append(readBtn);
      }
      const aiBtn = document.createElement("button");
      aiBtn.type = "button";
      aiBtn.className = "btn btn--link btn--xs";
      aiBtn.textContent = "AI 答题提示词";
      aiBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-ai-prompt", {
            detail: {
              title: "AI 答题提示词",
              description: "提交前请 AI 给提示，提交后请它讲解。",
              content: buildAnswerPrompt(detailQ, rec),
              trigger: aiBtn,
            },
          }),
        );
      });
      actions.append(aiBtn);
      frag.append(actions);
      this.#studyScroll.replaceChildren(frag);
      return;
    }

    if (mistakes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "state-box";
      empty.append(
        createIcon("square-check", { size: "xl", tone: "muted" }),
        Object.assign(document.createElement("p"), { textContent: "暂无错题" }),
      );
      this.#studyScroll.replaceChildren(empty);
      return;
    }

    frag.append(
      Object.assign(document.createElement("h3"), {
        className: "t-h3",
        textContent: `错题列表 · ${mistakes.length} 题待订正`,
      }),
    );

    const list = document.createElement("div");
    list.className = "mistake-list";
    for (const q of mistakes) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "mistake-list-item";
      const body = document.createElement("span");
      body.className = "mistake-list-item__body";
      body.append(
        Object.assign(document.createElement("span"), {
          className: "mistake-list-item__meta",
          textContent: `第 ${q.number} 题 · ${TYPE_LABELS[q.type] || "错题"} · ${q.section}`,
        }),
        Object.assign(document.createElement("span"), {
          className: "mistake-list-item__prompt",
          textContent: q.prompt,
        }),
      );
      item.append(body, createIcon("chevron-right", { size: "xs", tone: "muted" }));
      item.addEventListener("click", () => {
        this.#mistakeDetailNumber = q.number;
        this.#syncStudyPane(material);
      });
      list.append(item);
    }
    frag.append(list);
    this.#studyScroll.replaceChildren(frag);
  }

  #renderNotesPanel(material) {
    const frag = document.createDocumentFragment();
    const unit = material.format === "PDF" ? "页" : "节";
    const drafts = getNoteDraftsForMaterial(material.id);

    const summaryBar = document.createElement("div");
    summaryBar.className = "notes-summary";
    summaryBar.append(
      Object.assign(document.createElement("span"), {
        className: "t-caption t-num",
        textContent: `共 ${material.notes.length} 条笔记${drafts.length ? ` · ${drafts.length} 份草稿` : ""} · ${material.title}`,
      }),
    );
    frag.append(summaryBar);

    // 1:1 会话笔记草稿列表
    if (drafts.length > 0) {
      const draftBox = document.createElement("fieldset");
      draftBox.className = "note-drafts";
      draftBox.setAttribute("aria-label", "本次会话的笔记草稿");
      for (const d of drafts) {
        const row = document.createElement("div");
        row.className = "note-drafts__row";
        const sec = material.sections[d.sectionIndex];
        row.append(
          Object.assign(document.createElement("span"), {
            className: "note-drafts__text",
            textContent: `${sec ? sec.title : `第 ${d.sectionIndex + 1} ${unit}`} · ${d.content || "未保存的修改"}`,
          }),
        );
        const resumeBtn = document.createElement("button");
        resumeBtn.type = "button";
        resumeBtn.className = "btn btn--link btn--xs";
        resumeBtn.textContent = "继续草稿";
        resumeBtn.addEventListener("click", () => {
          window.dispatchEvent(
            new CustomEvent("pl:open-note-dialog", {
              detail: {
                materialId: material.id,
                id: d.noteId,
                sectionIndex: d.sectionIndex,
                quote: d.quote,
                area: d.area,
                content: d.content,
                trigger: resumeBtn,
              },
            }),
          );
        });
        row.append(resumeBtn);
        draftBox.append(row);
      }
      frag.append(draftBox);
    }

    if (material.notes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "state-box";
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
      empty.append(
        createIcon("pencil-line", { size: "xl", tone: "muted" }),
        Object.assign(document.createElement("p"), { textContent: "还没有读书笔记" }),
        Object.assign(document.createElement("p"), {
          className: "t-caption",
          textContent: unit === "页" ? "可用「框选」摘录图片，或选中文字添加批注。" : "选中教材文字即可添加批注。",
        }),
        addBtn,
      );
      frag.append(empty);
      this.#studyScroll.replaceChildren(frag);
      return;
    }

    const list = document.createElement("ol");
    list.className = "notes-list";
    for (const note of material.notes) {
      const li = document.createElement("li");
      li.className = "note-row";

      const head = document.createElement("div");
      head.className = "note-row__head";
      head.append(
        Object.assign(document.createElement("span"), {
          textContent: `第 ${note.sectionIndex + 1} ${unit} · ${note.sectionTitle}`,
        }),
      );

      const acts = document.createElement("div");
      acts.className = "note-row__actions";
      const jumpBtn = document.createElement("button");
      jumpBtn.type = "button";
      jumpBtn.className = "btn btn--link btn--xs";
      jumpBtn.textContent = "跳到原文";
      jumpBtn.addEventListener("click", () =>
        this.#locateQuoteInBook(material, note.sectionTitle, note.quote),
      );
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
              area: note.area,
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
      head.append(acts);
      li.append(head);

      if (note.area) {
        const pct = (v) => `${Math.round(v / 100)}%`;
        li.append(
          Object.assign(document.createElement("p"), {
            className: "dialog-summary-box",
            textContent: `图片摘录（横向 ${pct(note.area.left)}–${pct(note.area.right)}，纵向 ${pct(note.area.top)}–${pct(note.area.bottom)}）`,
          }),
        );
      }
      if (note.quote) {
        li.append(
          Object.assign(document.createElement("blockquote"), {
            className: "note-row__quote",
            textContent: note.quote,
          }),
        );
      }
      if (note.content) {
        li.append(
          Object.assign(document.createElement("p"), {
            className: "note-row__content",
            textContent: note.content,
          }),
        );
      }
      list.append(li);
    }
    frag.append(list);
    this.#studyScroll.replaceChildren(frag);
  }
}

export function registerReaderView() {
  if (!customElements.get("pl-reader-view")) {
    customElements.define("pl-reader-view", PlReaderView);
  }
}
