import {
  bindDialogFocusRestore,
  openModalDialog,
  renderSnapshotDetails,
  requestCloseDialog,
} from "../dialog.js";
import { createIcon } from "../icons.js";
import { showClipPreview } from "../illustration.js";
import { attachImeEnterGuard } from "../ime.js";
import {
  AI_ANSWER_BASE_PROMPT,
  AI_QUIZ_PROMPT,
  describeQuiz,
  readBook,
  SAMPLE_QUIZ_TEMPLATE,
} from "../import-files.js";
import { MissingMediaError } from "../media.js";
import { groupQuestions } from "../practice-navigation.js";
import { readQuizText } from "../quiz.js";
import { navigateTo } from "../router.js";
import {
  addAnnotation,
  checkRecoverySpace,
  commitWithMedia,
  deleteNote,
  getActiveQuiz,
  getMaterialById,
  getState,
  importMaterial,
  isSessionOnly,
  makeNoteDraftKey,
  parseQuizJson,
  readBackupFile,
  retryPersist,
  saveNote,
  setNoteDraft,
  startBackupPrepare,
} from "../store.js";
import { markSelection, uniqueRange } from "../text-marks.js";
import { createImportLibrary } from "./import-library.js";
import { createBookDropzone, createFileRow, createQuizPicker } from "./import-picker.js";
import { createQuizHelp } from "./quiz-help.js";

export { AI_QUIZ_PROMPT };

/**
 * 导入学习资料弹窗，含已有文件复用和题库制作帮助。
 */
