import { setFeedbackRole } from "../ui/feedback.js";
import { removeWithUndo } from "../annotation-actions.js";
import { afterOverlayExit } from "../dialog.js";
import { createIcon } from "../icons.js";
import { appendIllustrations, createScannedText } from "../illustration.js";
import { quizLabels } from "../library-data.js";
import { createAreaSelection } from "../pdf-area-selection.js";
import { copyClip } from "../pdf-clip.js";
import { createPdfDisplayMenu, FONT_OPTIONS } from "../pdf-display-menu.js";
import { createPdfInk } from "../pdf-ink.js";
import { createClipArea, createPdfPage, preloadPdfPage } from "../pdf-page.js";
import {
  createPagerReadout,
  createPracticeNavigation,
  groupQuestions,
} from "../practice-navigation.js";
import { activePractice } from "../practice-progress.js";
import { targetQuestion } from "../practice-target.js";
import { createReadingDirectory } from "../reading-directory.js";
import { pageMargin, syncTextNotes } from "../reading-margin.js";
import { createReadingNoteMenu } from "../reading-note-menu.js";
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
import { parseQuizJson, readQuizText } from "../quiz.js";
import { navigateTo, setRouteLink } from "../router.js";
import {
  addAnnotation,
  addQuizzes,
  getActiveQuiz,
  getMaterialById,
  getMaterialQuizzes,
  getPracticeSummary,
  getQuizSummary,
  getState,
  setActiveQuiz,
  setPdfDisplay,
  setPracticePosition,
  setReadingFontSize,
  setReadingPosition,
  setSectionIndex,
  startRetryQuestion,
  subscribe,
} from "../store.js";
import { markSelection } from "../text-marks.js";
import { nameParts } from "./library-name.js";
import { AI_QUIZ_PROMPT } from "./pl-dialogs.js";
import {
  answerPromptButton,
  buildQuestionCard,
  displayPrompt,
  displayTypeLabel,
  referenceText,
  submittedText,
  syncDraftStatus,
} from "./practice-card.js";
import { chooseQuizAdditions } from "./quiz-duplicates.js";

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
  #areaSelection = null;
  #areaMode = null;
  #areaPage = null;
  #sourceHint = null;
  #displayMenu = null;
  #ink = null;
  #inkActive = false;
  #inkVisible = true;
  #temporaryMarksAnnounced = false;
  #strikes = new Map();
  #sizeBtn = null;
  #sizePopover = null;
  #sizeSeg = null;
  #tocBtn = null;
  #directory = null;
  #readingScroll = null;
  #position = null;
  #article = null;
  #selBar = null;
  #selHlBtn = null;
  #selUlBtn = null;
  #selStrikeBtn = null;
  #selNoteBtn = null;
  #noteMenu = null;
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
  #studyStaticTitle = null;
  #quizSwitchTrigger = null;
  #quizSwitchName = null;
  #quizSwitchCount = null;
  #quizSwitchPopover = null;
  #quizSwitchList = null;
  #readerQuizInput = null;
  #readerQuizRequest = null;
  #readerQuizProgress = null;
  #readerQuizError = null;
  #readerQuizErrorText = null;
  #reviewMistakesBtn = null;
  #mistakeCount = document.createElement("span");
  #returnToPracticeBtn = null;
  #studyScroll = null;
  #studyPage = null;
  #shownMistake = null;
  #practicePanel = null;
  #practiceFooter = null;
  #masteryPrefix = document.createTextNode("全书已掌握 ");
  #masteredCount = document.createTextNode("");
  #questionCount = document.createTextNode("");
  #mobPracticeBtn = null;
  #drawerDialog = null;
  #drawerSlot = null;
  #drawerTrigger = null;
  #heading = null;
  #collapsedHeading = null;
  #activeSectionIndex = -1;
  #areaValue = null;

  #materialId = null;
  #reviewScope = null;
  #mistakeDetailNumber = null;
  #mistakeListTop = 0;
  #pendingReturnNumber = null;
  #returnAnswer = null;
  #collapsed = null; // null | "left" | "right"
  #activeQuestion = null;
  #candidateQuestion = null;
  #selectedText = "";
  #selectedRange = null;
  #selectedAnchor = null;
  #practiceNavigation = null;
  #groups = null;
  #groupedQuestions = null;
  #independent = null;
  #readingViewport = null;
  #prevBuffer = null;
  #nextBuffer = null;
  #turns = null;
  #stopPrevious = null;
  #stopNext = null;
  #articleSection = null;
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

    this.#ink = createPdfInk({
      onDone: () => this.#toggleInk(false),
      onTool: (tool) => this.#useTool(tool),
      onAction: (action) => {
        if (action === "clear") {
          this.#clearArea();
        } else if (action === "page-note") {
          this.#openPageInkNote();
        } else {
          this.#captureArea(action);
        }
      },
    });
    this.#ink.toolbar.hidden = true;
    this.#ink.setVisible(this.#inkVisible);
    this.#readingPane.append(this.#ink.toolbar);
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
      this.#position.align();
      this.#turns?.realign();
      if (this.#selectedRange) {
        this.#positionSelectionBar();
      }
      if (this.#areaValue) {
        this.#positionAreaActions();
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
        case "answer":
          if (this.#readerQuizRequest) {
            this.#readerQuizRequest.keepActive = true;
          }
          if (meta.reason === "answer") {
            this.#syncAnswer(mat);
          }
          return;
        case "pdf-display":
          this.#syncToolbar(mat, state);
          this.#turns.cancel();
          this.#syncArticle(mat, state);
          this.#position.capture();
          return;
        case "reading-font":
          this.#syncToolbar(mat, state);
          this.#article.dataset.fontSize = state.readingFontSize;
          return;
        case "note-draft":
          return;
        case "annotation-undo":
          this.#sync();
          this.#noteMenu.refresh();
          this.#position.capture();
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
    this.#ink.destroy();
    this.#ink.toolbar.remove();
    this.#inkActive = false;
    this.#articleSection = null;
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

  open(materialId, panel = null, shouldFocusHeading = false, target = null) {
    if (target) {
      setActiveQuiz(materialId, target.quizId, { persist: target.persist });
    }
    const material = getMaterialById(materialId);
    if (!material) {
      navigateTo("/library");
      return;
    }
    this.#noteMenu.close();
    if (this.#materialId !== materialId) {
      this.#setReaderQuizRequest(null);
      this.#setReaderQuizError("");
      this.#inkActive = false;
      this.#ink.setActive(false);
      this.#clearSelection(true);
      this.#endArea();
      this.#articleSection = null;
      this.#materialId = materialId;
      this.#collapsed = null;
      this.#activeSectionIndex = material.selectedSectionIndex;
    }
    this.#removeExcerpt?.();
    this.#pendingReturnNumber = null;
    this.#mistakeDetailNumber = null;
    this.#reviewScope = panel === "mistakes" ? "book" : null;
    if (panel === "notes" && this.#drawerDialog.open) {
      this.#drawerTrigger = null;
      this.#drawerDialog.requestClose();
    }
    if (panel && this.#collapsed === (panel === "notes" ? "left" : "right")) {
      this.#collapsed = null;
    }
    this.#root.hidden = false;
    this.#sync();
    if (target) {
      this.#chooseGroup(this.#groups.byNumber.get(target.number), target.number, false, {
        persist: target.persist,
      });
    } else {
      this.#restorePosition(material.readingPosition);
    }
    if (panel === "notes") {
      this.#noteMenu.showBook();
    } else if (panel && this.#isNarrow()) {
      this.#openDrawer();
    } else if (shouldFocusHeading) {
      const title = this.#collapsedHeading.checkVisibility() ? this.#collapsedHeading : this.#heading;
      title.focus({ preventScroll: true });
    }
  }

  hide() {
    if (this.#root.hidden) {
      return;
    }
    this.#noteMenu.close();
    this.#setReaderQuizRequest(null);
    this.#removeExcerpt?.();
    this.#turns.cancel();
    this.#inkActive = false;
    this.#ink.setActive(false);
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
    this.#areaSelection?.clear();
    this.#areaSelection?.element.remove();
    this.#areaSelection = null;
  }

  #buildShell() {
    this.#root = document.createElement("div");
    this.#root.className = "view-reader";
    this.#root.hidden = true;

    const shell = document.createElement("div");
    shell.className = "reader-shell";

    this.#workspace = document.createElement("div");
    this.#workspace.className = "reader-workspace";
    this.#collapsedHeading = document.createElement("h1");
    this.#collapsedHeading.tabIndex = -1;
    this.#collapsedHeading.className = "reader-workspace__title sr-only";
    this.#workspace.append(this.#collapsedHeading);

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

    this.#areaMode = document.createElement("div");
    this.#areaMode.className = "pdf-area-mode";
    this.#areaMode.hidden = true;
    this.#areaPage = document.createElement("span");
    this.#areaPage.className = "pdf-area-page";
    this.#areaMode.append(createIcon("pen-tool", { tone: "accent" }), "批注", this.#areaPage);

    this.#displayMenu = createPdfDisplayMenu({
      onVisibility: (visible) => {
        if (!visible && this.#inkActive) {
          this.#toggleInk(false, false);
        }
        this.#inkVisible = visible;
        this.#ink.setVisible(visible);
        this.#readingPane.toggleAttribute("data-annotations-hidden", !visible);
      },
    });

    // 非 PDF 教材保留独立的字号入口。
    const sizeId = "reader-size-popover";
    this.#sizeBtn = document.createElement("button");
    this.#sizeBtn.type = "button";
    this.#sizeBtn.className = "btn btn--tool btn--sm size-anchor-btn";
    this.#sizeBtn.setAttribute("popovertarget", sizeId);
    const sizeBtnLabel = document.createElement("span");
    sizeBtnLabel.className = "t-aa-label";
    sizeBtnLabel.textContent = "Aa";
    this.#sizeBtn.append(sizeBtnLabel);

    this.#sizePopover = document.createElement("div");
    this.#sizePopover.id = sizeId;
    this.#sizePopover.setAttribute("popover", "auto");
    this.#sizePopover.className = "popover-panel popover-panel--size";
    const sizePopoverTitle = document.createElement("p");
    sizePopoverTitle.className = "popover-label";
    this.#sizeSeg = document.createElement("div");
    this.#sizeSeg.className = "demo-segment";
    this.#sizeSeg.setAttribute("role", "group");
    sizePopoverTitle.textContent = "正文字号";
    this.#sizeSeg.setAttribute("aria-label", "正文字号");
    this.#sizeBtn.title = "正文字号";
    this.#sizeBtn.setAttribute("aria-label", "正文字号");
    for (const { key, label } of FONT_OPTIONS) {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "demo-segment__btn";
      option.textContent = label;
      option.addEventListener("click", () => {
        setReadingFontSize(key);
        this.#sizePopover.hidePopover();
        this.#sizeBtn.focus({ preventScroll: true });
      });
      this.#sizeSeg.append(option);
    }
    this.#sizePopover.append(sizePopoverTitle, this.#sizeSeg);

    // 持久目录 Popover
    this.#tocBtn = document.createElement("button");
    this.#tocBtn.type = "button";
    this.#tocBtn.className = "btn btn--tool btn--sm toc-anchor-btn";
    this.#tocBtn.append(createIcon("list", { size: "xs" }), "目录");

    this.#directory = createReadingDirectory(this.#tocBtn, {
      onOpen: () => this.#clearSelection(true),
      onChoose: (index) => this.#chooseSection(index),
    });

    this.#sourceHint = document.createElement("p");
    this.#sourceHint.className = "reading-source-hint t-caption";
    setFeedbackRole(this.#sourceHint);
    this.#sourceHint.hidden = true;

    barGroup.append(this.#sizeBtn, this.#sizePopover, this.#tocBtn, this.#directory.popover);
    bar.append(titleWrap, this.#areaMode, barGroup, this.#sourceHint);

    // 正文滚动容器 + 持久划词浮动条
    this.#readingScroll = document.createElement("div");
    this.#readingScroll.className = "reading-pane__scroll";
    this.#readingScroll.dataset.role = "reading-scroll";
    this.#readingScroll.setAttribute("role", "region");
    this.#readingScroll.setAttribute("aria-label", "教材正文");
    this.#readingScroll.tabIndex = 0;
    const viewport = document.createElement("div");
    viewport.className = "reading-viewport";
    this.#readingViewport = viewport;
    this.#prevBuffer = document.createElement("div");
    this.#prevBuffer.className = "page-buffer page-buffer--prev";
    this.#prevBuffer.hidden = true;
    this.#prevBuffer.inert = true;
    this.#nextBuffer = document.createElement("div");
    this.#nextBuffer.className = "page-buffer page-buffer--next";
    this.#nextBuffer.hidden = true;
    this.#nextBuffer.inert = true;
    viewport.append(this.#prevBuffer, this.#readingScroll, this.#nextBuffer);

    this.#article = document.createElement("article");
    this.#article.dataset.role = "reading-article";

    this.#selBar = document.createElement("fieldset");
    this.#selBar.className = "selection-popover";
    this.#selBar.setAttribute("aria-label", "阅读标注");
    this.#selBar.hidden = true;

    const selectionAction = (label) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "selection-popover__btn";
      button.textContent = label;
      this.#selBar.append(button);
      return button;
    };
    this.#selHlBtn = selectionAction("高亮");
    this.#selUlBtn = selectionAction("下划线");
    this.#selStrikeBtn = selectionAction("删除线");
    this.#selStrikeBtn.title = "删除线仅保留在当前窗口，刷新后清除";
    this.#selNoteBtn = selectionAction("写笔记");
    this.#selNoteBtn.setAttribute("aria-haspopup", "dialog");

    this.#readingScroll.append(this.#article, this.#selBar);

    // 底栏
    const footer = document.createElement("footer");
    footer.className = "reading-pane__footer";
    const footerLeft = document.createElement("div");
    footerLeft.className = "reading-pane__footer-left";
    this.#noteMenu = createReadingNoteMenu({
      annotate: () => this.#startInk(),
      read: (material, note) =>
        this.#locateQuoteInBook(material, note.sectionTitle, note.quote, null, note),
      editInk: (index) => this.#editInkPage(index),
      removeNote: (materialId, noteId) => removeWithUndo(materialId, noteId, "note"),
      removeMark: (materialId, id) => removeWithUndo(materialId, id, "mark"),
      getMaterial: () => getMaterialById(this.#materialId),
      getInkPages: () => this.#ink.notedPages(getState().generation, this.#materialId),
    });
    footerLeft.append(
      this.#noteMenu.button,
      this.#noteMenu.annotateButton,
      this.#displayMenu.inkButton,
    );

    this.#pagerNav = document.createElement("nav");
    this.#pagerNav.className = "pager";
    this.#pagerPrev = document.createElement("button");
    this.#pagerPrev.type = "button";
    this.#pagerPrev.className = "btn btn--tool btn--circle";
    this.#pagerPrev.append(createIcon("chevron-left", { size: "xs" }));
    this.#pagerStatus = createPagerReadout();
    this.#pagerStatus.status.tabIndex = -1;
    this.#pagerNext = document.createElement("button");
    this.#pagerNext.type = "button";
    this.#pagerNext.className = "btn btn--tool btn--circle";
    this.#pagerNext.append(createIcon("chevron-right", { size: "xs" }));
    this.#pagerNav.append(this.#pagerPrev, this.#pagerStatus.element, this.#pagerNext);

    this.#hudTools = document.createElement("div");
    this.#hudTools.className = "reading-pane__hud-tools";
    this.#hudTools.hidden = true;
    this.#hudTools.append(
      this.#displayMenu.nightButton,
      this.#displayMenu.button,
      this.#displayMenu.popover,
    );

    this.#footerRightSlot = document.createElement("div");
    this.#footerRightSlot.className = "reading-pane__footer-right";
    footer.append(footerLeft, this.#pagerNav, this.#hudTools, this.#footerRightSlot);

    this.#readingPane.append(bar, viewport, footer, this.#noteMenu.popover);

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
    this.#expLeftBtn.dataset.dir = "left";
    this.#expLeftBtn.title = "收起教材栏";
    this.#expLeftBtn.setAttribute("aria-label", "向左收起教材栏");
    this.#expLeftBtn.setAttribute("aria-controls", "reading-pane");
    this.#expLeftBtn.append(createIcon("chevron-left", { size: "sm" }));

    this.#expRightBtn = document.createElement("button");
    this.#expRightBtn.type = "button";
    this.#expRightBtn.className = "expander__btn";
    this.#expRightBtn.dataset.dir = "right";
    this.#expRightBtn.title = "收起练习栏";
    this.#expRightBtn.setAttribute("aria-label", "向右收起练习栏");
    this.#expRightBtn.setAttribute("aria-controls", "study-pane");
    this.#expRightBtn.append(createIcon("chevron-right", { size: "sm" }));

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
    this.#studyStaticTitle = document.createElement("h2");
    this.#studyStaticTitle.className = "study-pane__title";
    this.#studyStaticTitle.append(
      createIcon("square-check", { size: "md", tone: "accent" }),
      "配套练习",
    );

    this.#quizSwitchTrigger = document.createElement("button");
    this.#quizSwitchTrigger.type = "button";
    this.#quizSwitchTrigger.className = "btn btn--tool practice-quiz-trigger";
    this.#quizSwitchTrigger.setAttribute("popovertarget", "practice-quiz-popover");
    this.#quizSwitchTrigger.setAttribute("aria-controls", "practice-quiz-popover");
    this.#quizSwitchTrigger.setAttribute("aria-expanded", "false");
    this.#quizSwitchName = document.createElement("span");
    this.#quizSwitchName.className = "practice-quiz-trigger__name library-name";
    this.#quizSwitchCount = document.createElement("span");
    this.#quizSwitchCount.className = "practice-quiz-trigger__count";
    this.#readerQuizProgress = document.createElement("span");
    this.#readerQuizProgress.hidden = true;
    this.#readerQuizProgress.textContent = "正在核对…";
    setFeedbackRole(this.#readerQuizProgress);
    this.#quizSwitchTrigger.append(
      this.#readerQuizProgress,
      createIcon("square-check", { size: "sm", tone: "accent" }),
      this.#quizSwitchName,
      this.#quizSwitchCount,
      createIcon("chevron-down", { size: "xs", tone: "muted" }),
    );
    this.#quizSwitchTrigger.hidden = true;

    this.#quizSwitchPopover = document.createElement("div");
    this.#quizSwitchPopover.id = "practice-quiz-popover";
    this.#quizSwitchPopover.className = "popover-panel popover-panel--quiz-switch";
    this.#quizSwitchPopover.popover = "auto";
    this.#quizSwitchPopover.setAttribute("role", "group");
    this.#quizSwitchPopover.setAttribute("aria-label", "切换配套题库");
    this.#quizSwitchList = document.createElement("div");
    this.#quizSwitchList.className = "quiz-switch-list";
    const quizSwitchDivider = document.createElement("div");
    quizSwitchDivider.className = "quiz-switch-divider";
    const popoverAddQuizBtn = document.createElement("button");
    popoverAddQuizBtn.type = "button";
    popoverAddQuizBtn.dataset.addQuiz = "";
    popoverAddQuizBtn.className = "btn btn--tool quiz-switch-add";
    popoverAddQuizBtn.append(createIcon("plus", { size: "xs" }), "添加题库");
    popoverAddQuizBtn.addEventListener("click", () => {
      if (this.#quizSwitchPopover.matches(":popover-open")) {
        this.#quizSwitchPopover.hidePopover();
      }
      this.#readerQuizInput.click();
    });
    this.#quizSwitchPopover.append(this.#quizSwitchList, quizSwitchDivider, popoverAddQuizBtn);

    const headerActions = document.createElement("div");
    headerActions.className = "study-pane__header-actions";
    this.#reviewMistakesBtn = document.createElement("button");
    this.#reviewMistakesBtn.type = "button";
    this.#reviewMistakesBtn.className = "btn btn--link btn--sm";
    this.#mistakeCount.className = "practice-mistake-count";
    this.#reviewMistakesBtn.append("错题回看", this.#mistakeCount);
    this.#returnToPracticeBtn = document.createElement("button");
    this.#returnToPracticeBtn.type = "button";
    this.#returnToPracticeBtn.className = "btn btn--link btn--sm";
    this.#returnToPracticeBtn.textContent = "返回练习";
    headerActions.append(this.#reviewMistakesBtn, this.#returnToPracticeBtn);

    this.#readerQuizInput = document.createElement("input");
    this.#readerQuizInput.type = "file";
    this.#readerQuizInput.accept = ".json,application/json";
    this.#readerQuizInput.multiple = true;
    this.#readerQuizInput.hidden = true;
    this.#readerQuizInput.setAttribute("aria-label", "添加 JSON 题库");

    this.#readerQuizError = document.createElement("div");
    this.#readerQuizError.className = "practice-quiz-error";
    this.#readerQuizError.setAttribute("role", "alert");
    this.#readerQuizError.hidden = true;
    this.#readerQuizErrorText = document.createElement("span");
    const closeQuizErrorBtn = document.createElement("button");
    closeQuizErrorBtn.type = "button";
    closeQuizErrorBtn.className = "btn btn--link btn--xs";
    closeQuizErrorBtn.textContent = "关闭";
    closeQuizErrorBtn.addEventListener("click", () => this.#setReaderQuizError(""));
    this.#readerQuizError.append(this.#readerQuizErrorText, closeQuizErrorBtn);

    studyHeader.append(
      this.#studyStaticTitle,
      this.#quizSwitchTrigger,
      this.#quizSwitchPopover,
      headerActions,
      this.#readerQuizInput,
    );

    this.#studyScroll = document.createElement("section");
    this.#studyScroll.className = "study-pane__scroll";

    this.#practiceFooter = document.createElement("footer");
    this.#practiceFooter.className = "practice-footer";
    const mastery = document.createElement("span");
    mastery.className = "practice-mastery t-num";
    setFeedbackRole(mastery);
    const progress = document.createElement("span");
    progress.className = "progress";
    progress.setAttribute("aria-hidden", "true");
    const track = document.createElement("span");
    track.className = "progress__track";
    const fill = document.createElement("span");
    fill.className = "progress__fill";
    track.append(fill);
    progress.append(track);
    mastery.append(
      this.#masteryPrefix,
      this.#masteredCount,
      " / ",
      this.#questionCount,
      " 题",
      progress,
    );
    this.#practiceFooter.append(mastery);

    this.#practiceNavigation = createPracticeNavigation(
      createIcon,
      (first) =>
        this.#chooseGroup(
          this.#groups.byNumber.get(first),
          undefined,
          this.#groups.ordered.length === 1,
        ),
      (step) => this.#moveQuestion(step),
      (number) => this.#jumpToQuestion(number),
    );
    this.#practicePanel = document.createElement("section");
    this.#practicePanel.className = "study-content";
    this.#practicePanel.setAttribute("aria-label", "配套练习");
    this.#studyPane.setAttribute("aria-label", "学习面板");
    this.#studyPane.append(this.#practicePanel);
    this.#practicePanel.append(
      studyHeader,
      this.#readerQuizError,
      this.#practiceNavigation.element,
      this.#studyScroll,
      this.#practiceFooter,
    );

    this.#workspace.append(this.#readingPane, expSlot, this.#studyPane);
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
    mobBar.append(this.#mobPracticeBtn);

    // === 持久窄屏原生 <dialog closedby="any"> 侧滑抽屉 ===
    this.#drawerDialog = document.createElement("dialog");
    this.#drawerDialog.className = "drawer-dialog";
    this.#drawerDialog.id = "reading-tools-drawer";
    this.#mobPracticeBtn.setAttribute("aria-controls", this.#drawerDialog.id);
    this.#drawerDialog.setAttribute("closedby", "any");
    this.#drawerDialog.setAttribute("aria-label", "学习工具抽屉");

    const drawerBar = document.createElement("div");
    drawerBar.className = "study-drawer-bar";
    const drawerClose = document.createElement("button");
    drawerClose.type = "button";
    drawerClose.className = "btn btn--tool btn--circle";
    drawerClose.setAttribute("aria-label", "关闭");
    drawerClose.append(createIcon("close", { size: "sm" }));
    drawerClose.addEventListener("click", () => this.#drawerDialog.requestClose());
    drawerBar.append(drawerClose);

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
    for (const popover of [this.#noteMenu.popover, this.#displayMenu.popover]) {
      popover.addEventListener(
        "beforetoggle",
        (event) => {
          if (event.newState === "open") {
            this.#clearSelection(true);
          }
        },
        { signal },
      );
    }
    this.#bindMenu(this.#sizePopover, ".demo-segment__btn", signal);
    this.#bindMenu(this.#quizSwitchPopover, "button:enabled", signal);
    this.#turns = bindPageTurns(
      this.#readingViewport,
      this.#readingScroll,
      this.#prevBuffer,
      this.#nextBuffer,
      {
        page: () => {
          const mat = getMaterialById(this.#materialId);
          const state = getState();
          return {
            materialId: mat?.id,
            index: mat?.selectedSectionIndex ?? 0,
            total: mat?.sections.length ?? 0,
            effect: mat?.format === "PDF" && state.pdfMode !== "text" ? state.pdfEffect : "none",
            mode: state.pdfMode,
            zoom: state.pdfZoom,
            night: state.pdfNight,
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

    const applyMark = (kind) => {
      const mat = getMaterialById(this.#materialId);
      if (!mat || !this.#selectedText) {
        return;
      }
      const quote = this.#selectedText;
      const anchor = this.#selectedAnchor;
      this.#clearSelection(true);
      if (kind === "strike") {
        this.#announceTemporaryMarks();
        const selection = this.#strikeSelection(mat, anchor);
        this.#strikes.set(this.#bookKey(mat), selection.toggle());
        this.#articleMarks = null;
        this.#syncArticle(mat, getState());
        this.#position.capture();
      } else {
        addAnnotation(mat.id, mat.selectedSectionIndex, quote, kind, anchor);
      }
      this.#readingScroll.focus({ preventScroll: true });
    };
    this.#selHlBtn.addEventListener("click", () => applyMark("highlight"), { signal });
    this.#selUlBtn.addEventListener("click", () => applyMark("underline"), { signal });
    this.#selStrikeBtn.addEventListener("click", () => applyMark("strike"), { signal });
    this.#selNoteBtn.addEventListener("click", () => this.#textNote(), { signal });

    this.#article.addEventListener(
      "click",
      (event) => {
        if (this.#inkActive || window.getSelection()?.isCollapsed === false) {
          return;
        }
        if (event.target.closest("button, a")) {
          return;
        }
        const markEl = event.target.closest("[data-mark-id]");
        if (!markEl) {
          return;
        }
        const mat = getMaterialById(this.#materialId);
        const mark = mat?.highlights.find((item) => item.id === markEl.dataset.markId);
        if (!mark) {
          return;
        }
        const paragraphs = mat.sections[mark.sectionIndex].paragraphs;
        const markRange = mark.range ?? uniqueRange(paragraphs, mark.quote);
        const range = findExcerpt(this.#article, markRange);
        if (!range) {
          return;
        }
        this.#selectedText = mark.quote;
        this.#selectedRange = range;
        this.#selectedAnchor = markRange;
        this.#syncSelectionActions();
        this.#positionSelectionBar();
      },
      { signal },
    );

    this.#stopPrevious = bindPager(this.#pagerPrev, () => this.#turns.turn(-1), signal);
    this.#stopNext = bindPager(this.#pagerNext, () => this.#turns.turn(1), signal);

    this.#expLeftBtn.addEventListener("click", () => this.#setCollapsed("left"), { signal });
    this.#expRightBtn.addEventListener("click", () => this.#setCollapsed("right"), { signal });
    this.#expRestoreBtn.addEventListener("click", () => this.#setCollapsed(null), { signal });

    this.#quizSwitchPopover.addEventListener(
      "toggle",
      (event) => {
        this.#quizSwitchTrigger.setAttribute("aria-expanded", String(event.newState === "open"));
      },
      { signal },
    );
    this.#readerQuizInput.addEventListener(
      "change",
      () => {
        void this.#onReaderQuizFiles(signal);
      },
      { signal },
    );

    // 窄屏练习抽屉
    this.#mobPracticeBtn.addEventListener("click", () => this.#openDrawer(), { signal });
    this.#drawerDialog.addEventListener(
      "beforetoggle",
      (event) => {
        // 退场时仍绘制面板，立即将交互交还给正文。
        this.#drawerDialog.inert = event.newState === "closed";
        if (event.newState === "closed" && this.#shownMistake) {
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
        void afterOverlayExit(this.#drawerDialog, () => {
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
      this.#reviewScope = event.currentTarget === this.#reviewMistakesBtn ? "quiz" : null;
      this.#mistakeDetailNumber = null;
      this.#showReview(this.#materialId);
      if (document.activeElement === document.body) {
        const next = this.#reviewScope
          ? this.#returnToPracticeBtn
          : this.#reviewMistakesBtn.hidden
            ? this.#quizSwitchTrigger
            : this.#reviewMistakesBtn;
        next.focus({ preventScroll: true });
      }
    };
    this.#reviewMistakesBtn.addEventListener("click", switchReview, { signal });
    this.#returnToPracticeBtn.addEventListener("click", switchReview, { signal });

    // 按下工具条时不让浏览器先取消选区，否则 click 会落在已隐藏的按钮上。
    this.#selBar.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
    let dragging = false;
    const refreshSelection = () => {
      if (this.#root.hidden || this.#inkActive || dragging) {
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
        if (this.#areaValue) {
          this.#positionAreaActions();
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

  #editInkPage(index) {
    this.#chooseSection(index);
    this.#startInk();
  }

  #startInk() {
    if (!getMaterialById(this.#materialId)) {
      return;
    }
    this.#displayMenu.showPaper();
    this.#toggleInk(true);
  }

  #announceTemporaryMarks() {
    if (this.#temporaryMarksAnnounced) {
      return;
    }
    this.#temporaryMarksAnnounced = true;
    window.dispatchEvent(
      new CustomEvent("pl:toast", {
        detail: { message: "刷新会清空手写批注，可先复制图片", notice: true },
      }),
    );
  }

  #toggleInk(active, focus = true) {
    const mat = getMaterialById(this.#materialId);
    if (!mat) {
      return;
    }
    this.#turns.cancel();
    this.#clearSelection(true);
    this.#endArea();
    if (active) {
      this.#inkVisible = true;
      this.#readingPane.removeAttribute("data-annotations-hidden");
      this.#displayMenu.setVisible(true);
      this.#ink.setVisible(true);
      this.#announceTemporaryMarks();
    }
    this.#inkActive = active;
    this.#ink.setActive(active);
    if (active) {
      this.#ink.select("pen");
    }
    this.#syncToolbar(mat, getState());
    this.#syncPdfAreaLayer(mat);
    this.#turns.sync();
    if (focus) {
      const target = active
        ? this.#ink.toolbar.querySelector('[data-tool="pen"]')
        : this.#noteMenu.annotateButton.checkVisibility()
          ? this.#noteMenu.annotateButton
          : this.#noteMenu.button;
      target?.focus({ preventScroll: true });
    }
  }

  #escapeReader() {
    if (this.#areaValue) {
      this.#clearArea();
    } else if (this.#inkActive) {
      this.#toggleInk(false);
    } else if (this.#selectedText) {
      this.#clearSelection(true);
    } else if (this.#collapsed) {
      this.#setCollapsed(null);
    }
  }

  #clearArea() {
    this.#areaSelection?.clear();
    this.#ink.select("select");
  }

  #useTool(tool) {
    this.#areaSelection?.setMode(tool === "select");
    if (tool === "select") {
      this.#areaSelection?.focus();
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
        if (menu.contains(document.activeElement)) {
          return;
        }
        const buttons = [...menu.querySelectorAll(selector)];
        const selected = buttons.find((b) => b.matches('[aria-pressed="true"],[aria-current="true"]'));
        (selected ?? buttons[0])?.focus();
      },
      { signal },
    );
    menu.addEventListener(
      "keydown",
      (event) => {
        if (event.isComposing || event.keyCode === 229 || !event.target.matches(selector)) {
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
    if (side === "left" && this.#inkActive) {
      this.#toggleInk(false, false);
    }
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

  #openDrawer() {
    if (this.#studyPane.parentElement !== this.#drawerSlot) {
      this.#drawerSlot.append(this.#studyPane);
    }
    if (!this.#drawerDialog.open) {
      this.#drawerTrigger = this.#mobPracticeBtn;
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

  #textNote() {
    const mat = getMaterialById(this.#materialId);
    if (!mat || !this.#selectedText) {
      return;
    }
    const existing = this.#selectedNote(mat);
    const quote = this.#selectedText;
    const range = this.#selectedAnchor;
    const hasBody = Boolean(existing?.content && existing.content !== existing.quote);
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
          content: hasBody ? existing.content : "",
          trigger: this.#readingScroll,
        },
      }),
    );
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

  // 与手写一样，删除线只在当前窗口可用。复用相同的选区合并与拆分规则。
  #bookKey(mat) {
    return JSON.stringify([getState().generation, mat.id]);
  }

  #strikeSelection(mat, anchor) {
    const highlights = this.#strikes.get(this.#bookKey(mat)) ?? [];
    return markSelection(
      { sections: mat.sections, highlights },
      mat.selectedSectionIndex,
      "strike",
      anchor,
    );
  }

  #syncSelectionActions() {
    const mat = getMaterialById(this.#materialId);
    const active = (style) =>
      markSelection(mat, mat.selectedSectionIndex, style, this.#selectedAnchor).active;
    this.#selHlBtn.textContent = active("highlight") ? "取消高亮" : "高亮";
    this.#selUlBtn.textContent = active("underline") ? "取消下划线" : "下划线";
    this.#selStrikeBtn.textContent = this.#strikeSelection(mat, this.#selectedAnchor).active
      ? "取消删除线"
      : "删除线";
    const existing = this.#selectedNote(mat);
    const hasBody = Boolean(existing?.content && existing.content !== existing.quote);
    this.#selNoteBtn.textContent = hasBody ? "编辑笔记" : "写笔记";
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

  #chooseGroup(group, number, focus = false, options) {
    const mat = getMaterialById(this.#materialId);
    if (!mat || !group) {
      return;
    }
    if (group.index !== mat.selectedSectionIndex) {
      this.#removeExcerpt?.();
    }
    this.#pendingReturnNumber = null;
    if (!setPracticePosition(mat.id, group, number, options)) {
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

  #setReaderQuizError(message) {
    this.#readerQuizErrorText.textContent = message;
    this.#readerQuizError.hidden = !message;
  }

  #setReaderQuizRequest(request) {
    this.#readerQuizRequest = request;
    const busy = Boolean(request);
    this.#readerQuizInput.disabled = busy;
    this.#quizSwitchTrigger.setAttribute("aria-busy", String(busy));
    this.#readerQuizProgress.hidden = !busy;
    this.#quizSwitchName.hidden = busy;
    for (const button of this.#studyPane.querySelectorAll("[data-add-quiz]")) {
      button.disabled = busy;
      button.setAttribute("aria-busy", String(busy));
      button.lastChild.data = busy ? "正在核对…" : "添加题库";
    }
  }

  async #onReaderQuizFiles(signal) {
    const files = [...(this.#readerQuizInput.files || [])];
    this.#readerQuizInput.value = "";
    const materialId = this.#materialId;
    const material = getMaterialById(materialId);
    if (!files.length || !material || this.#readerQuizRequest) {
      return;
    }
    const request = { keepActive: false };
    this.#setReaderQuizRequest(request);
    const generation = getState().generation;
    const quizzes = getMaterialQuizzes(material);
    // 作答会替换题库的外层对象。仅教材、题目或库代次变化时放弃已读结果。
    const current = () => {
      const latest = getMaterialById(materialId);
      const list = getMaterialQuizzes(latest);
      return (
        !signal.aborted &&
        !this.#root.hidden &&
        this.#materialId === materialId &&
        this.#readerQuizRequest === request &&
        getState().generation === generation &&
        latest?.sections === material.sections &&
        list.length === quizzes.length &&
        list.every((quiz, i) => quiz.id === quizzes[i].id && quiz.questions === quizzes[i].questions)
      );
    };
    this.#setReaderQuizError("");
    try {
      const parsed = [];
      for (const file of files) {
        const rawQuizJson = await readQuizText(file);
        if (!current()) {
          return;
        }
        const result = parseQuizJson(rawQuizJson, file.name);
        if (result.error) {
          this.#setReaderQuizError(`「${file.name}」：${result.error}`);
          return;
        }
        parsed.push({ quizFileName: file.name, questions: result.questions });
      }
      const choice = await chooseQuizAdditions(parsed, {
        material: getMaterialById(materialId),
        trigger: document.activeElement,
        signal,
      });
      if (!choice || !current()) {
        return;
      }
      const existing = choice.openQuiz;
      const target = existing && targetQuestion(material, getQuizSummary(existing), existing);
      if (existing) {
        setActiveQuiz(materialId, existing.id);
      } else {
        const keepActive =
          request.keepActive || getMaterialById(materialId).activeQuizId !== material.activeQuizId;
        const added = addQuizzes(materialId, choice.items, { activate: !keepActive });
        if (added.error) {
          this.#setReaderQuizError(added.error);
          return;
        }
        if (keepActive) {
          window.dispatchEvent(
            new CustomEvent("pl:toast", {
              detail: { message: `已添加 ${added.added.length} 套题库`, tone: "success", notice: true },
            }),
          );
          return;
        }
      }
      this.#reviewScope = null;
      this.#mistakeDetailNumber = null;
      this.#shownMistake = null;
      this.#pendingReturnNumber = null;
      if (target) {
        this.#jumpToQuestion(target.number);
        return;
      }
      this.#sync();
      this.#studyScroll.querySelector(".question-prompt")?.focus({ preventScroll: true });
    } catch (error) {
      if (current()) {
        this.#setReaderQuizError(error.message || "无法读取题库文件，请重试。");
      }
    } finally {
      if (this.#readerQuizRequest === request) {
        this.#setReaderQuizRequest(null);
      }
    }
  }

  #syncPracticePosition(mat) {
    if (this.#groupedQuestions !== mat.questions) {
      this.#groupedQuestions = mat.questions;
      this.#groups = groupQuestions(mat);
      this.#mistakeDetailNumber = null;
      this.#shownMistake = null;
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
    updateText(this.#collapsedHeading, mat.title);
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
      this.#expRestoreBtn.dataset.dir = isLeft ? "right" : "left";
      this.#expRestoreBtn.title = isLeft ? "展开教材栏" : "展开练习栏";
      this.#expRestoreBtn.setAttribute("aria-label", isLeft ? "向右恢复双栏" : "向左恢复双栏");
      this.#expRestoreBtn.setAttribute("aria-controls", isLeft ? "reading-pane" : "study-pane");
      this.#expRestoreBtn.replaceChildren(
        createIcon(isLeft ? "chevron-right" : "chevron-left", { size: "sm" }),
      );
    }

    this.#mobPracticeBtn.setAttribute("aria-expanded", String(this.#drawerDialog.open));
  }

  #syncHeading(material) {
    const section = material.sections[material.selectedSectionIndex] || material.sections[0];
    const isPdf = material.format === "PDF";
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
  }

  #syncToolbar(material, state) {
    this.#syncHeading(material);
    const isPdf = material.format === "PDF";
    const paper = isPdf && state.pdfMode !== "text";
    if (!paper && this.#inkActive) {
      this.#inkActive = false;
      this.#ink.setActive(false);
      this.#endArea();
    }
    this.#readingPane.toggleAttribute("data-annotating", this.#inkActive);
    this.#barTitleText.parentElement.hidden = this.#inkActive;
    this.#barGroup.hidden = this.#inkActive;
    this.#ink.toolbar.hidden = !this.#inkActive;
    this.#noteMenu.sync({
      pdf: isPdf,
      reflow: state.pdfMode === "text",
      writing: this.#inkActive,
    });
    this.#areaMode.hidden = !this.#inkActive;
    if (this.#inkActive) {
      updateText(this.#areaPage, `第 ${material.selectedSectionIndex + 1} 页`);
    }
    this.#readingPane.toggleAttribute("data-pdf-hud", isPdf);
    this.#hudTools.hidden = !isPdf;
    this.#sizeBtn.hidden = isPdf;
    if (isPdf) {
      this.#displayMenu.sync(state);
    } else {
      this.#displayMenu.inkButton.hidden = true;
      const active = FONT_OPTIONS.findIndex((option) => option.key === state.readingFontSize);
      this.#sizeSeg.style.setProperty("--_active", active);
      for (const [i, button] of [...this.#sizeSeg.children].entries()) {
        button.setAttribute("aria-pressed", String(i === active));
      }
    }
    this.#directory.sync(material);
  }

  #chooseSection(index) {
    this.#removeExcerpt?.();
    this.#turns.cancel();
    const material = getMaterialById(this.#materialId);
    if (material.selectedSectionIndex === index) {
      this.#readingScroll.scrollTo(0, 0);
      this.#position.capture();
      this.#savePosition();
    } else {
      setSectionIndex(material.id, index);
    }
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
      this.#setPageScale(this.#article, state);
      this.#article.dataset.night = String(Boolean(state.pdfNight));
      const index = material.selectedSectionIndex;
      preloadPdfPage(material.sections[index - 1]);
      preloadPdfPage(material.sections[index + 1]);
    }
    this.#syncPdfAreaLayer(material);
    this.#turns.sync();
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
    for (const mark of this.#strikes.get(this.#bookKey(material)) ?? []) {
      if (mark.sectionIndex === index) {
        marks.push(mark);
      }
    }
    if (isPdf) {
      const paragraphs = section.paragraphs.map((text, i) => renderParagraph(text, i, marks));
      this.#appendPage(frag, material, index, paragraphs, isPaper, fixed);
    } else {
      appendIllustrations(frag, section, marks, material.bookDigest);
    }
    article.replaceChildren(frag);
    if (isPaper) {
      this.#ink.attach(article, state.generation, material.id, index, !current);
    }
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
      frag.append(createScannedText(section, () => this.#displayMenu.showPaper()));
    } else {
      frag.append(...paragraphs);
    }
  }

  #setPageScale(article, state) {
    const zoom = state.pdfMode === "fit" ? 1 : Number.parseInt(state.pdfZoom, 10) / 100;
    article.style.setProperty("--_pdf-scale", zoom);
  }

  #pageHeader(article, frag, index, state, isPaper, fixed, isPdf) {
    if (isPaper) {
      this.#setPageScale(article, state);
      article.dataset.mode = state.pdfMode;
      article.dataset.night = String(Boolean(state.pdfNight));
      delete article.dataset.fontSize;
      delete article.dataset.reflow;
      return;
    }
    article.style.removeProperty("--_pdf-scale");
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
      !zoomed && !this.#inkActive && material.sections.length > 1,
    );
    if (material.format !== "PDF" || state.pdfMode === "text") {
      return;
    }
    const current = this.#article.querySelector(".pdf-area-overlay");
    this.#syncSavedAreas(material, current);
    if (this.#inkActive && !current) {
      this.#mountAreaSelection();
    }
  }

  #syncSavedAreas(material, current) {
    const saved = new Map(
      [...this.#article.querySelectorAll(".pdf-area-saved")].map((box) => [box.dataset.note, box]),
    );
    for (const note of material.notes) {
      if (note.sectionIndex !== material.selectedSectionIndex || !note.area) {
        continue;
      }
      let box = saved.get(note.id);
      if (!box) {
        box = document.createElement("button");
        box.type = "button";
        box.className = "pdf-area-saved";
        box.dataset.note = note.id;
        box.setAttribute("aria-haspopup", "dialog");
        box.style.setProperty("--_left", `${note.area.left / 100}%`);
        box.style.setProperty("--_top", `${note.area.top / 100}%`);
        box.style.setProperty("--_width", `${(note.area.right - note.area.left) / 100}%`);
        box.style.setProperty("--_height", `${(note.area.bottom - note.area.top) / 100}%`);
        this.#article.insertBefore(box, current);
      } else {
        saved.delete(note.id);
      }
      const hasBody = Boolean(note.content?.trim());
      const label = hasBody ? "查看或编辑框选标注笔记" : "框选标注，点击写笔记或删除";
      box.title = label;
      box.setAttribute("aria-label", label);
      box.onclick = () => {
        window.dispatchEvent(
          new CustomEvent("pl:open-note-dialog", {
            detail: { ...note, materialId: material.id, trigger: box },
          }),
        );
      };
    }
    for (const box of saved.values()) {
      box.remove();
    }
  }

  #mountAreaSelection() {
    this.#areaSelection = createAreaSelection({
      onChange: (area) => {
        this.#areaValue = area;
        this.#ink.setArea(area);
        this.#positionAreaActions();
      },
      onConfirm: () => {
        const copy = this.#ink.actions.querySelector('[data-action="copy"]');
        const target = copy.checkVisibility()
          ? copy
          : this.#ink.floating.querySelector(".pdf-ink-more-btn");
        target.focus({ preventScroll: true });
      },
      onCancel: () => this.#areaSelection.focus(),
    });
    this.#areaSelection.setMode(this.#ink.getTool() === "select");
    this.#article.append(this.#areaSelection.element);
  }

  #positionAreaActions() {
    const { floating, actions } = this.#ink;
    const rect =
      this.#areaValue && this.#article.querySelector(".pdf-area-rect")?.getBoundingClientRect();
    const scroll = this.#readingScroll;
    const view = scroll.getBoundingClientRect();
    const right = view.left + scroll.clientWidth;
    const bottom = view.top + scroll.clientHeight;
    // 选区离开视口时恢复底部工具栏，滚回后再贴到选区旁。
    actions.hidden =
      !rect ||
      rect.left >= right ||
      rect.right <= view.left ||
      rect.top >= bottom ||
      rect.bottom <= view.top;
    floating.toggleAttribute("data-cropped", !actions.hidden);
    if (actions.hidden) {
      return;
    }
    const pane = this.#readingPane.getBoundingClientRect();
    const gap = readCssPx("--space-2");
    const offset = readCssPx("--space-3");
    const { width, height } = floating.getBoundingClientRect();
    const center = (Math.max(view.left, rect.left) + Math.min(right, rect.right)) / 2;
    const x = Math.max(view.left + gap, Math.min(center - width / 2, right - width - gap));
    const below = rect.bottom + offset;
    const above = rect.top - height - offset;
    const y =
      below + height <= bottom - gap
        ? below
        : above >= view.top + gap
          ? above
          : bottom - height - gap;
    floating.toggleAttribute("data-menu-below", bottom - (y + height) > y - view.top);
    floating.style.setProperty("--_sel-x", `${x - pane.left}px`);
    floating.style.setProperty("--_sel-y", `${y - pane.top}px`);
  }

  #openPageInkNote() {
    const material = getMaterialById(this.#materialId);
    if (!material) {
      return;
    }
    const sectionIndex = material.selectedSectionIndex;
    const existing = material.notes.find(
      (note) => note.sectionIndex === sectionIndex && !note.area && !note.quote,
    );
    window.dispatchEvent(
      new CustomEvent("pl:open-note-dialog", {
        detail: {
          materialId: material.id,
          sectionIndex,
          id: existing?.id,
          quote: "",
          content: existing?.content ?? "",
          trigger: this.#ink.toolbar.querySelector(".pdf-ink-more-btn") ?? this.#noteMenu.button,
        },
      }),
    );
  }

  #captureArea(excerptAction) {
    const material = getMaterialById(this.#materialId);
    if (!this.#areaValue || !material || !this.#inkActive) {
      return;
    }
    const sectionIndex = material.selectedSectionIndex;
    const area = createClipArea(this.#areaValue, this.#ink.snapshot());
    if (excerptAction === "copy") {
      void copyClip(material.sections[sectionIndex], area, this.#abort.signal);
      return;
    }
    this.#clearArea();
    window.dispatchEvent(
      new CustomEvent("pl:open-note-dialog", {
        detail: {
          materialId: material.id,
          sectionIndex,
          area,
          excerptAction,
          trigger:
            this.#ink.toolbar.querySelector('[data-tool="select"]') ??
            this.#noteMenu.annotateButton,
        },
      }),
    );
  }

  #syncFooter(material) {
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
    const activeQuestion = this.#reviewScope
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
      retBtn.title = `回第 ${returnNumber} 题重答`;
      retBtn.setAttribute("aria-label", retBtn.title);
      retBtn.append(createIcon("undo-2", { size: "sm" }), label);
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
    locateBtn.title = "定位到当前题目出处";
    locateBtn.append(createIcon("locate", { size: "sm" }), label);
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
    const summary = getPracticeSummary(material, { activeOnly: true });
    const reviewing = this.#reviewScope !== null;
    const allQuizzes =
      this.#reviewScope === "book" && this.#mistakeDetailNumber === null && summary.quizCount > 1;
    const question = reviewing ? null : this.#activeQuestion;
    this.#syncStudyScroll(question, reviewing);
    this.#practiceNavigation.element.hidden = reviewing || !material.questions.length;
    this.#studyHeading(material, summary, allQuizzes);
    if (reviewing) {
      this.#practiceFooter.hidden = true;
      this.#renderMistakesPanel(material, allQuizzes);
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
    const prefix = summary.quizCount > 1 ? "本套已掌握 " : "全书已掌握 ";
    if (this.#masteryPrefix.data !== prefix) {
      this.#masteryPrefix.data = prefix;
    }
    updateText(this.#masteredCount, String(summary.mastered));
    updateText(this.#questionCount, String(summary.total));
    this.#practiceFooter.style.setProperty(
      "--_mastery",
      `${(100 * summary.mastered) / summary.total}%`,
    );
  }

  #renderQuizSwitchList(material, labels, allQuizzes) {
    const quizzes = getMaterialQuizzes(material);
    const active = getActiveQuiz(material);
    const frag = document.createDocumentFragment();
    const options = this.#reviewScope && quizzes.length > 1 ? [null, ...quizzes] : quizzes;
    for (const quiz of options) {
      const qs = quiz ? getQuizSummary(quiz) : getPracticeSummary(material);
      const isCurrent = quiz ? !allQuizzes && quiz.id === active?.id : allQuizzes;
      const item = document.createElement("button");
      item.type = "button";
      item.className = "quiz-switch-item";
      item.dataset.quizId = quiz?.id ?? "";
      item.setAttribute("aria-current", String(isCurrent));
      const copy = document.createElement("span");
      copy.className = "quiz-switch-item__copy";
      const name = document.createElement("span");
      name.className = "quiz-switch-item__name";
      name.title = quiz ? labels.get(quiz.id) : "全部题库";
      name.textContent = name.title.replace(/\.json$/i, "");
      const meta = document.createElement("span");
      meta.className = "quiz-switch-item__meta t-num";
      if (this.#reviewScope) {
        meta.textContent = `待订正 ${qs.mistakes} 题`;
      } else {
        const progress = [`已掌握 ${qs.mastered} / ${qs.total} 题`];
        if (qs.pendingEval) {
          progress.push(`待自评 ${qs.pendingEval}`);
        }
        if (qs.mistakes) {
          progress.push(`待订正 ${qs.mistakes}`);
        }
        meta.textContent = progress.join(" · ");
      }
      copy.append(name, meta);
      item.append(copy);
      if (isCurrent) {
        item.append(createIcon("check", { size: "xs", tone: "accent" }));
      }
      item.addEventListener("click", () => {
        if (this.#quizSwitchPopover.matches(":popover-open")) {
          this.#quizSwitchPopover.hidePopover();
        }
        this.#setReaderQuizError("");
        if (this.#reviewScope) {
          this.#reviewScope = quiz ? "quiz" : "book";
        }
        this.#mistakeDetailNumber = null;
        this.#shownMistake = null;
        this.#pendingReturnNumber = null;
        if (!quiz || !setActiveQuiz(this.#materialId, quiz.id)) {
          this.#sync();
        }
        this.#studyScroll.scrollTop = 0;
        this.#studyScroll
          .querySelector(".mistake-heading, .question-prompt")
          ?.focus({ preventScroll: true });
      });
      frag.append(item);
    }
    const focused = this.#quizSwitchList.contains(document.activeElement)
      ? document.activeElement.dataset.quizId
      : null;
    this.#quizSwitchList.replaceChildren(frag);
    if (focused != null) {
      const item = [...this.#quizSwitchList.children].find((el) => el.dataset.quizId === focused);
      (item ?? this.#quizSwitchList.firstElementChild)?.focus({ preventScroll: true });
    }
  }

  #studyHeading(material, summary, allQuizzes) {
    const quizzes = getMaterialQuizzes(material);
    const active = getActiveQuiz(material);
    const hasQuestions = quizzes.length > 0 && material.questions.length > 0;
    this.#studyStaticTitle.classList.toggle("sr-only", hasQuestions);
    this.#quizSwitchTrigger.hidden = !hasQuestions;
    if (hasQuestions && active) {
      const labels = quizLabels(quizzes);
      const title = allQuizzes ? "全部题库" : labels.get(active.id);
      const shortName = title.replace(/\.json$/i, "");
      if (this.#quizSwitchName.textContent !== shortName) {
        this.#quizSwitchName.replaceChildren(
          ...nameParts(title, labels.values(), { hideExtension: true }),
        );
      }
      this.#quizSwitchTrigger.title = title;
      this.#quizSwitchCount.hidden = quizzes.length <= 1;
      if (quizzes.length > 1) {
        const countLabel = `${quizzes.length} 套`;
        if (this.#quizSwitchCount.textContent !== countLabel) {
          this.#quizSwitchCount.textContent = countLabel;
        }
      }
      this.#renderQuizSwitchList(material, labels, allQuizzes);
    }
    this.#returnToPracticeBtn.hidden = !hasQuestions || !this.#reviewScope;
    this.#reviewMistakesBtn.hidden =
      !hasQuestions || this.#reviewScope !== null || summary.mistakes === 0;
    updateText(this.#mistakeCount, String(summary.mistakes));
    this.#reviewMistakesBtn.setAttribute("aria-label", `错题回看（${summary.mistakes}）`);
  }

  #retryMistake(materialId, number) {
    this.#pendingReturnNumber = null;
    this.#mistakeDetailNumber = null;
    this.#reviewScope = null;
    if (this.#collapsed === "right") {
      this.#collapsed = null;
    }
    this.#jumpToQuestion(number);
    if (!getMaterialById(materialId)?.answers[number]?.retrying) {
      startRetryQuestion(materialId, number);
    }
    if (this.#isNarrow() && !this.#drawerDialog.open) {
      this.#openDrawer();
    }
    this.#studyScroll.querySelector(".question-prompt")?.focus({ preventScroll: true });
  }

  #showReview(materialId, restoreKey = null) {
    this.#pendingReturnNumber = null;
    const material = getMaterialById(materialId);
    this.#syncFooter(material);
    this.#syncStudyPane(material);
    this.#studyScroll.scrollTop = restoreKey ? this.#mistakeListTop : 0;
    const origin = restoreKey
      ? this.#studyScroll.querySelector(`[data-mistake="${CSS.escape(restoreKey)}"]`)
      : null;
    (origin ?? this.#studyScroll.querySelector("h3"))?.focus({ preventScroll: true });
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
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.dataset.addQuiz = "";
      addBtn.className = "btn btn--secondary btn--sm";
      addBtn.append(createIcon("plus", { size: "xs" }), "添加题库");
      addBtn.addEventListener("click", () => this.#readerQuizInput.click());
      const back = document.createElement("a");
      setRouteLink(back, "/library");
      back.className = "btn btn--link btn--sm";
      back.textContent = "前往资料库管理";
      empty.append(
        createIcon("square-check", { size: "xl", tone: "muted" }),
        Object.assign(document.createElement("p"), { textContent: "尚未添加配套题库" }),
        addBtn,
        aiPromptBtn,
        back,
      );
      this.#studyScroll.replaceChildren(empty);
      this.#setReaderQuizRequest(this.#readerQuizRequest);
      return;
    }

    const active = this.#groups.current(material.selectedSectionIndex, this.#independent);
    const activePool = active?.questions ?? [];
    const indexInPool = activePool.findIndex((q) => q.number === question?.number);
    this.#practiceNavigation.update(this.#groups.ordered, active, indexInPool, material);

    if (!question) {
      this.#emptyGroup(material, material.format === "PDF" ? "页" : "节");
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

  #renderMistakesPanel(material, allQuizzes) {
    const frag = document.createDocumentFragment();
    if (this.#mistakeDetailNumber !== null) {
      const detail = material.questions.find((q) => q.number === this.#mistakeDetailNumber);
      if (detail && material.answers[detail.number]?.result === "wrong") {
        this.#showMistake(material, detail, frag);
        return;
      }
    }

    const quizzes = allQuizzes
      ? getMaterialQuizzes(material)
      : [getActiveQuiz(material)].filter(Boolean);
    const labels = allQuizzes ? quizLabels(quizzes) : null;
    const heading = document.createElement("h3");
    heading.tabIndex = -1;
    heading.className = "mistake-heading";
    frag.append(heading);
    let count = 0;
    for (const quiz of quizzes) {
      const mistakes = quiz.questions.filter((q) => quiz.answers[q.number]?.result === "wrong");
      if (!mistakes.length) {
        continue;
      }
      count += mistakes.length;
      const list = this.#mistakeList(material.id, quiz.id, mistakes);
      if (labels) {
        const title = document.createElement("h4");
        title.className = "mistake-group-title";
        title.textContent = labels.get(quiz.id).replace(/\.json$/i, "");
        list.setAttribute("aria-label", title.textContent);
        frag.append(title);
      }
      frag.append(list);
    }
    heading.append("错题列表 · ", String(count), " 题待订正");
    if (!count) {
      const empty = document.createElement("div");
      empty.className = "study-empty";
      empty.append(
        createIcon("square-check", { size: "xl" }),
        Object.assign(document.createElement("p"), { textContent: "暂无错题" }),
      );
      frag.append(empty);
    }
    this.#studyScroll.replaceChildren(frag);
  }

  #mistakeList(materialId, quizId, mistakes) {
    const list = document.createElement("ul");
    list.className = "mistake-list";
    for (const q of mistakes) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "mistake-list-item";
      item.dataset.mistake = `${quizId}-${q.number}`;
      const body = document.createElement("span");
      body.className = "mistake-list-item__body";
      const meta = document.createElement("span");
      meta.className = "mistake-list-item__meta";
      meta.append("第 ", String(q.number), " 题 · ", displayTypeLabel(q), " · ", q.section);
      body.append(
        meta,
        Object.assign(document.createElement("span"), {
          className: "mistake-list-item__prompt",
          textContent: displayPrompt(q),
        }),
      );
      item.append(body, createIcon("chevron-right", { size: "xs", tone: "muted" }));
      item.addEventListener("click", () => {
        // 题号只在一套题库内唯一。先切换到所属题库，再打开该题的记录。
        this.#mistakeListTop = this.#studyScroll.scrollTop;
        setActiveQuiz(materialId, quizId);
        if (getActiveQuiz(getMaterialById(materialId))?.id !== quizId) {
          return;
        }
        this.#mistakeDetailNumber = q.number;
        this.#showReview(materialId);
      });
      const row = document.createElement("li");
      row.append(item);
      list.append(row);
    }
    return list;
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
      this.#showReview(material.id, `${getActiveQuiz(material).id}-${detailQ.number}`);
    });
    const number = document.createElement("span");
    number.append("第 ", String(detailQ.number), " 题 · ", displayTypeLabel(detailQ));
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
      textContent: displayPrompt(detailQ),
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
