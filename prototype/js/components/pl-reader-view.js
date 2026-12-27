import { afterDialogExit } from "../dialog.js";
import { createIcon } from "../icons.js";
import { appendIllustrations, createScannedText } from "../illustration.js";
import { createPdfPage } from "../pdf-page.js";
import {
  createPagerReadout,
  createPracticeNavigation,
  groupQuestions,
} from "../practice-navigation.js";
import { activePractice } from "../practice-progress.js";
import { pageMargin, syncTextNotes } from "../reading-margin.js";
import { readingPosition } from "../reading-position.js";
import {
  findExcerpt,
  questionSource,
  readSelection,
  renderParagraph,
  revealExcerpt,
  sameRange,
  sectionMarks,
  uniqueRange,
} from "../reading-selection.js";
import { bindPager, bindPageTurns } from "../reading-turns.js";
import { navigateTo, setRouteLink } from "../router.js";
import {
  addAnnotation,
  getMaterialById,
  getPracticeSummary,
  getState,
  setPdfDisplay,
  setPracticePosition,
  setReadingFontSize,
  setReadingPosition,
  setSectionIndex,
  startRetryQuestion,
  subscribe,
} from "../store.js";
import { markSelection } from "../text-marks.js";
import { createNotesPanel } from "./notes-panel.js";
import { AI_QUIZ_PROMPT } from "./pl-dialogs.js";
import {
  answerPromptButton,
  buildQuestionCard,
  referenceText,
  submittedText,
  syncDraftStatus,
  TYPE_LABELS,
} from "./practice-card.js";