class PlImportDialog extends HTMLElement {
  #initialized = false;
  #abort = null;
  #dialog = null;
  #form = null;
  #dropzone = null;
  #batchInput = null;
  #bookFileInput = null;
  #quizFileInput = null;
  #library;
  #book;
  #quizListWrap = null;
  #quizListEl = null;
  #quizListTitle = null;
  #quizListHelp = null;
  #quizListAdd = null;
  #quizRows = new Map();
  #quizSeq = 0;
  #quizPicker;
  #titleInput = null;
  #errorEl = null;
  #statusEl = null;
  #submitBtn = null;
  #submitSpinner = null;
  #submitLabel = null;
  #quizHelp = null;
  #pending = null;
  #errors = new Map();
  #autoTitle = "";
  #selectedBook = null;
  #selectedQuizzes = [];

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }

    bindDialogFocusRestore(this.#dialog, signal);

    // 退场动画仍保留表单，立即让出焦点和同名的“更换题库”入口。
    this.#dialog.addEventListener(
      "beforetoggle",
      (event) => {
        this.#dialog.inert = event.newState === "closed";
      },
      { signal },
    );
    this.#dialog.addEventListener(
      "close",
      () => {
        if (this.#dialog.open) {
          return;
        }
        this.#library.close();
        delete this.#form.dataset.dragging;
        this.#quizHelp.close();
        this.#releaseSelection();
        window.dispatchEvent(
          new CustomEvent("pl:import-dialog-toggle", { detail: { open: false } }),
        );
      },
      { signal },
    );

    window.addEventListener(
      "pl:open-import",
      (event) => {
        if (this.#dialog.open || getState().simulatedError || getState().pendingRecovery) {
          return;
        }
        this.#resetForm();
        window.dispatchEvent(
          new CustomEvent("pl:import-dialog-toggle", { detail: { open: true } }),
        );
        openModalDialog(this.#dialog, {
          trigger: event.detail?.trigger || document.activeElement,
          initialFocus: this.#dropzone,
        });
        this.#form.scrollTop = 0;
      },
      { signal },
    );

    this.#bindEvents(signal);
  }

  disconnectedCallback() {
    this.#library.close();
    this.#releaseSelection();
    this.#quizHelp.close();
    this.#abort?.abort();
    this.#abort = null;
  }

  #buildDom() {
    const dialog = document.createElement("dialog");
    dialog.className = "import-modal";
    dialog.setAttribute("closedby", "any");
    dialog.setAttribute("aria-labelledby", "import-dialog-title");

    const surface = document.createElement("div");
    surface.className = "dialog";

    const header = document.createElement("div");
    header.className = "dialog__header";
    const h2 = document.createElement("h2");
    h2.id = "import-dialog-title";
    h2.className = "dialog__title";
    h2.textContent = "导入学习资料";
    this.#library = createImportLibrary((kind, material, quiz) => {
      if (kind === "book") {
        this.#selectBook({ name: material.fileName, material });
        return;
      }
      if (!quiz) {
        return;
      }
      const reuseKey = `${material.id}:${quiz.id}`;
      if (this.#selectedQuizzes.some((item) => item.reuseKey === reuseKey)) {
        return;
      }
      this.#addQuizSelection({
        name: quiz.fileName,
        reuseKey,
        data: { questions: quiz.questions, quizFileName: quiz.fileName },
      });
    });
    header.append(h2, this.#library.trigger, this.#library.panel);

    const form = document.createElement("form");
    form.id = "import-material-form";
    form.setAttribute("novalidate", "");
    form.className = "dialog__body";

    const batchInput = document.createElement("input");
    batchInput.type = "file";
    batchInput.setAttribute("aria-label", "同时选择教材和题库");
    batchInput.multiple = true;
    batchInput.accept = ".pdf,.docx,.epub,.txt,.md,.json,text/plain,application/json";
    batchInput.hidden = true;

    const bookFile = document.createElement("input");
    bookFile.type = "file";
    bookFile.setAttribute("aria-label", "教材文件");
    bookFile.accept = ".pdf,.docx,.epub,.txt,.md,text/plain";
    bookFile.hidden = true;
    const quizFile = document.createElement("input");
    quizFile.type = "file";
    quizFile.setAttribute("aria-label", "配套题库");
    quizFile.accept = ".json,application/json";
    quizFile.multiple = true;
    quizFile.hidden = true;

    this.#dropzone = createBookDropzone();
    this.#book = createFileRow("book");
    this.#quizHelp = createQuizHelp();
    this.#quizPicker = createQuizPicker(this.#quizHelp);

    const quizListWrap = document.createElement("div");
    quizListWrap.className = "import-stack";
    quizListWrap.hidden = true;
    const quizListHead = document.createElement("div");
    quizListHead.className = "import-quiz-list__head";
    const quizListHeading = document.createElement("div");
    quizListHeading.className = "import-quiz-heading";
    const quizListTitle = document.createElement("strong");
    quizListTitle.textContent = "配套题库";
    const quizListHelp = document.createElement("span");
    quizListHelp.className = "import-quiz-heading";
    quizListHeading.append(quizListTitle, quizListHelp);
    const quizListAdd = document.createElement("button");
    quizListAdd.type = "button";
    quizListAdd.className = "btn btn--secondary btn--xs";
    quizListAdd.dataset.action = "pick-quiz";
    quizListAdd.append(createIcon("plus", { size: "xs" }), "继续添加");
    quizListHead.append(quizListHeading, quizListAdd);
    const quizListEl = document.createElement("div");
    quizListEl.className = "import-quiz-list";
    quizListWrap.append(quizListHead, quizListEl);
    this.#quizListWrap = quizListWrap;
    this.#quizListEl = quizListEl;
    this.#quizListTitle = quizListTitle;
    this.#quizListHelp = quizListHelp;
    this.#quizListAdd = quizListAdd;

    const titleRow = document.createElement("div");
    titleRow.className = "import-title";
    const titleLabel = document.createElement("label");
    titleLabel.htmlFor = "import-title-input";
    titleLabel.textContent = "资料名称";
    const titleInput = document.createElement("input");
    titleInput.id = "import-title-input";
    titleInput.type = "text";
    titleInput.className = "input";
    titleInput.placeholder = "默认使用教材文件名";
    titleRow.append(titleLabel, titleInput);

    const errorEl = document.createElement("div");
    errorEl.id = "import-form-error";
    errorEl.className = "field__error import-error";
    errorEl.setAttribute("role", "alert");

    form.append(
      batchInput,
      bookFile,
      quizFile,
      this.#dropzone,
      this.#book.row,
      errorEl,
      this.#quizPicker.empty,
      this.#quizListWrap,
      titleRow,
    );

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const statusEl = document.createElement("span");
    statusEl.className = "import-footer-status";
    statusEl.setAttribute("role", "status");

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.dataset.action = "close";
    cancelBtn.textContent = "取消";

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn--primary";
    submitBtn.setAttribute("form", "import-material-form");
    submitBtn.disabled = true;
    const submitSpinner = createIcon("loader", { size: "xs", className: "import-submit__spinner" });
    submitSpinner.hidden = true;
    const submitLabel = document.createElement("span");
    submitLabel.textContent = "开始学习";
    submitBtn.append(submitSpinner, submitLabel);
    footer.append(statusEl, cancelBtn, submitBtn);

    surface.append(header, form, footer);
    dialog.append(surface);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#form = form;
    this.#batchInput = batchInput;
    this.#bookFileInput = bookFile;
    this.#quizFileInput = quizFile;
    this.#titleInput = titleInput;
    this.#errorEl = errorEl;
    this.#statusEl = statusEl;
    this.#submitBtn = submitBtn;
    this.#submitSpinner = submitSpinner;
    this.#submitLabel = submitLabel;
  }

  #updateTitle(name) {
    if (!this.#titleInput.value.trim() || this.#titleInput.value === this.#autoTitle) {
      this.#titleInput.value = name;
    }
    this.#autoTitle = name;
  }

  #releaseSelection() {
    this.#pending = null;
    this.#selectedBook = null;
    this.#selectedQuizzes = [];
    this.#quizRows.clear();
    this.#quizListEl?.replaceChildren();
  }

  #syncLibrary() {
    this.#library.sync(
      getState().materials,
      this.#selectedBook?.material,
      this.#selectedQuizzes,
    );
  }

  #selectBook(selection = null) {
    this.#pending = null;
    this.#errors.delete("batch");
    this.#errors.delete("book");
    this.#selectedBook = selection;
    const material = selection?.material;
    const name = selection?.name.replace(/\.[^.]+$/, "") || "";
    this.#updateTitle(material?.bookTitle || material?.title || name);
    this.#syncLibrary();
    this.#syncStatus();
  }

  #addQuizSelection(entry) {
    this.#pending = null;
    this.#errors.delete("batch");
    const id = String(++this.#quizSeq);
    this.#selectedQuizzes.push({ id, error: "", ...entry });
    this.#syncLibrary();
    this.#syncStatus();
  }

  #removeQuizSelection(id) {
    this.#pending = null;
    this.#errors.delete("batch");
    this.#selectedQuizzes = this.#selectedQuizzes.filter((item) => item.id !== id);
    const row = this.#quizRows.get(id);
    row?.row.remove();
    this.#quizRows.delete(id);
    this.#syncLibrary();
    this.#syncStatus();
    if (!this.#selectedQuizzes.length) {
      this.#quizPicker.add.focus({ preventScroll: true });
    } else {
      this.#quizListAdd.focus({ preventScroll: true });
    }
  }

  async #readBookFile(selection, isCurrent, onProgress) {
    if (!selection || selection.data) {
      return;
    }
    try {
      const data = selection.material || (await readBook(selection.file, isCurrent, onProgress));
      if (!isCurrent()) {
        return;
      }
      selection.data = data;
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      this.#errors.set("book", error.message || "文件读取失败，请重新选择。");
    }
    this.#syncStatus();
  }

  async #readQuizSelection(selection, isCurrent) {
    if (!selection || selection.data) {
      return;
    }
    try {
      const text = await readQuizText(selection.file);
      if (!isCurrent()) {
        return;
      }
      const { questions, error } = parseQuizJson(text, selection.name);
      if (error) {
        throw new Error(error);
      }
      selection.data = { questions, quizFileName: selection.name };
      selection.error = "";
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      selection.error = error.message || "题库读取失败，请重新选择。";
    }
    this.#syncStatus();
  }

  #ingestFiles(files, expected) {
    this.#pending = null;
    let bookFile = null;
    const quizFiles = [];
    for (const file of files) {
      const kind = /\.json$/i.test(file.name) ? "quiz" : "book";
      if ((expected && kind !== expected) || !/\.(pdf|docx|epub|txt|md|json)$/i.test(file.name)) {
        this.#errors.set(
          "batch",
          `无法使用「${file.name}」。教材支持 PDF、DOCX、EPUB、TXT，题库支持 JSON。`,
        );
        this.#syncStatus();
        return;
      }
      if (kind === "book") {
        if (bookFile) {
          this.#errors.set("batch", "一次只能放入一份教材，请重新选择。");
          this.#syncStatus();
          return;
        }
        bookFile = file;
      } else {
        quizFiles.push(file);
      }
    }
    if (bookFile) {
      this.#selectBook({ name: bookFile.name, size: bookFile.size, file: bookFile });
    }
    for (const file of quizFiles) {
      const duplicate = this.#selectedQuizzes.some(
        (item) => item.name === file.name && item.size === file.size,
      );
      if (!duplicate) {
        this.#addQuizSelection({ name: file.name, size: file.size, file });
      }
    }
  }

  #bindEvents(signal) {
    attachImeEnterGuard(this.#titleInput, () => this.#form.requestSubmit(), { signal });
    // 一次轻关闭只收起最上层的示例或文件列表，保留当前表单。
    this.#dialog.addEventListener(
      "toggle",
      ({ target }) => {
        if (target.matches("[popover]")) {
          this.#dialog.closedBy = this.#dialog.querySelector(":popover-open")
            ? "closerequest"
            : "any";
        }
      },
      { capture: true, signal },
    );
    this.#dialog.addEventListener(
      "focusin",
      ({ target }) => {
        if (target !== this.#quizHelp.trigger && !this.#quizHelp.panel.contains(target)) {
          this.#quizHelp.close();
        }
      },
      { signal },
    );
    this.#dialog.addEventListener(
      "click",
      (event) => {
        const target = event.target.closest("[data-action]");
        if (!target) {
          return;
        }
        switch (target.dataset.action) {
          case "close":
            requestCloseDialog(this.#dialog);
            break;
          case "pick-files":
            this.#batchInput.click();
            break;
          case "pick-book":
            this.#bookFileInput.click();
            break;
          case "pick-quiz":
            this.#quizFileInput.click();
            break;
          case "clear-book":
            this.#selectBook();
            this.#dropzone.focus({ preventScroll: true });
            break;
          case "remove-quiz":
            this.#removeQuizSelection(target.dataset.quizKey);
            break;
          case "download-tpl":
            downloadQuizTemplate();
            break;
        }
      },
      { signal },
    );

    for (const [input, expected] of [
      [this.#batchInput],
      [this.#bookFileInput, "book"],
      [this.#quizFileInput, "quiz"],
    ]) {
      input.addEventListener(
        "change",
        () => {
          const files = [...input.files];
          input.value = "";
          if (files.length) {
            this.#ingestFiles(files, expected);
          }
        },
        { signal },
      );
    }
    // 选好教材后仍可直接拖入题库，也可以一次替换两份文件。
    const overSurface = (target) =>
      target instanceof Element &&
      target.closest(".dialog, [popover]") === this.#form.parentElement;
    const resetDrag = () => {
      delete this.#form.dataset.dragging;
    };
    this.#dialog.addEventListener(
      "dragover",
      (event) => {
        if (this.#pending) {
          return;
        }
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          if (overSurface(event.target)) {
            this.#form.dataset.dragging = "true";
          } else {
            resetDrag();
          }
        }
      },
      { signal },
    );
    this.#dialog.addEventListener(
      "dragleave",
      (event) => {
        if (!overSurface(event.relatedTarget)) {
          resetDrag();
        }
      },
      { signal },
    );
    this.#dialog.addEventListener(
      "drop",
      (event) => {
        resetDrag();
        if (this.#pending || !event.dataTransfer.types.includes("Files")) {
          return;
        }
        event.preventDefault();
        if (!overSurface(event.target)) {
          return;
        }
        const files = [...event.dataTransfer.files];
        if (!files.length) {
          this.#pending = null;
          this.#errors.set("batch", "未收到可读取的文件，请重新选择。");
          this.#syncStatus();
        } else {
          this.#ingestFiles(files);
        }
      },
      { signal },
    );

    this.#form.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        if (!this.#submitBtn.disabled) {
          void this.#startImport();
        }
      },
      { signal },
    );
  }

  #finishImport() {
    const book = this.#selectedBook.data;
    const result = importMaterial({
      author: book.author,
      title: this.#titleInput.value.trim() || this.#autoTitle,
      bookTitle: book.bookTitle || book.title,
      bookDigest: book.bookDigest,
      fileName: this.#selectedBook.name,
      format: book.format,
      sections: book.sections,
      reuseBook: this.#selectedBook.material,
      quizzes: this.#selectedQuizzes.map((item) => item.data).filter(Boolean),
    });
    if (result.error) {
      this.#pending = null;
      this.#errors.set("batch", result.error);
      this.#syncStatus(true);
      return false;
    }
    this.#dialog.close();
    window.dispatchEvent(
      new CustomEvent("pl:material-imported", { detail: { material: result.material } }),
    );
    return true;
  }

  #quizSummary(questions, book) {
    if (!questions?.length) {
      return "";
    }
    const summary = `已校验 ${questions.length} 道题`;
    if (!book) {
      return summary;
    }
    const { ordered } = groupQuestions({
      format: book.format,
      sections: book.sections,
      questions,
    });
    const matched = ordered.filter((group) => group.index !== null);
    const linked = matched.reduce((count, group) => count + group.questions.length, 0);
    if (linked !== questions.length) {
      const prefix = linked ? `${linked} 题已关联教材，` : "";
      return `${prefix + (questions.length - linked)} 题按题库章节独立练习。`;
    }
    return `${summary}，覆盖 ${matched.length}${book.format === "PDF" ? " 页" : " 个小节"}`;
  }

  async #startImport() {
    const task = { saving: false, bookProgress: null, bookStatus: "" };
    const isCurrent = () => this.#pending === task && this.#dialog.open;
    const updateBookProgress = ({ stage, done, total }) => {
      if (!isCurrent()) {
        return;
      }
      let ratio = null;
      let statusText = "";
      if (stage === "read" && total) {
        const pct = Math.round((done / total) * 100);
        ratio = 0.04 + 0.16 * (done / total);
        statusText = `正在读取… ${pct}%`;
      } else if (stage === "pages") {
        ratio = 0.2 + 0.65 * (total ? done / total : 0);
        statusText = total ? `正在解析 ${done} / ${total} 页` : "正在解析…";
      } else if (stage === "images") {
        ratio = 0.85 + 0.1 * (total ? done / total : 0);
        statusText = total ? `正在处理图片 ${done} / ${total}` : "正在处理图片…";
      }
      const nextPct = ratio === null ? -1 : Math.round(ratio * 100);
      const prevPct = task.bookProgress === null ? -1 : Math.round(task.bookProgress * 100);
      if (statusText !== task.bookStatus || nextPct !== prevPct) {
        task.bookProgress = ratio;
        task.bookStatus = statusText;
        this.#syncStatus();
      }
    };
    this.#pending = task;
    this.#errors.clear();
    this.#syncStatus();
    await Promise.all([
      this.#readBookFile(this.#selectedBook, isCurrent, updateBookProgress),
      ...this.#selectedQuizzes.map((item) => this.#readQuizSelection(item, isCurrent)),
    ]);
    if (!isCurrent()) {
      return;
    }
    const hasQuizErrors = this.#selectedQuizzes.some((item) => item.error);
    if (this.#errors.size || hasQuizErrors) {
      this.#pending = null;
      this.#syncStatus(true);
      return;
    }

    const { sections } = this.#selectedBook.data;
    if (!sections.some((section) => section.image || section.images?.length)) {
      this.#finishImport();
      return;
    }
    task.saving = true;
    task.bookProgress = 0.96;
    task.bookStatus = "正在保存图片…";
    this.#syncStatus();
    try {
      await commitWithMedia({
        materials: [{ sections }],
        isCurrent,
        commit: () => this.#finishImport(),
      });
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      this.#pending = null;
      // 存储失败不会使已解析的文件失效，沿用同一份表单重试。
      const message = error instanceof DOMException ? "" : error.message;
      this.#errors.set("book", message || "教材图片未能保存。请检查可用空间后重试。");
      this.#syncStatus(error instanceof MissingMediaError);
      if (!this.#dialog.contains(document.activeElement)) {
        this.#submitBtn.focus();
      }
    }
  }

  #syncStatus(focus = false) {
    const busy = Boolean(this.#pending);
    const hasBook = Boolean(this.#selectedBook);
    const hasQuiz = this.#selectedQuizzes.length > 0;
    const book = this.#selectedBook?.data;
    const bookError = this.#errors.get("book");
    const quizError = this.#selectedQuizzes.some((item) => item.error);
    const batchError = this.#errors.get("batch");
    this.#form.setAttribute("aria-busy", String(busy));
    this.#submitBtn.disabled = busy || !hasBook || Boolean(batchError);
    this.#submitBtn.setAttribute("aria-busy", String(busy));
    const retry = (bookError || quizError) && !this.#submitBtn.disabled;
    this.#submitSpinner.hidden = !busy;
    this.#submitLabel.textContent = busy ? "导入中…" : retry ? "重试导入" : "开始学习";
    this.#titleInput.disabled = busy;
    this.#quizPicker.add.disabled = busy;
    this.#quizListAdd.disabled = busy;
    this.#library.trigger.disabled = busy;
    if (busy) {
      this.#library.close();
      this.#quizHelp.close();
    }
    if (retry) {
      this.#submitBtn.setAttribute("aria-describedby", bookError ? "import-book-hint" : "import-form-error");
    } else {
      this.#submitBtn.removeAttribute("aria-describedby");
    }

    const active = document.activeElement;
    this.#dropzone.hidden = hasBook;
    const unit = book?.format === "PDF" ? " 页" : " 个小节";
    this.#book.sync(this.#selectedBook, {
      loading:
        busy &&
        ((this.#selectedBook?.file && !book && !bookError) || Boolean(this.#pending?.saving)),
      busy,
      progress: this.#pending?.bookProgress ?? null,
      statusText: this.#pending?.bookStatus ?? "",
      summary: !this.#pending?.saving && book ? `已识别 ${book.sections.length}${unit}` : "",
      error: bookError,
    });
    const helpHost = hasQuiz ? this.#quizListHelp : this.#quizPicker.heading;
    if (this.#quizHelp.trigger.parentElement !== helpHost) {
      this.#quizHelp.close();
      helpHost.append(this.#quizHelp.trigger, this.#quizHelp.panel);
    }
    this.#quizPicker.empty.hidden = hasQuiz;
    this.#quizListWrap.hidden = !hasQuiz;
    this.#quizListTitle.textContent = hasQuiz
      ? `配套题库 · 已选 ${this.#selectedQuizzes.length} 套`
      : "配套题库";
    for (const item of this.#selectedQuizzes) {
      let rowCtrl = this.#quizRows.get(item.id);
      if (!rowCtrl) {
        rowCtrl = createFileRow("quiz", { suffix: item.id, hideReplace: true });
        rowCtrl.clear.dataset.action = "remove-quiz";
        rowCtrl.clear.dataset.quizKey = item.id;
        this.#quizRows.set(item.id, rowCtrl);
        this.#quizListEl.append(rowCtrl.row);
      }
      const questions = item.data?.questions;
      rowCtrl.sync(item, {
        loading: busy && item.file && !questions && !item.error,
        busy,
        summary: this.#quizSummary(questions, book),
        error: item.error,
        description: questions ? describeQuiz(questions) : "",
      });
    }

    this.#showBatchError(batchError || "");
    this.#statusEl.textContent = this.#footerMessage(hasBook, hasQuiz, quizError);
    this.#restoreFileFocus(active, focus);
  }

  #showBatchError(text) {
    if (this.#errorEl.textContent !== text) {
      this.#errorEl.textContent = text;
      if (text) {
        this.#errorEl.scrollIntoView({ block: "nearest" });
      }
    }
  }

  #footerMessage(hasBook, hasQuiz, quizError) {
    if (this.#pending?.saving) {
      return "正在保存教材图片…";
    }
    if (this.#errors.has("batch") || this.#errors.has("book")) {
      return "";
    }
    if (this.#pending) {
      return "正在读取资料，可随时取消";
    }
    if (quizError) {
      return hasBook ? "请移除异常题库后继续" : "";
    }
    if (hasBook && !hasQuiz) {
      return "可先阅读，稍后添加题库";
    }
    return hasQuiz && !hasBook ? "请补选教材" : "";
  }

  #restoreFileFocus(active, focus) {
    if (focus) {
      if (this.#errors.has("book")) {
        this.#book.replace.focus();
      } else {
        this.#quizListAdd.focus();
      }
    } else if (active === this.#dropzone && this.#dropzone.hidden) {
      this.#book.replace.focus({ preventScroll: true });
    } else if (active === this.#quizPicker.add && this.#quizPicker.empty.hidden) {
      this.#quizListAdd.focus({ preventScroll: true });
    }
  }

  #resetForm() {
    this.#form.reset();
    this.#errors.clear();
    this.#selectedBook = null;
    this.#selectedQuizzes = [];
    this.#quizRows.clear();
    this.#quizListEl.replaceChildren();
    this.#updateTitle("");
    this.#syncLibrary();
    this.#syncStatus();
  }
}

/**
 * 读书笔记 / 图片摘录弹窗（1:1 还原 note-dialog.tsx：摘录折叠 + 会话草稿 + 失焦校验）
 */
class PlNoteDialog extends HTMLElement {
  #initialized = false;
  #abort = null;
  #dialog = null;
  #form = null;
  #heading = null;
  #toggleQuoteBtn = null;
  #toggleQuoteLabel = null;
  #toggleQuoteIcon = null;
  #quoteBox = null;
  #section = null;
  #clipSummary = null;
  #clipAbort = null;
  #textarea = null;
  #errorEl = null;
  #draftHint = null;
  #deleteBtn = null;
  #saveBtn = null;
  #context = null;
  #quoteExpanded = true;
  #dirty = false;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }
    bindDialogFocusRestore(this.#dialog, signal);

    window.addEventListener(
      "pl:open-note-dialog",
      (event) => {
        const detail = event.detail || {};
        const key = makeNoteDraftKey(detail);
        const draft = getState().noteDrafts[key];
        // 同一位置有未提交的文字时，先恢复编辑，避免快速摘录代替用户确认草稿。
        if (detail.excerptAction === "save" && !draft) {
          void this.#saveNote(detail, detail.content ?? "");
          return;
        }
        this.#context = { ...detail, id: detail.id || draft?.noteId };
        this.#dirty = Boolean(draft);
        this.#quoteExpanded = true;
        this.#prepareEditor(detail, draft?.content ?? detail.content ?? "");

        openModalDialog(this.#dialog, {
          trigger: detail.trigger || document.activeElement,
          initialFocus: this.#form.hidden ? null : this.#textarea,
        });
      },
      { signal },
    );