const DISPLAY_OPTIONS = [
  {
    mode: "original",
    short: "原版",
    label: "原版阅读",
    hint: "保留原图和排版，自由缩放",
    icon: "file",
  },
  {
    mode: "fit",
    short: "整页",
    label: "适合整页",
    hint: "整页显示，随窗口自动缩放",
    icon: "panel-left",
  },
  {
    mode: "text",
    short: "文字",
    label: "文字重排",
    hint: "可调字号，扫描页在本机识别",
    icon: "book",
  },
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

// 翻题时避免重写相同的读数，保留原有文本节点和状态播报。
function updateText(node, text) {
  if (node.textContent !== text) {
    node.textContent = text;
  }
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
  #areaCancelBtn = null;
  #areaFullBtn = null;
  #areaHintEl = null;
  #areaKeys = null;
  #sourceHint = null;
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
  #position = null;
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
  #barGroup = null;
  #hudTools = null;
  #footerRightSlot = null;
  #expLeftBtn = null;
  #expRightBtn = null;
  #expRestoreBtn = null;
  #studyPane = null;
  #notesPanel = null;
  #reviewMistakesBtn = null;
  #returnToPracticeBtn = null;
  #studyScroll = null;
  #studyPage = null;
  #shownMistake = null;
  #practicePanel = null;
  #practiceFooter = null;
  #masteredCount = document.createTextNode("");
  #questionCount = document.createTextNode("");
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
  #activeSectionIndex = -1;
  #areaDragAnchor = null;
  #areaValue = null;
  #areaSelecting = false;

  #materialId = null;
  #activeTool = "practice"; // "practice" | "notes"
  #reviewingMistakes = false;
  #mistakeDetailNumber = null;
  #pendingReturnNumber = null;
  #returnAnswer = null;
  #collapsed = null; // null | "left" | "right"
  #beforeNotesCollapsed = null;
  #activeQuestion = null;
  #candidateQuestion = null;
  #questionTarget = null;
  #selectedText = "";
  #selectedRange = null;
  #selectedAnchor = null;
  #practiceNavigation = null;
  #groups = null;
  #groupedQuestions = null;
  #independent = null;
  #beforeNotes = null;
  #pageBuffer = null;
  #turns = null;
  #stopPrevious = null;
  #stopNext = null;
  #articleSection = null;
  #sizeOptions = null;
  #tocSections = null;
  #locateFrame = 0;
  #removeExcerpt = null;
  #articleNotes = null;
  #articleMarks = null;
  #observer = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildShell();
      this.#initialized = true;
    }

    this.#bindEvents(signal);
    this.#position = readingPosition(this.#readingScroll, this.#article);
    this.#position.capture();
    this.#observer = new ResizeObserver(() => {
      if (this.#root.hidden) {
        return;
      }
      if (this.#drawerDialog.open && !this.#isNarrow()) {
        this.#drawerDialog.requestClose();
      }
      this.#syncNotesLayout();
      this.#position.align();
      if (this.#selectedRange) {
        this.#positionSelectionBar();
      }
    });
    this.#observer.observe(this.#root);
    this.#observer.observe(this.#readingScroll);
    this.#observer.observe(this.#article);

    this.#unsubscribe = subscribe((state, meta = {}) => {
      if (this.#root.hidden || !this.#materialId) {
        return;
      }
      if (meta.reason === "storage") {
        syncDraftStatus(this.#root);
        return;
      }
      if (["backup", "reading-position"].includes(meta.reason)) {
        return;
      }

      const mat = getMaterialById(this.#materialId);
      if (!mat) {
        navigateTo("/library");
        return;
      }
      switch (meta.reason) {
        case "draft":
          return;
        case "answer":
          this.#syncAnswer(mat);
          return;
        case "pdf-display":
          this.#syncToolbar(mat, state);
          this.#turns.cancel();
          this.#syncArticle(mat, state);
          this.#position.capture();
          return;
        case "reading-font":
          this.#syncSizeMenu(mat, state);
          this.#article.dataset.fontSize = state.readingFontSize;
          return;
        case "note-draft":
          if (this.#activeTool === "notes") {
            this.#syncStudyPane(mat);
          }
          return;
        case "annotation":
          // 标注后文字节点已经拆分，旧 Range 会落回段首。
          this.#sync();
          this.#position.capture();
          return;
        default:
          this.#sync();
      }
    });
  }

  disconnectedCallback() {
    this.#removeExcerpt?.();
    this.#observer?.disconnect();
    this.#observer = null;
    this.#position = null;
    window.cancelAnimationFrame(this.#locateFrame);
    this.#abort?.abort();
    this.#abort = null;
    this.#unsubscribe?.();
    this.#unsubscribe = null;
  }

  getScrollContainer() {
    return this.#readingScroll;
  }

  openQuestion(materialId, number) {
    this.#questionTarget = { materialId, number };
  }

  getActiveQuestionNumber(materialId) {
    const material = getMaterialById(materialId);
    if (!material) {
      return null;
    }
    const groups = material.questions === this.#groupedQuestions ? this.#groups : undefined;
    return activePractice(material, groups).question?.number ?? null;
  }

  open(materialId, panel = null, shouldFocusHeading = false) {
    const material = getMaterialById(materialId);
    if (!material) {
      navigateTo("/library");
      return;
    }
    if (this.#materialId !== materialId) {
      this.#materialId = materialId;
      this.#collapsed = null;
      this.#activeSectionIndex = material.selectedSectionIndex;
      this.#activeTool = "practice";
      this.#beforeNotes = null;
      this.#beforeNotesCollapsed = null;
    }
    this.#removeExcerpt?.();
    this.#pendingReturnNumber = null;
    this.#mistakeDetailNumber = null;
    this.#reviewingMistakes = panel === "mistakes";
    this.#activeTool = panel === "notes" ? "notes" : "practice";
    if (panel && this.#collapsed === "right") {
      this.#collapsed = null;
    }
    this.#root.hidden = false;
    this.#sync();
    const target = this.#questionTarget;
    this.#questionTarget = null;
    if (target?.materialId === materialId) {
      this.#chooseGroup(this.#groups.byNumber.get(target.number), target.number);
    } else {
      this.#restorePosition(material.readingPosition);
    }
    if (panel && this.#isNarrow()) {
      this.#openDrawer(this.#activeTool);
    } else if (shouldFocusHeading) {
      this.#heading.focus({ preventScroll: true });
    }
  }

  hide() {
    if (this.#root.hidden) {
      return;
    }
    this.#removeExcerpt?.();
    this.#turns.cancel();
    this.#stopPrevious();
    this.#stopNext();
    this.#clearSelection();
    this.#endArea();
    window.cancelAnimationFrame(this.#locateFrame);
    if (this.#drawerDialog.open) {
      this.#drawerTrigger = null;
      this.#drawerDialog.requestClose();
      this.#workspace.append(this.#studyPane);
    }
    this.#root.hidden = true;
  }

  #isNarrow() {
    return this.#mobPracticeBtn.checkVisibility();
  }

  #savePosition() {
    if (this.#root.hidden || !this.#materialId) {
      return;
    }
    const view = this.#readingScroll;
    setReadingPosition(
      this.#materialId,
      this.#activeSectionIndex,
      view.scrollLeft / Math.max(1, view.scrollWidth - view.clientWidth),
      view.scrollTop / Math.max(1, view.scrollHeight - view.clientHeight),
    );
  }

  #restorePosition(position) {
    const view = this.#readingScroll;
    view.scrollTo({
      left: (position?.x ?? 0) * (view.scrollWidth - view.clientWidth),
      top: (position?.y ?? 0) * (view.scrollHeight - view.clientHeight),
      behavior: "instant",
    });
    this.#position.capture();
  }

  #endArea() {
    this.#areaSelecting = false;
    this.#areaValue = null;
    this.#areaDragAnchor = null;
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
    this.#barGroup = barGroup;

    // PDF 框选摘录按钮
    this.#areaSelectBtn = document.createElement("button");
    this.#areaSelectBtn.type = "button";
    this.#areaSelectBtn.className = "btn btn--tool btn--sm";
    this.#areaSelectBtn.append(createIcon("box-select", { size: "xs" }), "框选");
    this.#areaSelectBtn.title = "框选图片或识别文字";
    this.#areaSelectBtn.setAttribute("aria-pressed", "false");
    this.#areaSelectBtn.hidden = true;

    this.#areaCancelBtn = document.createElement("button");
    this.#areaCancelBtn.type = "button";
    this.#areaCancelBtn.className = "btn btn--tool btn--sm";
    this.#areaCancelBtn.textContent = "取消";
    this.#areaCancelBtn.title = "取消框选";
    this.#areaCancelBtn.setAttribute("aria-pressed", "true");
    this.#areaCancelBtn.hidden = true;

    this.#areaFullBtn = document.createElement("button");
    this.#areaFullBtn.type = "button";
    this.#areaFullBtn.className = "btn btn--tool btn--sm";
    this.#areaFullBtn.textContent = "整页";
    this.#areaFullBtn.title = "摘录整页或识别整页文字";
    this.#areaFullBtn.setAttribute("aria-haspopup", "dialog");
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

    this.#pdfDispPopover = document.createElement("fieldset");
    this.#pdfDispPopover.setAttribute("aria-label", "PDF 显示方式");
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
      b.setAttribute("aria-label", opt.label);
      b.setAttribute("aria-describedby", `pdf-display-${opt.mode}`);
      b.setAttribute("aria-pressed", "false");
      const txt = document.createElement("span");
      txt.className = "display-option__text";
      txt.append(
        Object.assign(document.createElement("span"), {
          className: "display-option__label",
          textContent: opt.label,
        }),
        Object.assign(document.createElement("span"), {
          className: "display-option__hint",
          id: `pdf-display-${opt.mode}`,
          textContent: opt.hint,
        }),
      );
      const checkIcon = createIcon("check", { size: "sm" });
      checkIcon.hidden = true;
      b.append(createIcon(opt.icon, { size: "lg" }), txt, checkIcon);
      b.addEventListener("click", () => {
        this.#endArea();
        this.#clearSelection(true);
        setPdfDisplay({ pdfMode: opt.mode });
        this.#pdfDispPopover.hidePopover();
        this.#pdfDispBtn.focus({ preventScroll: true });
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
      createIcon("moon", { size: "lg" }),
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
    this.#tocBtn.append(createIcon("list", { size: "xs" }), "目录");

    this.#tocPopover = document.createElement("nav");
    this.#tocPopover.id = tocId;
    this.#tocPopover.setAttribute("popover", "auto");
    this.#tocPopover.className = "popover-panel popover-panel--toc";
    const tocHead = document.createElement("div");
    tocHead.className = "toc-header";
    this.#tocCount = document.createElement("span");
    this.#tocCount.className = "toc-header__count";
    tocHead.append(
      Object.assign(document.createElement("span"), { textContent: "目录导航" }),
      this.#tocCount,
    );
    this.#tocList = document.createElement("ol");
    this.#tocList.className = "toc-list";
    this.#tocPopover.append(tocHead, this.#tocList);

    this.#areaHintEl = document.createElement("p");
    this.#areaHintEl.className = "pdf-area-hint";
    this.#areaHintEl.id = "pdf-area-hint";
    this.#areaKeys = document.createElement("span");
    this.#areaKeys.textContent = "方向键移动，Shift + 方向键调整大小，回车确认。";
    this.#areaHintEl.append("拖动框选图片或识别文字。", this.#areaKeys);
    this.#areaHintEl.hidden = true;
    this.#sourceHint = document.createElement("p");
    this.#sourceHint.className = "reading-source-hint t-caption";
    this.#sourceHint.setAttribute("role", "status");
    this.#sourceHint.hidden = true;

    barGroup.append(
      this.#areaSelectBtn,
      this.#areaCancelBtn,
      this.#areaFullBtn,
      this.#pdfDispBtn,
      this.#pdfDispPopover,
      this.#sizeBtn,
      this.#sizePopover,
      this.#tocBtn,
      this.#tocPopover,
    );
    bar.append(titleWrap, barGroup, this.#areaHintEl, this.#sourceHint);

    // 正文滚动容器 + 持久划词浮动条
    this.#readingScroll = document.createElement("div");
    this.#readingScroll.className = "reading-pane__scroll";
    this.#readingScroll.dataset.role = "reading-scroll";
    this.#readingScroll.setAttribute("role", "region");
    this.#readingScroll.setAttribute("aria-label", "教材正文");
    this.#readingScroll.tabIndex = 0;
    const viewport = document.createElement("div");
    viewport.className = "reading-viewport";
    this.#pageBuffer = document.createElement("div");
    this.#pageBuffer.className = "page-buffer";
    this.#pageBuffer.hidden = true;
    this.#pageBuffer.inert = true;
    viewport.append(this.#readingScroll, this.#pageBuffer);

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
    this.#selNoteBtn.setAttribute("aria-haspopup", "dialog");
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
    this.#noteBtn.setAttribute("aria-haspopup", "dialog");
    this.#noteBtn.setAttribute("aria-label", "记笔记");
    this.#noteBtn.title = "记笔记";
    this.#noteBtn.append(
      createIcon("pencil-line", { size: "xs" }),
      Object.assign(document.createElement("span"), {
        className: "reading-pane__note-label",
        textContent: "记笔记",
      }),
    );
    footerLeft.append(this.#noteBtn);

    this.#pagerNav = document.createElement("nav");
    this.#pagerNav.className = "pager";
    this.#pagerPrev = document.createElement("button");
    this.#pagerPrev.type = "button";
    this.#pagerPrev.className = "btn btn--tool btn--circle";
    this.#pagerPrev.append(createIcon("chevron-left", { size: "xs" }));
    this.#pagerStatus = createPagerReadout();
    this.#pagerNext = document.createElement("button");
    this.#pagerNext.type = "button";
    this.#pagerNext.className = "btn btn--tool btn--circle";
    this.#pagerNext.append(createIcon("chevron-right", { size: "xs" }));
    this.#pagerNav.append(this.#pagerPrev, this.#pagerStatus.element, this.#pagerNext);

    this.#hudTools = document.createElement("div");
    this.#hudTools.className = "reading-pane__hud-tools";
    this.#hudTools.hidden = true;

    this.#footerRightSlot = document.createElement("div");
    this.#footerRightSlot.className = "reading-pane__footer-right";
    footer.append(footerLeft, this.#pagerNav, this.#hudTools, this.#footerRightSlot);

    this.#readingPane.append(bar, viewport, footer);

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
    const title = document.createElement("h2");
    title.className = "study-pane__title";
    title.append(createIcon("square-check", { size: "sm", tone: "accent" }), "配套练习");
    this.#reviewMistakesBtn = document.createElement("button");
    this.#reviewMistakesBtn.type = "button";
    this.#returnToPracticeBtn = document.createElement("button");
    this.#returnToPracticeBtn.type = "button";
    this.#returnToPracticeBtn.className = "btn btn--link btn--sm";
    this.#returnToPracticeBtn.textContent = "返回练习";
    studyHeader.append(title, this.#reviewMistakesBtn, this.#returnToPracticeBtn);

    this.#studyScroll = document.createElement("section");
    this.#studyScroll.className = "study-pane__scroll";

    this.#practiceFooter = document.createElement("footer");
    this.#practiceFooter.className = "practice-footer";
    const progress = document.createElement("span");
    progress.className = "t-num";
    progress.setAttribute("role", "status");
    progress.append("全书已掌握 ", this.#masteredCount, " / ", this.#questionCount, " 题");
    this.#practiceFooterNav = document.createElement("nav");
    this.#practiceFooterNav.className = "practice-footer__nav";
    const switchLbl = document.createElement("span");
    switchLbl.className = "practice-footer__label";
    switchLbl.setAttribute("aria-hidden", "true");
    this.#practiceFooterPrev = document.createElement("button");
    this.#practiceFooterPrev.type = "button";
    this.#practiceFooterPrev.className = "btn btn--tool btn--circle";
    this.#practiceFooterPrev.append(createIcon("chevron-left", { size: "xs" }));
    this.#practiceFooterNext = document.createElement("button");
    this.#practiceFooterNext.type = "button";
    this.#practiceFooterNext.className = "btn btn--tool btn--circle";
    this.#practiceFooterNext.append(createIcon("chevron-right", { size: "xs" }));
    this.#practiceFooterNav.append(switchLbl, this.#practiceFooterPrev, this.#practiceFooterNext);
    this.#practiceFooter.append(progress, this.#practiceFooterNav);

    this.#practiceNavigation = createPracticeNavigation(
      createIcon,
      (first) =>
        this.#chooseGroup(
          this.#groups.byNumber.get(first),
          undefined,
          this.#groups.ordered.length === 1,
        ),
      (step) => this.#moveQuestion(step),
    );
    this.#practicePanel = document.createElement("section");
    this.#practicePanel.className = "study-content";
    this.#practicePanel.setAttribute("aria-label", "配套练习");
    this.#notesPanel = createNotesPanel({
      read: (material, note) =>
        this.#locateQuoteInBook(material, note.sectionTitle, note.quote, null, note),
      returnToText: () => {
        if (this.#drawerDialog.open) {
          this.#drawerTrigger = this.#readingScroll;
          this.#drawerDialog.requestClose();
        } else {
          this.#collapsed = null;
          this.#syncLayoutControls();
          this.#readingScroll.focus({ preventScroll: true });
        }
      },
      close: () => {
        if (this.#drawerDialog.open) {
          this.#drawerDialog.requestClose();
        } else {
          this.#railNotesBtn.focus({ preventScroll: true });
          this.#toggleTool("notes");
        }
      },
      fallback: () => this.#mobNotesBtn.focus({ preventScroll: true }),
    });
    this.#studyPane.setAttribute("aria-label", "学习面板");
    this.#studyPane.append(this.#practicePanel, this.#notesPanel.element);
    this.#practicePanel.append(
      studyHeader,
      this.#practiceNavigation.element,
      this.#studyScroll,
      this.#practiceFooter,
    );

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

    const railTrack = document.createElement("div");
    railTrack.className = "study-rail__track";
    railTrack.append(this.#railPracticeBtn, this.#railNotesBtn);
    rail.append(railTrack);
    this.#workspace.append(this.#readingPane, expSlot, rail, this.#studyPane);
    shell.append(this.#workspace);

    // === 持久窄屏底栏 ===
    const mobBar = document.createElement("nav");
    mobBar.className = "mobile-study-bar";
    mobBar.setAttribute("aria-label", "学习工具");
    this.#mobPracticeBtn = document.createElement("button");
    this.#mobPracticeBtn.type = "button";
    this.#mobPracticeBtn.className = "btn btn--tool";
    this.#mobPracticeBtn.setAttribute("aria-haspopup", "dialog");
    this.#mobPracticeBtn.append(createIcon("square-check", { size: "sm" }), "练习");
    this.#mobNotesBtn = document.createElement("button");
    this.#mobNotesBtn.type = "button";
    this.#mobNotesBtn.className = "btn btn--tool";
    this.#mobNotesBtn.setAttribute("aria-haspopup", "dialog");
    this.#mobNotesBtn.append(createIcon("pencil-line", { size: "sm" }), "笔记");
    mobBar.append(this.#mobPracticeBtn, this.#mobNotesBtn);

    // === 持久窄屏原生 <dialog closedby="any"> 侧滑抽屉 ===
    this.#drawerDialog = document.createElement("dialog");
    this.#drawerDialog.className = "drawer-dialog";
    this.#drawerDialog.id = "reading-tools-drawer";
    this.#mobPracticeBtn.setAttribute("aria-controls", this.#drawerDialog.id);
    this.#mobNotesBtn.setAttribute("aria-controls", this.#drawerDialog.id);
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
    this.#drawerPracticeBtn.append(createIcon("square-check", { size: "sm" }), "练习");
    this.#drawerNotesBtn = document.createElement("button");
    this.#drawerNotesBtn.type = "button";
    this.#drawerNotesBtn.className = "demo-segment__btn";
    this.#drawerNotesBtn.append(createIcon("pencil-line", { size: "sm" }), "笔记");
    seg.append(this.#drawerPracticeBtn, this.#drawerNotesBtn);
    const drawerClose = document.createElement("button");
    drawerClose.type = "button";
    drawerClose.className = "btn btn--tool btn--circle";
    drawerClose.setAttribute("aria-label", "关闭");
    drawerClose.append(createIcon("close", { size: "sm" }));
    drawerClose.addEventListener("click", () => this.#drawerDialog.requestClose());
    drawerBar.append(seg, drawerClose);

    this.#drawerSlot = document.createElement("div");
    this.#drawerSlot.className = "view-reader";
    const drawerSurface = document.createElement("div");
    drawerSurface.className = "study-drawer-surface";
    drawerSurface.append(drawerBar, this.#drawerSlot);
    this.#drawerDialog.append(drawerSurface);

    this.#root.append(shell, mobBar, this.#drawerDialog);
    this.replaceChildren(this.#root);
  }

  #bindEvents(signal) {
    this.#bindMenu(this.#pdfDispPopover, ".display-option", signal);
    this.#bindMenu(this.#sizePopover, ".demo-segment__btn", signal);
    this.#bindMenu(this.#tocPopover, ".toc-item", signal);
    this.#turns = bindPageTurns(
      this.#readingScroll,
      this.#pageBuffer,
      {
        page: () => {
          const mat = getMaterialById(this.#materialId);
          const state = getState();
          return {
            index: mat?.selectedSectionIndex ?? 0,
            total: mat?.sections.length ?? 0,
            effect: mat?.format === "PDF" && state.pdfMode !== "text" ? state.pdfEffect : "none",
          };
        },
        select: (step) => {
          const mat = getMaterialById(this.#materialId);
          if (mat && !this.#root.hidden) {
            this.#removeExcerpt?.();
            setSectionIndex(mat.id, mat.selectedSectionIndex + step);
          }
        },
        preview: (step) => {
          const mat = getMaterialById(this.#materialId);
          const next = document.createElement("article");
          this.#fillArticle(next, mat, mat.selectedSectionIndex + step, getState());
          return next;
        },
      },
      signal,
    );

    // 框选按钮
    this.#areaSelectBtn.addEventListener(
      "click",
      (event) => {
        window.getSelection()?.removeAllRanges();
        this.#clearSelection();
        this.#turns.cancel();
        this.#areaSelecting = true;
        this.#areaKeys.hidden =
          event.pointerType === "touch" ||
          (event.detail > 0 &&
            this.closest('[data-device="mobile"], [data-device="tablet"]') !== null);
        this.#areaValue = null;
        const mat = getMaterialById(this.#materialId);
        if (mat) {
          this.#syncToolbar(mat, getState());
          this.#syncPdfAreaLayer(mat);
        }
      },
      { signal },
    );

    this.#areaCancelBtn.addEventListener("click", () => this.#cancelArea(), { signal });
    this.#areaFullBtn.addEventListener(
      "click",
      () => this.#captureArea({ left: 0, top: 0, right: PAGE_UNITS, bottom: PAGE_UNITS }),
      { signal },
    );

    const applyMark = (kind) => {
      const mat = getMaterialById(this.#materialId);
      if (!mat || !this.#selectedText) {
        return;
      }
      const quote = this.#selectedText;
      const anchor = this.#selectedAnchor;
      this.#clearSelection(true);
      addAnnotation(mat.id, mat.selectedSectionIndex, quote, kind, anchor);
      this.#readingScroll.focus({ preventScroll: true });
    };
    this.#selHlBtn.addEventListener("click", () => applyMark("highlight"), { signal });
    this.#selUlBtn.addEventListener("click", () => applyMark("underline"), { signal });
    this.#selNoteBtn.addEventListener(
      "click",
      () => {
        const mat = getMaterialById(this.#materialId);
        if (!mat || !this.#selectedText) {
          return;
        }
        const quote = this.#selectedText;
        const range = this.#selectedAnchor;
        const existing = this.#selectedNote(mat);
        this.#clearSelection(true);
        this.#readingScroll.focus({ preventScroll: true });
        window.dispatchEvent(
          new CustomEvent("pl:open-note-dialog", {
            detail: {
              materialId: mat.id,
              id: existing?.id,
              sectionIndex: mat.selectedSectionIndex,
              quote,
              range,
              content: existing?.content || "",
              trigger: this.#readingScroll,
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
        const current = this.#sectionNote(mat);
        window.dispatchEvent(
          new CustomEvent("pl:open-note-dialog", {
            detail: {
              materialId: mat.id,
              sectionIndex: mat.selectedSectionIndex,
              id: current?.id,
              content: current?.content ?? "",
              quote: "",
              trigger: this.#noteBtn,
            },
          }),
        );
      },
      { signal },
    );

    this.#stopPrevious = bindPager(this.#pagerPrev, () => this.#turns.turn(-1), signal);
    this.#stopNext = bindPager(this.#pagerNext, () => this.#turns.turn(1), signal);

    this.#expLeftBtn.addEventListener("click", () => this.#setCollapsed("left"), { signal });
    this.#expRightBtn.addEventListener("click", () => this.#setCollapsed("right"), { signal });
    this.#expRestoreBtn.addEventListener("click", () => this.#setCollapsed(null), { signal });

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
    this.#mobPracticeBtn.addEventListener("click", () => this.#openDrawer("practice"), { signal });
    this.#mobNotesBtn.addEventListener("click", () => this.#openDrawer("notes"), { signal });
    this.#drawerPracticeBtn.addEventListener("click", () => this.#openDrawer("practice"), {
      signal,
    });
    this.#drawerNotesBtn.addEventListener("click", () => this.#openDrawer("notes"), { signal });
    this.#drawerDialog.addEventListener(
      "beforetoggle",
      (event) => {
        // 退场时仍绘制面板，立即将交互交还给正文。
        this.#drawerDialog.inert = event.newState === "closed";
        if (event.newState === "closed" && this.#shownMistake && this.#activeTool === "practice") {
          this.#shownMistake.top = this.#studyScroll.scrollTop;
        }
      },
      { signal },
    );
    this.#drawerDialog.addEventListener(
      "close",
      () => {
        if (this.#drawerDialog.open) {
          return;
        }
        void afterDialogExit(this.#drawerDialog, () => {
          if (!signal.aborted && this.#studyPane.parentElement === this.#drawerSlot) {
            this.#workspace.append(this.#studyPane);
            this.#restoreMistakeScroll();
          }
        });
        this.#drawerTrigger?.focus({ preventScroll: true });
        this.#drawerTrigger = null;
        this.#syncLayoutControls();
      },
      { signal },
    );

    const switchReview = (event) => {
      this.#reviewingMistakes = event.currentTarget === this.#reviewMistakesBtn;
      this.#mistakeDetailNumber = null;
      this.#showReview(this.#materialId);
      if (document.activeElement === document.body) {
        const next = this.#reviewingMistakes ? this.#returnToPracticeBtn : this.#reviewMistakesBtn;
        next.focus({ preventScroll: true });
      }
    };
    this.#reviewMistakesBtn.addEventListener("click", switchReview, { signal });
    this.#returnToPracticeBtn.addEventListener("click", switchReview, { signal });

    // 练习底栏章节切换
    this.#practiceFooterPrev.addEventListener("click", () => this.#stepPracticeSection(-1), {
      signal,
    });
    this.#practiceFooterNext.addEventListener("click", () => this.#stepPracticeSection(1), {
      signal,
    });

    // 按下工具条时不让浏览器先取消选区，否则 click 会落在已隐藏的按钮上。
    this.#selBar.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
    let dragging = false;
    const refreshSelection = () => {
      if (this.#root.hidden || this.#areaSelecting || dragging) {
        return;
      }
      const sel = window.getSelection();
      const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
      const selection = range && readSelection(this.#article, range);
      if (!selection) {
        this.#clearSelection();
        return;
      }
      this.#selectedText = selection.quote;
      this.#selectedRange = range.cloneRange();
      this.#selectedAnchor = selection.range;
      this.#syncSelectionActions();
      this.#positionSelectionBar();
    };
    const release = () => {
      if (dragging) {
        dragging = false;
        refreshSelection();
      }
    };
    document.addEventListener("selectionchange", refreshSelection, { signal });
    document.addEventListener("pointerup", release, { signal });
    document.addEventListener("pointercancel", release, { signal });
    this.#readingScroll.addEventListener(
      "pointerdown",
      (event) => {
        if (!this.#selBar.contains(event.target)) {
          dragging = event.pointerType === "mouse" && event.button === 0;
          this.#clearSelection();
        }
      },
      { signal },
    );
    document.addEventListener(
      "keydown",
      (event) => {
        if (!this.#selectedText || event.defaultPrevented || event.isComposing) {
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          this.#clearSelection(true);
          this.#readingScroll.focus({ preventScroll: true });
        } else if (
          event.key === "Tab" &&
          !event.shiftKey &&
          !this.#selBar.hidden &&
          [document.body, this.#readingScroll].includes(document.activeElement)
        ) {
          event.preventDefault();
          this.#selHlBtn.focus({ preventScroll: true });
        }
      },
      { signal, capture: true },
    );

    this.#readingScroll.addEventListener(
      "scroll",
      () => {
        if (this.#position.moved()) {
          this.#savePosition();
        }
        if (this.#selectedRange) {
          this.#positionSelectionBar();
        }
      },
      { signal },
    );

    const dismissOutside = (event) => {
      if (this.#selectedText && !this.#readingScroll.contains(event.target)) {
        this.#clearSelection(true);
      }
    };
    document.addEventListener("pointerdown", dismissOutside, { signal });
    document.addEventListener("focusin", dismissOutside, { signal });

    window.addEventListener(
      "keydown",
      (event) => {
        if (
          this.#root.hidden ||
          event.key !== "Escape" ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.defaultPrevented ||
          event.isComposing
        ) {
          return;
        }
        if (document.querySelector("dialog[open]") || document.querySelector(":popover-open")) {
          return;
        }
        this.#escapeReader();
      },
      { signal },
    );
  }

  #escapeReader() {
    if (this.#selectedText) {
      this.#clearSelection(true);
      return;
    }
    if (this.#areaSelecting) {
      this.#cancelArea();
      return;
    }
    if (this.#collapsed) {
      this.#setCollapsed(null);
    } else if (this.#activeTool === "notes" && !this.#isNarrow()) {
      this.#toggleTool("notes");
      this.#railNotesBtn.focus({ preventScroll: true });
    }
  }

  #cancelArea() {
    this.#endArea();
    const mat = getMaterialById(this.#materialId);
    if (mat) {
      this.#syncToolbar(mat, getState());
      this.#syncPdfAreaLayer(mat);
      this.#areaSelectBtn.focus({ preventScroll: true });
    }
  }

  #bindMenu(menu, selector, signal) {
    menu.addEventListener(
      "toggle",
      () => {
        if (!menu.matches(":popover-open")) {
          return;
        }
        this.#clearSelection(true);
        const buttons = [...menu.querySelectorAll(selector)];
        const selected = buttons.find((b) => b.matches('[aria-pressed="true"],[aria-current]'));
        (selected ?? buttons[0])?.focus();
      },
      { signal },
    );
    menu.addEventListener(
      "keydown",
      (event) => {
        if (event.isComposing || !event.target.matches(selector)) {
          return;
        }
        const buttons = [...menu.querySelectorAll(selector)];
        const index = buttons.indexOf(event.target);
        const last = buttons.length - 1;
        const next = {
          ArrowLeft: index ? index - 1 : last,
          ArrowUp: index ? index - 1 : last,
          ArrowRight: index === last ? 0 : index + 1,
          ArrowDown: index === last ? 0 : index + 1,
          Home: 0,
          End: last,
        }[event.key];
        if (Number.isInteger(next)) {
          event.preventDefault();
          buttons[next].focus();
        }
      },
      { signal },
    );
  }

  #setCollapsed(side) {
    const previous = this.#collapsed;
    this.#collapsed = side;
    this.#syncLayoutControls();
    const button = side
      ? this.#expRestoreBtn
      : previous === "left"
        ? this.#expLeftBtn
        : this.#expRightBtn;
    button.focus({ preventScroll: true });
  }

  #openDrawer(tool) {
    if (this.#studyPane.parentElement !== this.#drawerSlot) {
      this.#drawerSlot.append(this.#studyPane);
    }
    if (this.#activeTool !== tool) {
      this.#toggleTool(tool);
    }
    if (!this.#drawerDialog.open) {
      this.#drawerTrigger = tool === "notes" ? this.#mobNotesBtn : this.#mobPracticeBtn;
      this.#drawerDialog.showModal();
    }
    this.#restoreMistakeScroll();
    this.#syncLayoutControls();
  }

  #restoreMistakeScroll() {
    if (this.#shownMistake?.top != null && this.#studyScroll.clientHeight) {
      this.#studyScroll.scrollTop = this.#shownMistake.top;
      this.#shownMistake.top = null;
    }
  }

  #clearSelection(clearNative = false) {
    this.#selectedText = "";
    this.#selectedRange = null;
    this.#selectedAnchor = null;
    this.#selBar.hidden = true;
    if (clearNative) {
      window.getSelection()?.removeAllRanges();
    }
  }

  #selectedNote(material) {
    const index = material.selectedSectionIndex;
    const { paragraphs } = material.sections[index];
    return material.notes.find(
      (note) =>
        note.sectionIndex === index &&
        note.quote === this.#selectedText &&
        sameRange(note.range ?? uniqueRange(paragraphs, note.quote), this.#selectedAnchor),
    );
  }

  #syncSelectionActions() {
    const mat = getMaterialById(this.#materialId);
    const active = (style) =>
      markSelection(mat, mat.selectedSectionIndex, style, this.#selectedAnchor).active;
    this.#selHlBtn.textContent = active("highlight") ? "取消高亮" : "高亮";
    this.#selUlBtn.textContent = active("underline") ? "取消下划线" : "下划线";
    this.#selNoteBtn.textContent = this.#selectedNote(mat) ? "编辑笔记" : "记笔记";
  }

  #positionSelectionBar() {
    if (!this.#selectedRange || !this.#selectedText) {
      this.#selBar.hidden = true;
      return;
    }
    this.#selBar.hidden = false;
    const scroll = this.#readingScroll;
    const bounds = scroll.getBoundingClientRect();
    const right = bounds.left + scroll.clientWidth;
    const bottom = bounds.top + scroll.clientHeight;
    const lines = [...this.#selectedRange.getClientRects()].filter(
      (line) =>
        line.width > 0 &&
        line.height > 0 &&
        line.right > bounds.left &&
        line.left < right &&
        line.bottom > bounds.top &&
        line.top < bottom,
    );
    if (!lines.length) {
      this.#selBar.hidden = true;
      return;
    }
    const pad = readCssPx("--space-2");
    const edge = readCssPx("--space-1");
    const width = this.#selBar.offsetWidth;
    const height = this.#selBar.offsetHeight;
    const above = lines[0].top - bounds.top - height - pad;
    const last = lines.at(-1);
    const anchor = above >= edge ? lines[0] : last;
    const center = (Math.max(bounds.left, anchor.left) + Math.min(anchor.right, right)) / 2;
    const left = center - bounds.left - width / 2;
    const x = Math.max(edge, Math.min(left, scroll.clientWidth - width - edge));
    const below = Math.min(last.bottom - bounds.top + pad, scroll.clientHeight - height - edge);
    const y = above >= edge ? above : Math.max(0, below);
    this.#selBar.style.setProperty("--_sel-x", `${scroll.scrollLeft + x}px`);
    this.#selBar.style.setProperty("--_sel-y", `${scroll.scrollTop + y}px`);
  }

  #toggleTool(tool) {
    const mat = getMaterialById(this.#materialId);
    if (!mat) {
      return;
    }
    if (tool === this.#activeTool && this.#collapsed !== "right") {
      if (tool === "practice") {
        this.#collapsed = "right";
        this.#syncLayoutControls();
        return;
      }
      tool = "practice";
    }
    const leavingNotes = this.#activeTool === "notes" && tool === "practice";
    if (tool === "notes" && this.#activeTool !== "notes") {
      this.#beforeNotesCollapsed = this.#collapsed;
      this.#beforeNotes = {
        index: mat.selectedSectionIndex,
        left: this.#readingScroll.scrollLeft,
        top: this.#readingScroll.scrollTop,
        studyTop: this.#studyScroll.scrollTop,
      };
    }
    this.#activeTool = tool;
    if (this.#collapsed === "right") {
      this.#collapsed = null;
    }
    if (leavingNotes) {
      this.#collapsed = this.#beforeNotesCollapsed;
      this.#beforeNotesCollapsed = null;
      const saved = this.#beforeNotes;
      this.#beforeNotes = null;
      if (saved) {
        this.#restorePractice(mat, saved);
        return;
      }
    }
    this.#syncLayoutControls();
    this.#syncStudyPane(mat);
  }

  #restorePractice(mat, saved) {
    this.#removeExcerpt?.();
    if (saved.index !== mat.selectedSectionIndex) {
      setSectionIndex(mat.id, saved.index);
    } else {
      this.#sync();
    }
    this.#readingScroll.scrollTo({ left: saved.left, top: saved.top, behavior: "instant" });
    this.#position.capture();
    this.#studyScroll.scrollTop = saved.studyTop;
    this.#savePosition();
  }
  #chooseGroup(group, number, focus = false) {
    const mat = getMaterialById(this.#materialId);
    if (!mat || !group) {
      return;
    }
    if (group.index !== mat.selectedSectionIndex) {
      this.#removeExcerpt?.();
    }
    this.#pendingReturnNumber = null;
    if (!setPracticePosition(mat.id, group, number)) {
      this.#sync();
    }
    this.#studyScroll.scrollTop = 0;
    if (focus) {
      this.#studyScroll.querySelector(".question-prompt")?.focus({ preventScroll: true });
    }
  }

  #jumpToQuestion(number) {
    this.#chooseGroup(this.#groups.byNumber.get(number), number, true);
  }

  #moveQuestion(step) {
    const mat = getMaterialById(this.#materialId);
    if (!mat) {
      return;
    }
    const group = this.#groups.current(mat.selectedSectionIndex, this.#independent);
    if (!group) {
      return;
    }
    const index = group.questions.indexOf(this.#activeQuestion);
    const question = group.questions[index + step];
    if (question) {
      this.#chooseGroup(group, question.number);
    }
  }

  #stepPracticeSection(delta) {
    const mat = getMaterialById(this.#materialId);
    if (!mat) {
      return;
    }
    const { previous, next } = this.#groups.adjacent(mat.selectedSectionIndex, this.#independent);
    this.#chooseGroup(delta < 0 ? previous : next);
  }

  #readQuestion(material, question) {
    const answer = getMaterialById(material.id)?.answers[question.number];
    this.#locateQuoteInBook(
      material,
      question.section,
      question.quote,
      answer?.result === "wrong" ? question.number : null,
    );
  }

  #locateQuoteInBook(material, sectionTitle, quote, returnQuestionNumber = null, note = null) {
    const targetIdx = note?.sectionIndex ?? this.#groups.positions.get(sectionTitle);
    if (targetIdx == null) {
      return;
    }
    this.#removeExcerpt?.();
    this.#pendingReturnNumber = returnQuestionNumber;
    this.#returnAnswer = getMaterialById(material.id)?.answers[returnQuestionNumber] ?? null;
    if (this.#collapsed === "left") {
      this.#collapsed = null;
    }
    if (this.#drawerDialog.open) {
      this.#drawerTrigger = null;
      this.#drawerDialog.requestClose();
    }
    if (note?.area && getState().pdfMode === "text") {
      setPdfDisplay({ pdfMode: "original" });
    }
    const changed =
      returnQuestionNumber && returnQuestionNumber === this.#mistakeDetailNumber
        ? setPracticePosition(
            material.id,
            this.#groups.byNumber.get(returnQuestionNumber),
            returnQuestionNumber,
          )
        : setSectionIndex(material.id, targetIdx);
    if (!changed) {
      this.#sync();
    }
    window.cancelAnimationFrame(this.#locateFrame);
    this.#locateFrame = window.requestAnimationFrame(() => {
      const section = material.sections[targetIdx];
      if (this.#root.hidden || this.#articleSection !== section) {
        return;
      }
      this.#readingScroll.focus({ preventScroll: true });
      this.#showSource(section.paragraphs, material.format, quote, note);
      this.#position.capture();
      this.#savePosition();
    });
  }

  #showSource(paragraphs, format, quote, note) {
    const source = note
      ? { range: note.range ?? uniqueRange(paragraphs, quote) }
      : questionSource(paragraphs, quote);
    const el = note?.area
      ? [...this.#article.querySelectorAll(".pdf-area-saved")].find(
          (area) => area.dataset.note === note.id,
        )
      : findExcerpt(this.#article, source.range);
    if (el) {
      this.#removeExcerpt = revealExcerpt(this.#article, this.#readingScroll, el);
      return;
    }
    this.#readingScroll.scrollTo(0, 0);
    if (note && !quote) {
      return;
    }
    const unit = format === "PDF" ? "页" : "节";
    const notice = source.notice ?? "无法定位摘录。";
    this.#sourceHint.textContent = `${notice}已定位到本${unit}开头。`;
    this.#sourceHint.hidden = false;
    this.#removeExcerpt = () => {
      this.#sourceHint.hidden = true;
    };
  }

  #syncPracticePosition(mat) {
    if (this.#groupedQuestions !== mat.questions) {
      this.#groupedQuestions = mat.questions;
      this.#groups = groupQuestions(mat);
      this.#beforeNotes = null;
    }
    const { independent, question, candidate } = activePractice(mat, this.#groups);
    this.#independent = independent;
    this.#activeQuestion = question;
    this.#candidateQuestion = candidate;
  }

  #sync() {
    const mat = getMaterialById(this.#materialId);
    if (!mat) {
      navigateTo("/library");
      return;
    }
    this.#syncPracticePosition(mat);
    const state = getState();
    const changed = mat.selectedSectionIndex !== this.#activeSectionIndex;
    this.#activeSectionIndex = mat.selectedSectionIndex;
    if (changed) {
      this.#clearSelection(true);
      this.#endArea();
    }
    this.#syncLayoutControls();
    this.#syncToolbar(mat, state);
    this.#syncArticle(mat, state);
    this.#syncFooter(mat);
    this.#syncStudyPane(mat);
    if (changed) {
      this.#restorePosition(mat.readingPosition);
    }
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

    this.#syncRailButton(this.#railPracticeBtn, "practice", "练习");
    this.#syncRailButton(this.#railNotesBtn, "notes", "笔记");

    this.#mobPracticeBtn.setAttribute(
      "aria-expanded",
      String(this.#drawerDialog.open && this.#activeTool === "practice"),
    );
    this.#mobNotesBtn.setAttribute(
      "aria-expanded",
      String(this.#drawerDialog.open && this.#activeTool === "notes"),
    );
    this.#syncDrawerTabs();
    this.#syncNotesLayout();
  }

  #syncNotesLayout() {
    if (this.#activeTool === "notes") {
      this.#notesPanel.updateLayout(this.#isNarrow(), this.#collapsed === "left");
    }
  }

  #syncRailButton(button, tool, label) {
    const collapsed = this.#collapsed === "right";
    const active = !collapsed && this.#activeTool === tool;
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-expanded", String(active));
    button.tabIndex = active || collapsed ? 0 : -1;
    button.title = (active ? "关闭" : "打开") + label;
  }

  #syncDrawerTabs() {
    this.#drawerPracticeBtn.setAttribute("aria-pressed", String(this.#activeTool === "practice"));
    this.#drawerNotesBtn.setAttribute("aria-pressed", String(this.#activeTool === "notes"));
  }

  #syncToolbar(material, state) {
    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    const isPdf = material.format === "PDF";
    const unit = isPdf ? "页" : "节";
    const page = `第 ${material.selectedSectionIndex + 1} 页`;
    const prefixed = isPdf && page !== section.title && !section.title.startsWith(`${page} · `);
    const title = prefixed ? `${page} · ${section.title}` : section.title;
    if (
      this.#barTitleText.textContent !== title ||
      Boolean(this.#barTitleText.firstElementChild) !== prefixed
    ) {
      if (prefixed) {
        const prefix = document.createElement("span");
        prefix.append(page, " · ");
        this.#barTitleText.replaceChildren(prefix, section.title);
      } else {
        this.#barTitleText.textContent = title;
      }
      this.#barTitleText.title = title;
    }

    const showAreaTool = isPdf && state.pdfMode !== "text";
    const selecting = showAreaTool && this.#areaSelecting;
    this.#areaSelectBtn.hidden = !showAreaTool || selecting;
    this.#areaCancelBtn.hidden = !selecting;
    this.#areaFullBtn.hidden = !selecting;
    this.#areaHintEl.hidden = !selecting;

    this.#syncPdfControls(isPdf, state);
    this.#syncSizeMenu(material, state);

    this.#syncContents(material, isPdf, unit);
  }
  #syncPdfControls(isPdf, state) {
    const isHud = isPdf && state.pdfMode !== "text";
    this.#readingPane.toggleAttribute("data-pdf-hud", isHud);
    this.#hudTools.hidden = !isHud;
    const targetHost = isHud ? this.#hudTools : this.#barGroup;
    if (this.#pdfDispBtn.parentElement !== targetHost) {
      if (this.#pdfDispPopover.matches(":popover-open")) {
        this.#pdfDispPopover.hidePopover();
      }
      if (this.#sizePopover.matches(":popover-open")) {
        this.#sizePopover.hidePopover();
      }
      if (isHud) {
        this.#hudTools.append(
          this.#pdfDispBtn,
          this.#pdfDispPopover,
          this.#sizeBtn,
          this.#sizePopover,
        );
      } else {
        this.#barGroup.insertBefore(this.#pdfDispBtn, this.#tocBtn);
        this.#barGroup.insertBefore(this.#pdfDispPopover, this.#tocBtn);
        this.#barGroup.insertBefore(this.#sizeBtn, this.#tocBtn);
        this.#barGroup.insertBefore(this.#sizePopover, this.#tocBtn);
      }
    }
    this.#pdfDispBtn.hidden = !isPdf;
    if (!isPdf) {
      return;
    }
    const curDisp = DISPLAY_OPTIONS.find((o) => o.mode === state.pdfMode) || DISPLAY_OPTIONS[0];
    updateText(this.#pdfDispBtnLabel, curDisp.short);
    this.#pdfDispBtn.title = `PDF 显示方式 · ${curDisp.label}`;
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
        this.#pdfEffectBtns
          .get(e.key)
          ?.setAttribute("aria-pressed", String(state.pdfEffect === e.key));
      }
      const curEff = EFFECT_OPTIONS.find((e) => e.key === state.pdfEffect) || EFFECT_OPTIONS[0];
      this.#pdfEffectWrap.style.setProperty("--_active", EFFECT_OPTIONS.indexOf(curEff));
      const hint = reduced ? "系统已开启减少动态效果，直接切页" : curEff.hint;
      if (this.#pdfEffectHint.textContent !== hint) {
        this.#pdfEffectHint.textContent = hint;
      }
      this.#pdfNightCheckbox.checked = Boolean(state.pdfNight);
    }
  }

  #syncContents(material, isPdf, unit) {
    // 目录（增量刷新列表）
    this.#tocPopover.setAttribute("aria-label", isPdf ? "页码目录" : "小节目录");
    this.#tocCount.replaceChildren("共 ", String(material.sections.length), " ", unit);
    if (this.#tocSections === material.sections) {
      const previous = this.#tocList.querySelector("[aria-current]");
      previous?.removeAttribute("aria-current");
      this.#tocList.children[material.selectedSectionIndex]?.firstElementChild.setAttribute(
        "aria-current",
        "location",
      );
      return;
    }
    this.#tocSections = material.sections;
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
      const depth = Math.min(4, Math.max(0, depthRaw - 2));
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
        this.#removeExcerpt?.();
        this.#turns.cancel();
        const mat = getMaterialById(this.#materialId);
        if (mat.selectedSectionIndex === idx) {
          this.#readingScroll.scrollTo(0, 0);
          this.#position.capture();
          this.#savePosition();
        } else {
          setSectionIndex(mat.id, idx);
        }
        this.#tocPopover.hidePopover();
        this.#tocBtn.focus({ preventScroll: true });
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
    this.#sizeBtn.title = pdfZoomMode ? "PDF 缩放" : "正文字号";
    this.#sizeBtn.setAttribute("aria-label", pdfZoomMode ? "PDF 缩放" : "正文字号");
    this.#sizeBtnLabel.classList.toggle("t-aa-label", !pdfZoomMode);
    updateText(this.#sizeBtnLabel, pdfZoomMode ? state.pdfZoom : "Aa");
    updateText(this.#sizePopoverTitle, pdfZoomMode ? "PDF 缩放" : "正文字号");
    this.#sizeSeg.setAttribute("aria-label", pdfZoomMode ? "PDF 缩放" : "正文字号");

    const opts = pdfZoomMode ? ZOOM_OPTIONS : FONT_OPTIONS;
    const activeVal = pdfZoomMode ? state.pdfZoom : state.readingFontSize;
    this.#sizeSeg.style.setProperty(
      "--_active",
      opts.findIndex((o) => o.key === activeVal),
    );
    if (this.#sizeOptions === opts) {
      opts.forEach((option, index) => {
        this.#sizeSeg.children[index].setAttribute(
          "aria-pressed",
          String(activeVal === option.key),
        );
      });
      return;
    }
    this.#sizeOptions = opts;
    const btns = document.createDocumentFragment();
    for (const o of opts) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "demo-segment__btn";
      b.setAttribute("aria-pressed", String(activeVal === o.key));
      b.textContent = o.label;
      if (o.key === "100%") {
        b.title = "适宽（100%）";
      }
      b.addEventListener("click", () => {
        if (pdfZoomMode) {
          setPdfDisplay({ pdfZoom: o.key });
        } else {
          setReadingFontSize(o.key);
        }
        this.#sizePopover.hidePopover();
        this.#sizeBtn.focus({ preventScroll: true });
      });
      btns.append(b);
    }
    this.#sizeSeg.replaceChildren(btns);
  }

  #syncArticle(material, state) {
    const section = material.sections[material.selectedSectionIndex];
    const mode = material.format === "PDF" ? state.pdfMode : "text";
    const oldMode = this.#article.dataset.mode ?? "text";
    if (
      mode !== oldMode ||
      this.#articleSection !== section ||
      this.#articleMarks !== material.highlights
    ) {
      this.#removeExcerpt?.();
      this.#articleSection = section;
      this.#articleMarks = material.highlights;
      this.#fillArticle(this.#article, material, material.selectedSectionIndex, state);
      this.#heading = this.#article.querySelector("h1");
    } else if (this.#articleNotes !== material.notes) {
      const index = material.selectedSectionIndex;
      const page = this.#article.querySelector("pl-pdf-page");
      if (page) {
        page.margin = pageMargin(material, index);
      } else if (mode === "text") {
        syncTextNotes(this.#article, material, index);
      }
    }
    this.#articleNotes = material.notes;
    if (mode !== "text") {
      this.#article.dataset.zoom = state.pdfZoom;
      this.#article.dataset.night = String(Boolean(state.pdfNight));
    }
    this.#syncPdfAreaLayer(material);
  }

  #prependPageTitle(section, paragraphs) {
    if (section.paragraphs[0] !== section.title) {
      // 旧原型未将页标题纳入标注区间，保留旧摘录的段落下标。
      const title = document.createElement("p");
      title.className = "reading-page-heading";
      title.textContent = section.title;
      paragraphs.unshift(title);
    }
  }

  #fillArticle(article, material, index, state) {
    const section = material.sections[index];
    const isPdf = material.format === "PDF";
    const isPaper = isPdf && state.pdfMode !== "text";
    const current = article === this.#article;
    article.className = isPaper ? "pdf-page-sheet" : "reading-article t-prose";
    const frag = document.createDocumentFragment();
    const fixed = isPdf && (isPaper || section.illustration === "routing" || section.pdf);
    this.#pageHeader(article, frag, index, state, isPaper, fixed, isPdf);
    const heading = document.createElement(current ? "h1" : "p");
    heading.className = fixed ? "sr-only" : "t-reading-h1";
    heading.tabIndex = -1;
    heading.textContent = section.title;
    frag.append(heading);
    const marks = sectionMarks(material, index);
    if (isPdf) {
      const paragraphs = section.paragraphs.map((text, i) => renderParagraph(text, i, marks));
      this.#appendPage(frag, material, index, paragraphs, isPaper, fixed);
    } else {
      appendIllustrations(frag, section, marks, material.bookDigest);
    }
    article.replaceChildren(frag);
    if (!isPaper && current) {
      syncTextNotes(article, material, index);
    }
  }

  #appendPage(frag, material, index, paragraphs, isPaper, fixed) {
    const section = material.sections[index];
    if (fixed && !section.pdf) {
      this.#prependPageTitle(section, paragraphs);
    }
    if (isPaper) {
      frag.append(createPdfPage(section, paragraphs, pageMargin(material, index), index + 1));
    } else if (!paragraphs.length) {
      frag.append(section.image ? createScannedText(section) : "本页没有可提取的文字。");
    } else {
      frag.append(...paragraphs);
    }
  }

  #pageHeader(article, frag, index, state, isPaper, fixed, isPdf) {
    if (isPaper) {
      article.dataset.zoom = state.pdfZoom;
      article.dataset.mode = state.pdfMode;
      article.dataset.night = String(Boolean(state.pdfNight));
      delete article.dataset.fontSize;
      delete article.dataset.reflow;
      return;
    }
    delete article.dataset.zoom;
    delete article.dataset.mode;
    delete article.dataset.night;
    article.dataset.fontSize = state.readingFontSize;
    article.toggleAttribute("data-reflow", Boolean(fixed));
    if (!fixed) {
      const label = document.createElement("p");
      label.className = "reading-article__section-index";
      label.textContent = `第 ${index + 1} ${isPdf ? "页" : "节"}`;
      frag.append(label);
    }
  }
  #syncPdfAreaLayer(material) {
    const state = getState();
    const zoomed =
      material.format === "PDF" &&
      state.pdfMode === "original" &&
      Number.parseInt(state.pdfZoom, 10) > 100;
    this.#readingScroll.toggleAttribute(
      "data-turn-enabled",
      !zoomed && !this.#areaSelecting && material.sections.length > 1,
    );
    if (material.format !== "PDF" || state.pdfMode === "text") {
      return;
    }
    const current = this.#article.querySelector(".pdf-area-overlay");
    const saved = new Map(
      [...this.#article.querySelectorAll(".pdf-area-saved")].map((box) => [box.dataset.note, box]),
    );
    for (const note of material.notes) {
      if (note.sectionIndex !== material.selectedSectionIndex || !note.area) {
        continue;
      }
      if (!saved.delete(note.id)) {
        const box = document.createElement("span");
        box.className = "pdf-area-saved";
        box.dataset.note = note.id;
        box.setAttribute("aria-hidden", "true");
        box.style.setProperty("--_left", `${note.area.left / 100}%`);
        box.style.setProperty("--_top", `${note.area.top / 100}%`);
        box.style.setProperty("--_width", `${(note.area.right - note.area.left) / 100}%`);
        box.style.setProperty("--_height", `${(note.area.bottom - note.area.top) / 100}%`);
        this.#article.insertBefore(box, current);
      }
    }
    for (const box of saved.values()) {
      box.remove();
    }

    if (!this.#areaSelecting) {
      current?.remove();
      return;
    }
    if (current) {
      return;
    }
    const overlay = document.createElement("button");
    overlay.type = "button";
    overlay.className = "pdf-area-overlay";
    overlay.setAttribute("aria-label", "框选 PDF 区域");
    overlay.setAttribute("aria-describedby", "pdf-area-hint");
    const rectEl = document.createElement("span");
    rectEl.className = "pdf-area-rect";
    rectEl.hidden = true;
    overlay.append(rectEl);

    const applyRect = (area) => {
      rectEl.hidden = false;
      this.#areaValue = area;
      rectEl.style.setProperty("--_left", `${area.left / 100}%`);
      rectEl.style.setProperty("--_top", `${area.top / 100}%`);
      rectEl.style.setProperty("--_width", `${(area.right - area.left) / 100}%`);
      rectEl.style.setProperty("--_height", `${(area.bottom - area.top) / 100}%`);
    };
    if (this.#areaValue) {
      applyRect(this.#areaValue);
    }

    const toPoint = (event) => {
      const b = overlay.getBoundingClientRect();
      const clamp = (f) => Math.round(PAGE_UNITS * Math.min(1, Math.max(0, f)));
      return {
        x: clamp((event.clientX - b.left) / b.width),
        y: clamp((event.clientY - b.top) / b.height),
      };
    };

    overlay.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) {
        return;
      }
      overlay.setPointerCapture(event.pointerId);
      this.#areaDragAnchor = toPoint(event);
      this.#areaValue = null;
      rectEl.hidden = true;
    });
    overlay.addEventListener("lostpointercapture", () => {
      this.#areaDragAnchor = null;
    });
    overlay.addEventListener("pointercancel", () => {
      rectEl.hidden = true;
      this.#areaValue = null;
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
      if (!this.#areaDragAnchor || !overlay.hasPointerCapture(event.pointerId)) {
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
      const bounds = overlay.getBoundingClientRect();
      if (
        (area.right - area.left) * bounds.width >= 5 * PAGE_UNITS &&
        (area.bottom - area.top) * bounds.height >= 5 * PAGE_UNITS
      ) {
        this.#captureArea(area);
      } else {
        this.#areaValue = null;
        rectEl.hidden = true;
      }
    });
    overlay.addEventListener("keydown", (event) => {
      this.#adjustArea(event, applyRect);
    });
    overlay.addEventListener("click", (event) => {
      // 键盘与辅助技术使用原生按钮激活，指针只在拖动完成后确认。
      if (event.detail === 0) {
        this.#captureArea(this.#areaValue ?? INITIAL_AREA);
      }
    });

    this.#article.append(overlay);
    overlay.focus({ preventScroll: true });
  }

  #captureArea(area) {
    const material = getMaterialById(this.#materialId);
    if (!material || !this.#areaSelecting) {
      return;
    }
    const sectionIndex = material.selectedSectionIndex;
    const existing = material.notes.find(
      (note) =>
        note.sectionIndex === sectionIndex &&
        note.area &&
        note.area.left === area.left &&
        note.area.top === area.top &&
        note.area.right === area.right &&
        note.area.bottom === area.bottom,
    );
    this.#endArea();
    this.#syncToolbar(material, getState());
    this.#syncPdfAreaLayer(material);
    window.dispatchEvent(
      new CustomEvent("pl:open-note-dialog", {
        detail: {
          ...existing,
          materialId: material.id,
          sectionIndex,
          area,
          trigger: this.#areaSelectBtn,
        },
      }),
    );
  }

  #adjustArea(event, applyRect) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    ) {
      return;
    }
    event.preventDefault();
    this.#areaKeys.hidden = false;
    const area = this.#areaValue || { ...INITIAL_AREA };
    const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
    const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -200 : 200;
    const start = horizontal ? "left" : "top";
    const end = horizontal ? "right" : "bottom";
    const min = event.shiftKey ? area[start] + 200 - area[end] : -area[start];
    const delta = Math.max(min, Math.min(PAGE_UNITS - area[end], step));
    applyRect({
      ...area,
      [start]: area[start] + (event.shiftKey ? 0 : delta),
      [end]: area[end] + delta,
    });
  }
  #sectionNote(material) {
    return material.notes.find(
      (note) => note.sectionIndex === material.selectedSectionIndex && !note.area && !note.quote,
    );
  }

  #syncFooter(material) {
    updateText(this.#noteBtn.lastChild, this.#sectionNote(material) ? "编辑笔记" : "记笔记");
    const isPdf = material.format === "PDF";
    const unit = isPdf ? "页" : "节";
    this.#pagerNav.setAttribute("aria-label", isPdf ? "教材页码" : "教材小节");
    this.#pagerPrev.setAttribute("aria-label", `上一${unit}`);
    const focused = document.activeElement;
    this.#pagerPrev.disabled = material.selectedSectionIndex <= 0;
    this.#pagerStatus.update(
      material.selectedSectionIndex + 1,
      material.sections.length,
      "",
      ` ${unit}`,
    );
    this.#pagerNext.setAttribute("aria-label", `下一${unit}`);
    this.#pagerNext.disabled = material.selectedSectionIndex >= material.sections.length - 1;

    if ((focused === this.#pagerPrev || focused === this.#pagerNext) && focused.disabled) {
      this.#pagerStatus.status.focus({ preventScroll: true });
    }
    const activeQuestion = this.#mistakeDetailNumber
      ? material.questions.find((item) => item.number === this.#mistakeDetailNumber)
      : this.#activeQuestion;
    this.#syncQuestionLink(material, activeQuestion);
  }

  #syncQuestionLink(material, activeQuestion) {
    const current = this.#footerRightSlot.firstElementChild;
    const returnNumber = this.#pendingReturnNumber;
    if (returnNumber === null || returnNumber !== activeQuestion?.number) {
      this.#sourceHint.hidden = true;
    }
    if (returnNumber !== null) {
      if (current?.dataset.returnNumber === String(returnNumber)) {
        return;
      }
      const retBtn = document.createElement("button");
      retBtn.type = "button";
      retBtn.className = "btn btn--link btn--sm return-question";
      retBtn.dataset.returnNumber = String(returnNumber);
      const label = document.createElement("span");
      const longRet = document.createElement("span");
      longRet.className = "reading-pane__footer-long";
      longRet.textContent = "重答";
      label.append("回第 ", String(returnNumber), " 题", longRet);
      retBtn.append(label);
      retBtn.addEventListener("click", () => this.#retryMistake(this.#materialId, returnNumber));
      this.#footerRightSlot.replaceChildren(retBtn);
      return;
    }
    if (!activeQuestion || this.#groups.byNumber.get(activeQuestion.number)?.index == null) {
      current?.remove();
      return;
    }
    // 同一入口在翻题后指向新题，保留按钮及其焦点，只更新定位目标。
    const locate = () => this.#readQuestion(material, activeQuestion);
    if (current?.classList.contains("reading-source-link")) {
      current.onclick = locate;
      return;
    }
    const locateBtn = document.createElement("button");
    locateBtn.type = "button";
    locateBtn.className = "btn btn--link btn--sm reading-source-link";
    locateBtn.setAttribute("aria-label", "定位到当前题目出处");
    const label = document.createElement("span");
    const longLoc = document.createElement("span");
    longLoc.className = "reading-pane__footer-long";
    longLoc.textContent = "到当前题目";
    label.append("定位", longLoc, "出处");
    locateBtn.append(label);
    locateBtn.onclick = locate;
    this.#footerRightSlot.replaceChildren(locateBtn);
  }

  #syncAnswer(material) {
    this.#syncPracticePosition(material);
    if (
      this.#pendingReturnNumber !== null &&
      material.answers[this.#pendingReturnNumber] !== this.#returnAnswer
    ) {
      this.#pendingReturnNumber = null;
      this.#syncFooter(material);
    }
    this.#syncStudyPane(material);
  }

  #syncStudyScroll(question, review) {
    const empty = !review && !question;
    const page = review ? `review-${this.#mistakeDetailNumber ?? "list"}` : (question ?? "empty");
    // 同一题切换面板、提交或重答时保留当前滚动区。
    if (this.#studyPage !== null && this.#studyPage !== page) {
      const scroll = document.createElement("section");
      scroll.className = "study-pane__scroll";
      this.#studyScroll.replaceWith(scroll);
      this.#studyScroll = scroll;
      this.#shownMistake = null;
    }
    this.#studyPage = page;
    this.#studyScroll.classList.toggle("review-scroll", review);
    this.#studyScroll.classList.toggle("empty-scroll", empty);
    this.#studyScroll.setAttribute("aria-label", review ? "错题回看" : "练习内容");
    this.#studyScroll.tabIndex = review || empty ? -1 : 0;
  }

  #syncStudyPane(material) {
    this.#studyPane.dataset.tool = this.#activeTool;
    const practice = this.#activeTool === "practice";
    this.#practicePanel.hidden = !practice;
    this.#notesPanel.element.hidden = practice;
    if (!practice) {
      this.#notesPanel.update(material, this.#abort.signal);
      return;
    }
    const summary = getPracticeSummary(material);
    const question = this.#reviewingMistakes ? null : this.#activeQuestion;
    this.#syncStudyScroll(question, this.#reviewingMistakes);
    this.#practiceNavigation.element.hidden = this.#reviewingMistakes || !material.questions.length;
    this.#studyHeading(material, summary);
    if (this.#reviewingMistakes) {
      this.#practiceFooter.hidden = true;
      this.#renderMistakesPanel(material);
      return;
    }

    this.#renderPracticePanel(material, summary, question);
    this.#syncPracticeFooter(material, summary);
  }

  #syncPracticeFooter(material, summary) {
    const showFooter = material.questions.length > 0;
    this.#practiceFooter.hidden = !showFooter;
    if (!showFooter) {
      return;
    }
    const unit = material.format === "PDF" && !this.#independent ? "页" : "节";
    updateText(this.#masteredCount, String(summary.mastered));
    updateText(this.#questionCount, String(summary.total));
    this.#practiceFooterNav.setAttribute("aria-label", unit === "页" ? "练习页码" : "练习章节");
    const direction = unit === "页" ? "页码" : "章节";
    const switchLabel = this.#practiceFooterNav.firstElementChild;
    if (switchLabel.textContent !== `切换${direction}`) {
      switchLabel.replaceChildren("切换", direction);
    }
    const { previous, next } = this.#groups.adjacent(
      material.selectedSectionIndex,
      this.#independent,
    );
    for (const [button, label, group] of [
      [this.#practiceFooterPrev, `上一${unit}练习`, previous],
      [this.#practiceFooterNext, `下一${unit}练习`, next],
    ]) {
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-disabled", String(!group));
      button.title = group?.title ?? label;
      button.tabIndex = group ? 0 : -1;
    }
  }

  #studyHeading(material, summary) {
    const hasQuestions = material.questions.length > 0;
    this.#returnToPracticeBtn.hidden = !hasQuestions || !this.#reviewingMistakes;
    this.#reviewMistakesBtn.hidden = !hasQuestions || this.#reviewingMistakes;
    this.#reviewMistakesBtn.className =
      summary.mistakes > 0 ? "btn btn--link btn--sm" : "btn btn--link-muted btn--sm";
    updateText(this.#reviewMistakesBtn, `错题回看（${summary.mistakes}）`);
  }

  #retryMistake(materialId, number) {
    this.#pendingReturnNumber = null;
    this.#mistakeDetailNumber = null;
    this.#activeTool = "practice";
    this.#reviewingMistakes = false;
    if (this.#collapsed === "right") {
      this.#collapsed = null;
    }
    this.#jumpToQuestion(number);
    if (!getMaterialById(materialId)?.answers[number]?.retrying) {
      startRetryQuestion(materialId, number);
    }
    if (this.#isNarrow() && !this.#drawerDialog.open) {
      this.#openDrawer("practice");
    }
    this.#studyScroll.querySelector(".question-prompt")?.focus({ preventScroll: true });
  }

  #showReview(materialId) {
    this.#pendingReturnNumber = null;
    const material = getMaterialById(materialId);
    this.#syncFooter(material);
    this.#syncStudyPane(material);
    this.#studyScroll.scrollTop = 0;
    this.#studyScroll.querySelector("h3")?.focus({ preventScroll: true });
  }

  #emptyGroup(material, unit) {
    const empty = document.createElement("div");
    empty.className = "study-empty";
    empty.append(
      createIcon("square-check", { size: "xl", tone: "muted" }),
      Object.assign(document.createElement("p"), { textContent: `本${unit}暂无练习` }),
    );
    const { previous, next } = this.#groups.adjacent(
      material.selectedSectionIndex,
      this.#independent,
    );
    const target = next ?? previous;
    if (target) {
      const go = document.createElement("button");
      go.type = "button";
      go.className = "btn btn--link";
      go.textContent =
        target.index === null
          ? "进入独立练习"
          : `前往${next ? "下一" : "上一"}个有练习的${unit === "页" ? "页面" : "小节"}`;
      go.addEventListener("click", () => this.#chooseGroup(target, undefined, true));
      empty.append(go);
    }
    this.#studyScroll.replaceChildren(empty);
  }
  #renderPracticePanel(material, summary, question) {
    if (material.questions.length === 0) {
      const empty = document.createElement("div");
      empty.className = "study-empty";
      const aiPromptBtn = document.createElement("button");
      aiPromptBtn.type = "button";
      aiPromptBtn.className = "btn btn--link btn--xs answer-ai";
      aiPromptBtn.textContent = "AI 出题提示词";
      aiPromptBtn.addEventListener("click", () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-ai-prompt", {
            detail: {
              title: "AI 出题提示词",
              description:
                "把提示词和教材一起发给 AI，将返回的 JSON 保存为 .json 文件，再作为配套题库导入。",
              content: AI_QUIZ_PROMPT,
              trigger: aiPromptBtn,
            },
          }),
        );
      });
      const back = document.createElement("a");
      setRouteLink(back, "/library");
      back.className = "btn btn--link btn--sm";
      back.textContent = "前往资料库添加题库";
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
    const active = this.#groups.current(material.selectedSectionIndex, this.#independent);
    const activePool = active?.questions ?? [];
    const indexInPool = activePool.findIndex((q) => q.number === question?.number);
    const unit = material.format === "PDF" && !this.#independent ? "页" : "节";
    this.#practiceNavigation.update(this.#groups.ordered, active, section, indexInPool, unit);

    if (!question) {
      this.#emptyGroup(material, unit);
      return;
    }

    const previous = this.#studyScroll.querySelector(".question-card");
    const next = this.#groups.adjacent(material.selectedSectionIndex, this.#independent).next;
    const nextQuestion = activePool[indexInPool + 1]?.number ?? next?.first;
    const before = previous && { ...previous.dataset };
    const card = buildQuestionCard({
      previous,
      material,
      question,
      candidate: this.#candidateQuestion,
      activePool,
      nextQuestion,
      finished: summary.finished,
      independent: this.#independent,
      jump: (number) => this.#jumpToQuestion(number),
      locate: this.#independent ? null : () => this.#readQuestion(material, question),
      signal: this.#abort.signal,
    });
    if (previous !== card) {
      this.#studyScroll.replaceChildren(card);
    }
    this.#focusAnswer(before);
  }

  #focusAnswer(previous) {
    const current = this.#studyScroll.querySelector(".question-card");
    if (previous?.number !== current.dataset.number) {
      this.#studyScroll.scrollTop = 0;
      return;
    }
    if (previous.reviewing !== current.dataset.reviewing) {
      const reviewing = current.dataset.reviewing === "true";
      const target = current.querySelector(
        reviewing ? ".answer-feedback, .answer-compare" : "input:checked, .answer-input:enabled",
      );
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: reviewing ? "start" : "nearest" });
    } else if (previous.result === "pending_eval" && current.dataset.result !== "pending_eval") {
      current.querySelector(".question-actions .btn--primary")?.focus();
    }
  }

  #renderMistakesPanel(material) {
    const frag = document.createDocumentFragment();
    const mistakes = material.questions.filter(
      (q) => material.answers[q.number]?.result === "wrong",
    );
    const detailQ =
      this.#mistakeDetailNumber !== null
        ? mistakes.find((q) => q.number === this.#mistakeDetailNumber)
        : null;

    if (detailQ) {
      this.#showMistake(material, detailQ, frag);
      return;
    }

    const heading = document.createElement("h3");
    heading.tabIndex = -1;
    heading.className = "mistake-heading";
    heading.append("错题列表 · ", String(mistakes.length), " 题待订正");
    frag.append(heading);
    if (mistakes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "study-empty";
      empty.append(
        createIcon("square-check", { size: "xl" }),
        Object.assign(document.createElement("p"), { textContent: "暂无错题" }),
      );
      frag.append(empty);
      this.#studyScroll.replaceChildren(frag);
      return;
    }

    const list = document.createElement("ul");
    list.className = "mistake-list";
    for (const q of mistakes) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "mistake-list-item";
      const body = document.createElement("span");
      body.className = "mistake-list-item__body";
      const meta = document.createElement("span");
      meta.className = "mistake-list-item__meta";
      meta.append(
        "第 ",
        String(q.number),
        " 题 · ",
        TYPE_LABELS[q.type] || "错题",
        " · ",
        q.section,
      );
      body.append(
        meta,
        Object.assign(document.createElement("span"), {
          className: "mistake-list-item__prompt",
          textContent: q.prompt,
        }),
      );
      item.append(body, createIcon("chevron-right", { size: "xs", tone: "muted" }));
      item.addEventListener("click", () => {
        this.#mistakeDetailNumber = q.number;
        this.#showReview(material.id);
      });
      const row = document.createElement("li");
      row.append(item);
      list.append(row);
    }
    frag.append(list);
    this.#studyScroll.replaceChildren(frag);
  }

  #showMistake(material, detailQ, frag) {
    const rec = material.answers[detailQ.number];
    // 定位原文、切换小节或修改笔记时，保留同一份错题详情的展开状态、焦点和滚动位置。
    if (this.#shownMistake?.question === detailQ && this.#shownMistake.record === rec) {
      return;
    }
    this.#shownMistake = { question: detailQ, record: rec };
    const topBar = document.createElement("div");
    topBar.className = "question-meta-bar";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "btn btn--link btn--sm";
    backBtn.append(createIcon("chevron-left", { size: "xs" }), "错题列表");
    backBtn.addEventListener("click", () => {
      this.#mistakeDetailNumber = null;
      this.#showReview(material.id);
    });
    const number = document.createElement("span");
    number.append("第 ", String(detailQ.number), " 题 · ", TYPE_LABELS[detailQ.type] || "错题");
    topBar.append(
      backBtn,
      number,
      Object.assign(document.createElement("span"), {
        textContent: detailQ.section,
        title: detailQ.section,
      }),
    );

    const prompt = Object.assign(document.createElement("h3"), {
      className: "question-prompt",
      tabIndex: -1,
      textContent: detailQ.prompt,
    });

    const dl = document.createElement("dl");
    dl.className = "mistake-record-dl";
    dl.append(
      Object.assign(document.createElement("dt"), { textContent: "我的作答" }),
      Object.assign(document.createElement("dd"), {
        textContent: submittedText(detailQ, rec.submitted),
      }),
      Object.assign(document.createElement("dt"), {
        className: "mistake-record-dl__sep",
        textContent: "参考答案",
      }),
      Object.assign(document.createElement("dd"), {
        textContent: referenceText(detailQ),
      }),
    );
    if (detailQ.explanation) {
      dl.append(
        Object.assign(document.createElement("dt"), { textContent: "解析" }),
        Object.assign(document.createElement("dd"), { textContent: detailQ.explanation }),
      );
    }

    frag.append(topBar, prompt, dl);

    this.#appendHistory(rec, frag, detailQ);
    const actions = document.createElement("div");
    actions.className = "question-actions";
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn--primary";
    retryBtn.textContent = rec.retrying ? "继续作答" : "重新作答";
    retryBtn.addEventListener("click", () => this.#retryMistake(material.id, detailQ.number));
    actions.append(retryBtn);
    if (this.#groups.byNumber.get(detailQ.number)?.index != null) {
      const readBtn = document.createElement("button");
      readBtn.type = "button";
      readBtn.className = "btn btn--link";
      readBtn.append(createIcon("book", { size: "xs" }), "回看原文");
      readBtn.addEventListener("click", () => this.#readQuestion(material, detailQ));
      actions.append(readBtn);
    } else {
      actions.append(
        Object.assign(document.createElement("span"), {
          className: "study-caption",
          textContent: "独立练习",
        }),
      );
    }
    actions.append(answerPromptButton(material, detailQ, "mistake"));
    frag.append(actions);
    this.#studyScroll.replaceChildren(frag);
  }
  #appendHistory(rec, frag, question) {
    if (Array.isArray(rec.history) && rec.history.length > 0) {
      const details = document.createElement("details");
      details.className = "mistake-history";
      const summary = document.createElement("summary");
      summary.append("历史作答（", String(rec.history.length), " 次）");
      const ol = document.createElement("ol");
      ol.className = "mistake-history__list";
      rec.history.toReversed().forEach((h) => {
        this.#appendAttempt(h, question, ol);
      });
      details.append(summary, ol);
      frag.append(details);
    }
  }
  #appendAttempt(h, question, ol) {
    const li = document.createElement("li");
    const round = h.round;
    const label = h.result === "correct" ? "答对" : h.result === "wrong" ? "答错" : "未自评";
    const caption = document.createElement("p");
    caption.className = "t-caption";
    caption.append("第 ", String(round), " 次 · ", label);
    li.append(
      caption,
      Object.assign(document.createElement("p"), {
        className: "mistake-history__val",
        textContent: submittedText(question, h.value),
      }),
    );
    ol.append(li);
  }
}

export function registerReaderView() {
  if (!customElements.get("pl-reader-view")) {
    customElements.define("pl-reader-view", PlReaderView);
  }
}