    this.#dialog.addEventListener(
      "close",
      () => {
        if (this.#dialog.open) {
          return;
        }
        this.#clipAbort?.abort();
        // 新增笔记或保存草稿后，原来的入口会消失，改为聚焦对应的编辑按钮。
        if (
          document.activeElement === document.body ||
          this.#dialog.contains(document.activeElement)
        ) {
          this.#context?.restoreFocus?.();
        }
        this.#context = null;
      },
      { signal },
    );
    this.#dialog.addEventListener(
      "beforetoggle",
      (event) => {
        if (event.newState === "closed") {
          this.#clipAbort?.abort();
        }
      },
      { signal },
    );
    signal.addEventListener("abort", () => this.#clipAbort?.abort(), { once: true });
    this.#toggleQuoteBtn.addEventListener(
      "click",
      () => {
        this.#quoteExpanded = !this.#quoteExpanded;
        this.#quoteBox.hidden = !this.#quoteExpanded;
        this.#syncQuoteToggle();
      },
      { signal },
    );

    this.#dialog.addEventListener(
      "click",
      (event) => {
        const btn = event.target.closest('[data-action="close"]');
        if (btn) {
          if (btn.dataset.discard === "true" && this.#context?.materialId) {
            setNoteDraft({ ...this.#context, content: null });
          }
          requestCloseDialog(this.#dialog);
        }
      },
      { signal },
    );

    this.#deleteBtn.addEventListener(
      "click",
      () => {
        if (!this.#context?.materialId || !this.#context?.id) {
          return;
        }
        const isClip = Boolean(this.#context.area);
        const deleted = deleteNote(this.#context.materialId, this.#context.id);
        if (deleted) {
          window.dispatchEvent(
            new CustomEvent("pl:toast", {
              detail: {
                subject: isClip ? "框选标注" : "笔记",
                message: "已删除",
                tone: "neutral",
              },
            }),
          );
        }
        this.#dialog.close();
      },
      { signal },
    );

    this.#textarea.addEventListener(
      "input",
      () => {
        this.#dirty = true;
        // 超过六行后，输入或粘贴到末尾时露出完整的最后一行。
        if (this.#textarea.selectionStart === this.#textarea.value.length) {
          this.#textarea.scrollTop = this.#textarea.scrollHeight;
        }
        if (this.#context?.materialId) {
          setNoteDraft({ ...this.#context, content: this.#textarea.value });
        }
        if (
          this.#textarea.getAttribute("aria-invalid") === "true" &&
          this.#textarea.validity.valid
        ) {
          this.#textarea.removeAttribute("aria-invalid");
          this.#errorEl.textContent = "";
        }
        this.#syncSaveState();
      },
      { signal },
    );

    // 晚报早消：失焦时校验
    this.#textarea.addEventListener(
      "blur",
      () => {
        if (!this.#context?.area && this.#dirty && !this.#textarea.value.trim()) {
          this.#textarea.setAttribute("aria-invalid", "true");
          this.#textarea.setAttribute("aria-describedby", this.#errorEl.id);
          this.#errorEl.textContent = "请输入笔记内容后再保存。";
        }
      },
      { signal },
    );

    this.#form.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        const isClip = Boolean(this.#context?.area);
        if (!isClip && (!this.#form.checkValidity() || !this.#textarea.value.trim())) {
          this.#textarea.setAttribute("aria-invalid", "true");
          this.#textarea.setAttribute("aria-describedby", this.#errorEl.id);
          this.#errorEl.textContent = "请输入笔记内容后再保存。";
          this.#textarea.focus();
          return;
        }
        if (this.#context?.materialId) {
          void this.#saveNote(this.#context, this.#textarea.value);
        }
        this.#dialog.close();
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
  }

  #prepareEditor(detail, content) {
    const isClip = Boolean(detail.area);
    const hasQuote = Boolean(detail.quote);
    this.#form.hidden = false;
    this.#heading.textContent = isClip
      ? detail.id
        ? "编辑笔记"
        : "框选标注"
      : !hasQuote
        ? detail.id
          ? "编辑页面笔记"
          : "给本页批注写笔记"
        : detail.id && content
          ? "编辑笔记"
          : "写笔记";
    this.#textarea.required = !isClip;
    this.#textarea.value = content;
    this.#textarea.setSelectionRange(0, 0);
    this.#textarea.removeAttribute("aria-describedby");
    this.#textarea.placeholder = isClip
      ? "写下这条框选标注的想法或笔记（留空则仅保存标注）…"
      : "写下你的理解、易错点或补充推导…";
    this.#textarea.removeAttribute("aria-invalid");
    this.#errorEl.textContent = "";
    this.#deleteBtn.hidden = !detail.id;
    this.#deleteBtn.textContent = isClip ? "删除标注" : "删除笔记";
    this.#syncSaveState();
    this.#showExcerpt(detail, isClip);
  }

  #showExcerpt(detail, isClip) {
    const hasQuote = Boolean(detail.quote);
    const book = getState().materials.find((m) => m.id === detail.materialId);
    const section = book?.sections[detail.sectionIndex ?? 0];
    this.#section.textContent = section?.title || "";
    this.#section.title = this.#section.textContent;
    this.#section.classList.toggle("sr-only", hasQuote);
    this.#quoteBox.textContent = detail.quote || "";
    this.#quoteBox.hidden = !hasQuote;
    this.#toggleQuoteBtn.hidden = !hasQuote;
    this.#syncQuoteToggle();

    this.#clipSummary.hidden = !isClip;
    this.#clipAbort?.abort();
    if (isClip && section) {
      const recognize = detail.excerptAction === "recognize";
      this.#heading.textContent = recognize ? "识别文字" : detail.id ? "编辑笔记" : "框选标注";
      this.#form.hidden = recognize;
      this.#clipAbort = new AbortController();
      showClipPreview({
        host: this.#clipSummary,
        section,
        area: detail.area,
        textarea: this.#textarea,
        signal: this.#clipAbort.signal,
        pageNumber: (detail.sectionIndex ?? 0) + 1,
        onEdit: recognize
          ? () => {
              this.#heading.textContent = detail.id ? "编辑笔记" : "框选标注";
              this.#form.hidden = false;
              this.#textarea.focus();
            }
          : undefined,
      });
    }
  }

  async #saveNote(context, content) {
    const editing = Boolean(context.id);
    const route = location.hash;
    const sectionIndex = context.sectionIndex ?? 0;
    const noteId = saveNote(context.materialId, {
      id: context.id,
      sectionIndex,
      quote: context.quote || "",
      range: context.range,
      area: context.area || null,
      content,
    });
    if (noteId && context.quote && !context.area) {
      const material = getMaterialById(context.materialId);
      const section = material?.sections[sectionIndex];
      const range = context.range ?? (section ? uniqueRange(section.paragraphs, context.quote) : null);
      if (material && range) {
        const hasHighlight = markSelection(material, sectionIndex, "highlight", range).active;
        const hasUnderline = markSelection(material, sectionIndex, "underline", range).active;
        if (!hasHighlight && !hasUnderline) {
          addAnnotation(context.materialId, sectionIndex, context.quote, "highlight", range);
        }
      }
    }
    const temporary = isSessionOnly();
    if (
      !noteId ||
      getState().storageError ||
      (!temporary && !(await retryPersist())) ||
      route !== location.hash
    ) {
      return;
    }
    const subject = context.area ? (content.trim() ? "标注与笔记" : "框选标注") : "笔记";
    const result = editing ? "已更新" : "已保存";
    window.dispatchEvent(
      new CustomEvent("pl:toast", {
        detail: {
          subject,
          message: result,
          tone: "success",
        },
      }),
    );
  }

  #syncQuoteToggle() {
    this.#toggleQuoteBtn.setAttribute("aria-expanded", String(this.#quoteExpanded));
    this.#toggleQuoteLabel.textContent = this.#quoteExpanded ? "收起摘录" : "展开摘录";
    this.#toggleQuoteIcon.dataset.expanded = String(this.#quoteExpanded);
  }

  #syncSaveState() {
    const isClip = Boolean(this.#context?.area);
    const hasVal = this.#textarea.value.trim().length > 0;
    this.#saveBtn.textContent = isClip ? (hasVal ? "保存笔记" : "保存标注") : "保存笔记";
    this.#saveBtn.disabled = !(hasVal || isClip);
    this.#draftHint.textContent = getState().storageError
      ? "未能写入本机，请重试保存"
      : this.#dirty
        ? "草稿仅本次保留，取消会丢弃"
        : "";
  }

  #buildDom() {
    const dialog = document.createElement("dialog");
    dialog.className = "dialog dialog--sm";
    dialog.setAttribute("closedby", "closerequest");
    dialog.setAttribute("aria-labelledby", "note-dialog-title");

    const header = document.createElement("div");
    header.className = "dialog__header";
    const h2 = document.createElement("h2");
    h2.id = "note-dialog-title";
    h2.className = "dialog__title";
    h2.textContent = "添加笔记";

    const toggleQuoteBtn = document.createElement("button");
    toggleQuoteBtn.type = "button";
    toggleQuoteBtn.className = "btn btn--link btn--sm";
    toggleQuoteBtn.setAttribute("aria-controls", "note-dialog-quote");
    toggleQuoteBtn.hidden = true;
    const toggleQuoteLabel = document.createElement("span");
    toggleQuoteLabel.textContent = "收起摘录";
    const toggleQuoteIcon = createIcon("chevron-down", {
      size: "xs",
      className: "note-dialog-chevron",
    });
    toggleQuoteBtn.append(toggleQuoteLabel, toggleQuoteIcon);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    const row = document.createElement("div");
    row.className = "note-header";
    row.append(h2, toggleQuoteBtn, closeBtn);
    this.#section = document.createElement("p");
    this.#section.id = "note-section-title";
    dialog.setAttribute("aria-describedby", this.#section.id);
    header.append(row, this.#section);

    const form = document.createElement("form");
    form.id = "note-editor-form";
    form.setAttribute("novalidate", "");
    form.className = "dialog__body";

    const quoteBox = document.createElement("blockquote");
    quoteBox.id = "note-dialog-quote";
    quoteBox.className = "study-card__quote";
    quoteBox.hidden = true;

    const clipSummary = document.createElement("div");
    clipSummary.className = "clip-preview t-caption";
    clipSummary.hidden = true;

    const field = document.createElement("div");
    field.className = "field";
    const label = document.createElement("label");
    label.className = "field__label";
    label.htmlFor = "note-content-input";
    label.textContent = "笔记内容";
    const textarea = document.createElement("textarea");
    textarea.id = "note-content-input";
    textarea.className = "textarea";
    textarea.rows = 3;
    textarea.required = true;
    textarea.placeholder = "写下你的理解、易错点或补充推导…";
    const errorEl = document.createElement("p");
    errorEl.id = "note-content-error";
    errorEl.className = "field__error";
    errorEl.setAttribute("role", "status");
    errorEl.setAttribute("aria-live", "polite");
    field.append(label, textarea, errorEl);

    quoteBox.setAttribute("aria-label", "原文摘录");
    label.className = "sr-only";
    form.append(field);

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const draftHint = document.createElement("span");
    draftHint.className = "import-footer-status";
    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn--danger btn--sm";
    deleteBtn.textContent = "删除笔记";
    deleteBtn.hidden = true;
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.dataset.action = "close";
    cancelBtn.dataset.discard = "true";
    cancelBtn.textContent = "取消";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn--primary";
    saveBtn.setAttribute("form", "note-editor-form");
    saveBtn.textContent = "保存笔记";
    const actions = document.createElement("div");
    actions.className = "note-actions";
    actions.append(cancelBtn, saveBtn);
    footer.append(deleteBtn, draftHint, actions);
    form.append(footer);
    dialog.append(header, quoteBox, clipSummary, form);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#form = form;
    this.#heading = h2;
    this.#toggleQuoteBtn = toggleQuoteBtn;
    this.#toggleQuoteLabel = toggleQuoteLabel;
    this.#toggleQuoteIcon = toggleQuoteIcon;
    this.#quoteBox = quoteBox;
    this.#clipSummary = clipSummary;
    this.#textarea = textarea;
    this.#errorEl = errorEl;
    this.#draftHint = draftHint;
    this.#deleteBtn = deleteBtn;
    this.#saveBtn = saveBtn;
  }
}

/**
 * 不可逆操作确认弹窗（初始焦点落在安全“取消”按钮）
 */
class PlConfirmDialog extends HTMLElement {
  #initialized = false;
  #abort = null;
  #dialog = null;
  #titleEl = null;
  #bodyEl = null;
  #cancelBtn = null;
  #confirmBtn = null;
  #onConfirm = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }
    bindDialogFocusRestore(this.#dialog, signal);

    window.addEventListener(
      "pl:open-confirm",
      (event) => {
        const detail = event.detail || {};
        this.#titleEl.textContent = detail.title || "确认操作";
        this.#bodyEl.tabIndex = detail.title === "确认移除教材？" ? 0 : -1;
        this.#bodyEl.classList.toggle(
          "maintenance-message",
          detail.title === "重启并进入恢复维护？",
        );
        if (detail.contentNode instanceof Node) {
          this.#bodyEl.replaceChildren(detail.contentNode);
        } else {
          this.#bodyEl.textContent = detail.message || "";
        }
        this.#confirmBtn.textContent = detail.confirmLabel || "确认";
        this.#confirmBtn.className = detail.danger ? "btn btn--danger" : "btn btn--primary";
        this.#onConfirm = typeof detail.onConfirm === "function" ? detail.onConfirm : null;
        openModalDialog(this.#dialog, {
          trigger: detail.trigger || document.activeElement,
          initialFocus: this.#cancelBtn,
        });
      },
      { signal },
    );

    this.#cancelBtn.addEventListener("click", () => requestCloseDialog(this.#dialog), { signal });
    this.#confirmBtn.addEventListener(
      "click",
      () => {
        const cb = this.#onConfirm;
        this.#onConfirm = null;
        this.#dialog.close();
        if (cb) {
          cb();
        }
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
  }

  #buildDom() {
    const dialog = document.createElement("dialog");
    dialog.className = "dialog dialog--sm";
    dialog.setAttribute("closedby", "closerequest");
    dialog.setAttribute("aria-labelledby", "confirm-dialog-title");
    dialog.setAttribute("aria-describedby", "confirm-dialog-desc");

    const header = document.createElement("div");
    header.className = "dialog__header";
    const h2 = document.createElement("h2");
    h2.id = "confirm-dialog-title";
    h2.className = "dialog__title";
    header.append(h2);

    const body = document.createElement("div");
    body.className = "dialog__body";
    const p = document.createElement("div");
    p.id = "confirm-dialog-desc";
    p.className = "t-body";
    body.append(p);

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.textContent = "取消";
    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "btn btn--danger";
    confirmBtn.textContent = "确认移除";
    footer.append(cancelBtn, confirmBtn);

    dialog.append(header, body, footer);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#titleEl = h2;
    this.#bodyEl = p;
    this.#cancelBtn = cancelBtn;
    this.#confirmBtn = confirmBtn;
  }
}

export function downloadQuizTemplate() {
  const blob = new Blob([SAMPLE_QUIZ_TEMPLATE], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "PageLoop-题库模板.json";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * 题目与教材小节预览弹窗（1:1 对齐 3 列表结构与独立练习分组说明）
 */
class PlQuizPreviewDialog extends HTMLElement {
  #initialized = false;
  #abort = null;
  #dialog = null;
  #titleEl = null;
  #descEl = null;
  #locationHeader = null;
  #tbody = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }
    bindDialogFocusRestore(this.#dialog, signal);

    window.addEventListener(
      "pl:open-quiz-preview",
      (event) => {
        const material = event.detail?.material;
        const quiz = event.detail?.quiz ?? getActiveQuiz(material);
        if (!material || !quiz) {
          return;
        }
        const questions = quiz.questions;
        const { byNumber } = groupQuestions({ ...material, questions });
        const independentCount = questions.filter(
          (q) => byNumber.get(q.number).index === null,
        ).length;
        const allIndependent = independentCount === questions.length;
        const isPdf = material.format === "PDF";
        const locationLabel = independentCount > 0 ? "练习分组" : `教材${isPdf ? "页码" : "小节"}`;
        this.#titleEl.textContent = `题目与${locationLabel}`;
        this.#locationHeader.textContent = locationLabel;
        this.#descEl.replaceChildren(
          quiz.fileName || material.quizFileName || "配套题库.json",
          " · 共 ",
          String(questions.length),
          " 题",
        );
        if (independentCount) {
          const subtitle = document.createElement("span");
          subtitle.textContent = allIndependent
            ? "全部按题库章节独立练习。"
            : `${independentCount} 题按题库章节独立练习。`;
          this.#descEl.append(subtitle);
        }
        this.#tbody.closest("table").setAttribute("aria-label", this.#titleEl.textContent);
        this.#renderQuizRows(material, questions, byNumber, allIndependent);
        openModalDialog(this.#dialog, {
          trigger: event.detail?.trigger || document.activeElement,
        });
      },
      { signal },
    );

    this.#dialog.addEventListener(
      "click",
      (event) => {
        if (event.target.closest('[data-action="close"]')) {
          requestCloseDialog(this.#dialog);
        }
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
  }

  #sourceLabel(format, index, section) {
    if (index === null) {
      return "独立练习";
    }
    const page = format === "PDF" ? `第 ${index + 1} 页` : null;
    return page === section ? null : page;
  }

  #renderQuizRows(material, questions, byNumber, allIndependent) {
    const rows = document.createDocumentFragment();
    for (const q of questions) {
      const tr = document.createElement("tr");
      const tdNum = document.createElement("th");
      tdNum.scope = "row";
      tdNum.className = "t-num";
      tdNum.textContent = String(q.number);

      const tdPrompt = document.createElement("td");
      const typeEl = document.createElement("span");
      typeEl.className = "quiz-table__type";
      typeEl.textContent = typeNames[q.type] || "练习题";
      const textEl = document.createElement("span");
      textEl.textContent = q.prompt;
      tdPrompt.append(typeEl, textEl);

      const tdSec = document.createElement("td");
      const source =
        !allIndependent && this.#sourceLabel(material.format, byNumber.get(q.number).index, q.section);
      if (source) {
        const label = document.createElement("span");
        label.className = "quiz-table__type";
        label.textContent = source;
        tdSec.append(label);
      }
      tdSec.append(q.section);

      tr.append(tdNum, tdPrompt, tdSec);
      rows.append(tr);
    }
    this.#tbody.replaceChildren(rows);
  }

  #buildDom() {
    const dialog = document.createElement("dialog");
    dialog.className = "dialog";
    dialog.setAttribute("closedby", "any");
    dialog.setAttribute("aria-labelledby", "quiz-preview-title");
    dialog.setAttribute("aria-describedby", "quiz-preview-desc");

    const header = document.createElement("div");
    header.className = "dialog__header";
    const heading = document.createElement("div");
    heading.className = "dialog__heading";
    const h2 = document.createElement("h2");
    h2.id = "quiz-preview-title";
    h2.className = "dialog__title";
    h2.textContent = "题目与教材小节";
    const desc = document.createElement("p");
    desc.id = "quiz-preview-desc";
    desc.className = "t-caption";
    heading.append(h2);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    header.append(heading, closeBtn);

    const body = document.createElement("section");
    body.className = "dialog__body";
    body.setAttribute("aria-label", "题库预览");
    body.tabIndex = 0;
    const table = document.createElement("table");
    table.className = "quiz-table";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    const thNum = Object.assign(document.createElement("th"), {
      scope: "col",
      textContent: "题号",
    });
    const thQ = Object.assign(document.createElement("th"), { scope: "col", textContent: "题目" });
    const thLoc = Object.assign(document.createElement("th"), {
      scope: "col",
      textContent: "教材小节",
    });
    hr.append(thNum, thQ, thLoc);
    thead.append(hr);
    const tbody = document.createElement("tbody");
    table.append(thead, tbody);
    body.append(desc, table);

    dialog.append(header, body);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#titleEl = h2;
    this.#descEl = desc;
    this.#locationHeader = thLoc;
    this.#tbody = tbody;
  }
}

/**
 * AI 出题 / 答题提示词预览与复制弹窗
 */
class PlAiPromptDialog extends HTMLElement {
  #initialized = false;
  #feedback = null;
  #copyRequest = 0;
  #abort = null;
  #dialog = null;
  #titleEl = null;
  #descEl = null;
  #textarea = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }
    bindDialogFocusRestore(this.#dialog, signal);

    window.addEventListener(
      "pl:open-ai-prompt",
      (event) => {
        const detail = event.detail || {};
        this.#titleEl.textContent = detail.title || "AI 提示词";
        this.#descEl.textContent =
          detail.description || "PageLoop 不会向外部发送数据，请复制后手动交给 AI。";
        this.#textarea.value = (detail.content || AI_ANSWER_BASE_PROMPT).trim();
        this.#textarea.setSelectionRange(0, 0);
        this.#textarea.scrollTop = 0;
        this.#feedback.textContent = "";
        const copy = this.#dialog.querySelector('[data-action="copy"]');
        copy.removeAttribute("aria-disabled");
        copy.textContent = "复制提示词";
        this.#copyRequest++;
        openModalDialog(this.#dialog, {
          trigger: detail.trigger || document.activeElement,
        });
      },
      { signal },
    );

    this.#dialog.addEventListener(
      "click",
      async (event) => {
        const target = event.target.closest("[data-action]");
        if (!target) {
          return;
        }
        if (target.dataset.action === "close") {
          requestCloseDialog(this.#dialog);
        } else if (target.dataset.action === "copy") {
          await this.#copyPrompt(target);
        }
      },
      { signal },
    );
  }

  async #copyPrompt(target) {
    if (target.getAttribute("aria-disabled") === "true") {
      return;
    }
    const request = this.#copyRequest;
    target.setAttribute("aria-disabled", "true");
    target.textContent = "正在复制…";
    try {
      await navigator.clipboard.writeText(this.#textarea.value);
      if (request === this.#copyRequest) {
        this.#feedback.textContent = "已复制";
      }
    } catch {
      if (request === this.#copyRequest && this.#dialog.open) {
        this.#textarea.focus();
        this.#textarea.select();
        this.#feedback.textContent = "无法自动复制，请手动复制上方文字。";
      }
    } finally {
      if (request === this.#copyRequest) {
        target.removeAttribute("aria-disabled");
        target.textContent = "复制提示词";
      }
    }
  }

  disconnectedCallback() {
    this.#copyRequest++;
    this.#abort?.abort();
    this.#abort = null;
  }

  #buildDom() {
    const dialog = document.createElement("dialog");
    dialog.className = "dialog";
    dialog.setAttribute("closedby", "any");
    dialog.setAttribute("aria-labelledby", "ai-prompt-title");
    dialog.setAttribute("aria-describedby", "ai-prompt-desc");

    const header = document.createElement("div");
    header.className = "dialog__header";
    const heading = document.createElement("div");
    heading.className = "dialog__heading";
    const h2 = document.createElement("h2");
    h2.id = "ai-prompt-title";
    h2.className = "dialog__title";
    h2.textContent = "AI 提示词";
    const desc = document.createElement("p");
    desc.id = "ai-prompt-desc";
    desc.className = "t-caption";
    heading.append(h2, desc);

    header.append(heading);
    const textarea = document.createElement("textarea");
    textarea.className = "textarea";
    textarea.readOnly = true;
    textarea.rows = 10;
    textarea.setAttribute("aria-label", "提示词内容");
    textarea.autofocus = true;

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.dataset.action = "close";
    cancelBtn.textContent = "关闭";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn--primary";
    copyBtn.dataset.action = "copy";
    copyBtn.textContent = "复制提示词";
    this.#feedback = document.createElement("span");
    this.#feedback.setAttribute("role", "status");
    footer.append(this.#feedback, cancelBtn, copyBtn);
    dialog.append(header, textarea, footer);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#titleEl = h2;
    this.#descEl = desc;
    this.#textarea = textarea;
  }
}

const typeNames = {
  single_choice: "单选题",
  multiple_choice: "多选题",
  fill_blank: "填空题",
  short_answer: "简答题",
  essay: "论述题",
};
export function buildAnswerPrompt(question, record, view = "practice") {
  const submitted =
    view === "mistake" ||
    (record?.submitted !== null && record?.submitted !== undefined && !record.retrying);
  const answer = submitted ? record?.submitted : record?.draft;
  const data = {
    章节: question.section,
    题型: typeNames[question.type] || "简答题",
    题目: question.prompt,
    选项: question.options,
    空位:
      question.type === "fill_blank"
        ? question.answer.map((_, index) => question.labels?.[index] ?? `第 ${index + 1} 空`)
        : undefined,
    我的作答: answer?.length
      ? question.type === "single_choice" && !Array.isArray(answer)
        ? [answer]
        : answer
      : "尚未作答",
    ...(submitted && {
      原文摘录: question.quote,
      参考答案: question.referenceAnswer,
      正确答案: question.answer,
      解析: question.explanation,
    }),
  };
  return `本次任务为「${submitted ? "讲解" : "提示"}」。\n\n${JSON.stringify(data, null, 2)}\n\n${AI_ANSWER_BASE_PROMPT.trim()}`;
}

/**
 * 备份资料库弹窗，浏览器先试读快照，确认后触发本地下载。
 */
class PlBackupDialog extends HTMLElement {
  #initialized = false;
  #abort = null;
  #dialog = null;
  #summaryEl = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }
    bindDialogFocusRestore(this.#dialog, signal);

    window.addEventListener(
      "pl:open-backup",
      (event) => {
        const picker = typeof window.showDirectoryPicker === "function";
        this.#dialog.querySelector('[data-action="start-backup"]').textContent = picker
          ? "选择文件夹"
          : "生成备份快照";
        this.#summaryEl.textContent = picker
          ? "选择文件夹后会先保存本窗口的学习记录，再生成快照供你核对。未确认的笔记、其他窗口未保存的输入和快照之后的修改不会写进这份备份。"
          : "生成快照后可以继续编辑，确认后浏览器将下载 ZIP 备份。未确认的笔记和快照之后的修改不会写进这份备份。";
        openModalDialog(this.#dialog, {
          trigger: event.detail?.trigger || document.activeElement,
        });
      },
      { signal },
    );

    this.#dialog.addEventListener(
      "click",
      (event) => {
        const action = event.target.closest("[data-action]")?.dataset.action;
        if (action === "close") {
          requestCloseDialog(this.#dialog);
        } else if (action === "start-backup") {
          void this.#chooseFolder();
        }
      },
      { signal },
    );
  }

  async #chooseFolder() {
    const dialog = this.#dialog;
    const choose = dialog.querySelector('[data-action="start-backup"]');
    if (choose.disabled) {
      return;
    }
    choose.disabled = true;
    const controller = new AbortController();
    dialog.addEventListener("close", () => controller.abort(), { signal: controller.signal });
    try {
      const directory = await window.showDirectoryPicker?.({ mode: "readwrite" });
      if (!dialog.open || controller.signal.aborted || !this.isConnected) {
        return;
      }
      dialog.close();
      void startBackupPrepare(directory);
    } catch (error) {
      if (error.name !== "AbortError" && dialog.open) {
        this.#summaryEl.textContent = "无法访问文件夹，请检查浏览器权限后重新选择。";
      }
    } finally {
      controller.abort();
      choose.disabled = false;
    }
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
  }

  #buildDom() {
    const dialog = document.createElement("dialog");
    dialog.className = "dialog dialog--sm";
    dialog.setAttribute("closedby", "closerequest");
    dialog.setAttribute("aria-labelledby", "backup-dialog-title");

    const header = document.createElement("div");
    header.className = "dialog__header";
    const h2 = document.createElement("h2");
    h2.id = "backup-dialog-title";
    h2.className = "dialog__title";
    h2.textContent = "备份资料库";
    header.append(h2);

    const body = document.createElement("div");
    body.className = "dialog__body";
    const desc = document.createElement("p");
    desc.className = "dialog-description";
    desc.id = "backup-description";
    dialog.setAttribute("aria-describedby", desc.id);
    desc.textContent =
      "备份包含当前资料库的教材内容、题库、答案、草稿、笔记和标注，不含导入的原始文件。ZIP 仅可在当前版本恢复，文件未加密，请妥善保管，并在其他存储设备上另存一份。校验时会在本机暂存明文副本，异常中断后可能保留。";
    const summary = document.createElement("p");
    header.append(desc);
    body.append(summary);

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.dataset.action = "close";
    cancelBtn.textContent = "取消";
    const exportBtn = document.createElement("button");
    exportBtn.type = "button";
    exportBtn.className = "btn btn--primary";
    exportBtn.dataset.action = "start-backup";
    exportBtn.title = "备份仅可在当前版本恢复";
    exportBtn.textContent = "生成备份快照";
    footer.append(cancelBtn, exportBtn);

    dialog.append(header, body, footer);
    this.replaceChildren(dialog);
    this.#dialog = dialog;
    this.#summaryEl = summary;
  }
}

/**
 * 恢复预检弹窗（1:1 还原 restore-dialog.tsx，无嵌套 dialog__body，确认后直达 #/recovery）
 */
class PlRestoreDialog extends HTMLElement {
  #initialized = false;
  #abort = null;
  #dialog = null;
  #fileInput = null;
  #statusBox = null;
  #confirming = false;
  #preview = null;
  #preflightId = 0;
  #titleEl = null;
  #descEl = null;
  #primaryBtn = null;
  #maintBtn = null;
  #cancelBtn = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }
    bindDialogFocusRestore(this.#dialog, signal);

    window.addEventListener(
      "pl:open-restore",
      (event) => {
        this.#preview = null;
        this.#resetView();
        openModalDialog(this.#dialog, {
          trigger: event.detail?.trigger || document.activeElement,
        });
      },
      { signal },
    );

    this.#dialog.addEventListener(
      "close",
      () => {
        if (!this.#dialog.open) {
          this.#preflightId++;
        }
      },
      { signal },
    );
    this.#dialog.addEventListener(
      "cancel",
      (event) => {
        if (this.#confirming) {
          event.preventDefault();
          this.#resetView();
          this.#maintBtn.focus();
        }
      },
      { signal },
    );

    this.#fileInput.addEventListener(
      "change",
      async () => {
        const file = this.#fileInput.files?.[0];
        this.#fileInput.value = "";
        if (!file) {
          return;
        }
        await this.#validateSnapshot(file);
      },
      { signal },
    );

    this.#dialog.addEventListener(
      "click",
      async (event) => {
        const action = event.target.closest("[data-action]")?.dataset.action;
        if (action === "close") {
          if (this.#confirming) {
            this.#resetView();
            this.#maintBtn.focus();
          } else {
            requestCloseDialog(this.#dialog);
          }
        } else if (action === "choose-backup") {
          this.#fileInput.click();
        } else if (action === "enter-maintenance") {
          this.#showMaintenanceConfirm();
        } else if (action === "confirm-maintenance") {
          const id = this.#preflightId;
          const saved = !Object.keys(getState().noteDrafts).length && (await retryPersist());
          if (!this.#dialog.open || !this.#confirming || this.#preflightId !== id) {
            return;
          }
          if (!saved) {
            this.#statusBox.setAttribute("role", "alert");
            this.#statusBox.textContent = "请先处理未确认的笔记并完成保存，再进入维护。";
            return;
          }
          this.#dialog.close();
          navigateTo("/recovery");
        }
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
  }

  #resetView() {
    this.#preflightId++;
    this.#statusBox.removeAttribute("role");
    this.#statusBox.removeAttribute("aria-busy");
    this.#primaryBtn.disabled = false;
    this.#primaryBtn.hidden = false;
    this.#confirming = false;
    this.#titleEl.textContent = "恢复预检";
    this.#descEl.textContent = this.#preview ? "" : "本次只检查备份，不会替换当前资料库。";
    if (this.#preview) {
      this.#statusBox.replaceChildren(...this.#preview);
      this.#primaryBtn.hidden = true;
    } else {
      const info = document.createElement("p");
      info.className = "t-body";
      info.textContent =
        "请选择来源可信的 PageLoop ZIP 备份。预检会在本机暂存明文副本，异常中断后可能保留。";
      this.#statusBox.replaceChildren(info);
    }
    this.#cancelBtn.textContent = this.#preview ? "关闭" : "取消";
    this.#primaryBtn.textContent = "选择备份文件";
    this.#primaryBtn.dataset.action = "choose-backup";
    this.#primaryBtn.className = "btn btn--primary";
    this.#maintBtn.hidden = false;
  }

  #showMaintenanceConfirm() {
    this.#confirming = true;
    this.#primaryBtn.hidden = false;
    this.#titleEl.textContent = "重启并进入恢复维护？";
    this.#descEl.textContent =
      "请先保存并退出其他 PageLoop 窗口。本窗口会等待学习记录保存完毕，再退出并打开维护窗口。";
    const tip = document.createElement("p");
    tip.className = "t-body";
    tip.textContent =
      "进入后可选择 ZIP 备份或保留的旧库。只有重新预检并确认后，才会切换整份资料库。";
    this.#statusBox.replaceChildren(tip);
    this.#cancelBtn.textContent = "取消";
    this.#primaryBtn.textContent = "重启并进入维护";
    this.#primaryBtn.dataset.action = "confirm-maintenance";
    this.#primaryBtn.className = "btn btn--primary";
    this.#maintBtn.hidden = true;
    this.#cancelBtn.focus({ preventScroll: true });
  }

  async #validateSnapshot(file) {
    const id = ++this.#preflightId;
    const isCurrent = () => id === this.#preflightId && this.#dialog.open && this.isConnected;
    const expected = getState();
    this.#cancelBtn.focus();
    this.#primaryBtn.disabled = true;
    this.#maintBtn.hidden = true;
    this.#statusBox.setAttribute("aria-busy", "true");
    const progress = document.createElement("p");
    progress.setAttribute("role", "status");
    progress.setAttribute("aria-live", "polite");
    progress.textContent = "正在逐本试读教材、题库和学习记录…";
    this.#statusBox.replaceChildren(progress);
    try {
      const summary = await readBackupFile(file, isCurrent);
      if (!isCurrent()) {
        return;
      }
      await checkRecoverySpace({ ...summary, kind: "restore" }, expected);
      if (!isCurrent()) {
        return;
      }
      const banner = document.createElement("div");
      banner.className = "banner banner--success";
      banner.setAttribute("role", "status");
      banner.setAttribute("aria-live", "polite");
      banner.append(
        createIcon("check", { size: "sm", tone: "success" }),
        "恢复预检通过。当前资料库未更改。",
      );
      this.#preview = [banner, renderSnapshotDetails({ ...summary, fileName: null })];
      this.#statusBox.replaceChildren(...this.#preview);
      this.#primaryBtn.hidden = true;
      this.#maintBtn.hidden = false;
    } catch (err) {
      if (id !== this.#preflightId || !this.#dialog.open || !this.isConnected) {
        return;
      }
      const banner = document.createElement("div");
      banner.className = "banner banner--error";
      banner.setAttribute("role", "alert");
      banner.append(
        createIcon("close"),
        Object.assign(document.createElement("div"), {
          textContent: `预检未通过。${err.message}当前资料库未更改。`,
        }),
      );
      this.#statusBox.replaceChildren(banner);
      this.#primaryBtn.hidden = true;
    } finally {
      if (id === this.#preflightId) {
        this.#descEl.textContent = "";
        this.#cancelBtn.textContent = "关闭";
        this.#primaryBtn.disabled = false;
        this.#statusBox.removeAttribute("aria-busy");
      }
    }
  }

  #buildDom() {
    const dialog = document.createElement("dialog");
    dialog.className = "dialog dialog--sm";
    dialog.setAttribute("closedby", "closerequest");
    dialog.setAttribute("aria-labelledby", "restore-dialog-title");

    const header = document.createElement("div");
    header.className = "dialog__header";
    const h2 = document.createElement("h2");
    h2.id = "restore-dialog-title";
    h2.className = "dialog__title";
    h2.textContent = "恢复预检";
    header.append(h2);

    const body = document.createElement("div");
    body.className = "dialog__body";
    const desc = document.createElement("p");
    desc.className = "t-meta";
    const statusBox = document.createElement("div");
    statusBox.className = "card-stack";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".json,.zip,application/json,application/zip";
    fileInput.hidden = true;
    desc.className = "dialog-description";
    desc.id = "restore-description";
    dialog.setAttribute("aria-describedby", desc.id);
    header.append(desc);
    body.append(statusBox, fileInput);

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.dataset.action = "close";
    cancelBtn.textContent = "取消";
    const primaryBtn = document.createElement("button");
    primaryBtn.type = "button";
    primaryBtn.className = "btn btn--primary";
    primaryBtn.dataset.action = "choose-backup";
    primaryBtn.textContent = "选择备份文件";
    const maintBtn = document.createElement("button");
    maintBtn.type = "button";
    maintBtn.className = "btn btn--secondary";
    maintBtn.dataset.action = "enter-maintenance";
    maintBtn.textContent = "进入恢复维护";
    footer.append(cancelBtn, primaryBtn, maintBtn);

    dialog.append(header, body, footer);
    this.replaceChildren(dialog);
    this.#dialog = dialog;
    this.#titleEl = h2;
    this.#descEl = desc;
    this.#statusBox = statusBox;
    this.#fileInput = fileInput;
    this.#cancelBtn = cancelBtn;
    this.#primaryBtn = primaryBtn;
    this.#maintBtn = maintBtn;
  }
}

export function registerDialogs() {
  if (!customElements.get("pl-import-dialog")) {
    customElements.define("pl-import-dialog", PlImportDialog);
  }
  if (!customElements.get("pl-note-dialog")) {
    customElements.define("pl-note-dialog", PlNoteDialog);
  }
  if (!customElements.get("pl-confirm-dialog")) {
    customElements.define("pl-confirm-dialog", PlConfirmDialog);
  }
  if (!customElements.get("pl-quiz-preview-dialog")) {
    customElements.define("pl-quiz-preview-dialog", PlQuizPreviewDialog);
  }
  if (!customElements.get("pl-ai-prompt-dialog")) {
    customElements.define("pl-ai-prompt-dialog", PlAiPromptDialog);
  }
  if (!customElements.get("pl-backup-dialog")) {
    customElements.define("pl-backup-dialog", PlBackupDialog);
  }
  if (!customElements.get("pl-restore-dialog")) {
    customElements.define("pl-restore-dialog", PlRestoreDialog);
  }
}
