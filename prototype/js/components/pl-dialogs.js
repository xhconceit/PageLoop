import { setFeedbackRole } from "../ui/feedback.js";
import { removeWithUndo } from "../annotation-actions.js";
import { showClipPreview } from "../illustration.js";
import { attachImeEnterGuard } from "../ime.js";
import {
  AI_ANSWER_BASE_PROMPT,
  AI_QUIZ_PROMPT,
  describeQuiz,
  readBook,
  SAMPLE_QUIZ_TEMPLATE,
} from "../import-files.js";
import { quizLabels } from "../library-data.js";
import { MissingMediaError } from "../media.js";
import { groupQuestions } from "../practice-navigation.js";
import { readQuizText } from "../quiz.js";
import { navigateTo } from "../router.js";
import {
  addAnnotation,
  checkRecoverySpace,
  commitWithMedia,
  getActiveQuiz,
  getMaterialById,
  getMaterialQuizzes,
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
import {
  afterOverlayExit,
  buttonClasses,
  createBanner,
  createButton,
  createDialog,
  createIcon,
  createInput,
  createTextarea,
  openModalDialog,
  requestCloseDialog,
} from "../ui/index.js";
import { createImportLibrary } from "./import-library.js";
import { createBookDropzone, createFileRow, createQuizPicker } from "./import-picker.js";
import { nameParts } from "./library-name.js";
import { chooseQuizAdditions } from "./quiz-duplicates.js";
import { createQuizHelp } from "./quiz-help.js";
import { renderSnapshotDetails } from "./snapshot-details.js";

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
  #replacingQuizId = null;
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

    this.#dialog.addEventListener(
      "close",
      () => {
        if (this.#dialog.open) {
          return;
        }
        this.#library.close();
        delete this.#form.dataset.dragging;
        this.#quizHelp.close();
        this.#pending = null;
        void afterOverlayExit(this.#dialog, () => this.#releaseSelection());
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
        name: quizLabels(getMaterialQuizzes(material)).get(quiz.id),
        reuseKey,
        data: { questions: quiz.questions, quizFileName: quiz.fileName },
      });
    });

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
    const quizListAdd = createButton({ size: "xs" }, createIcon("plus", { size: "xs" }), "继续添加");
    quizListAdd.dataset.action = "pick-quiz";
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
    const { control: titleInput } = createInput({
      id: "import-title-input",
      placeholder: "默认使用教材文件名",
    });
    titleInput.classList.add("import-title-input");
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

    const statusEl = document.createElement("span");
    statusEl.className = "import-footer-status";
    setFeedbackRole(statusEl);

    const cancelBtn = createButton({}, "取消");
    cancelBtn.dataset.action = "close";

    const submitBtn = createButton({ type: "submit", variant: "primary", disabled: true });
    submitBtn.setAttribute("form", form.id);
    const submitSpinner = createIcon("loader", { size: "xs", className: "import-submit__spinner" });
    submitSpinner.hidden = true;
    const submitLabel = document.createElement("span");
    submitLabel.textContent = "开始学习";
    submitBtn.append(submitSpinner, submitLabel);

    const { dialog, header } = createDialog({
      title: "导入学习资料",
      titleId: "import-dialog-title",
      closedBy: "closerequest",
      className: "import-modal",
      content: [form],
      actions: [statusEl, cancelBtn, submitBtn],
    });
    header.append(this.#library.trigger, this.#library.panel);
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
    this.#errors.delete("book");
    this.#selectedBook = selection;
    const material = selection?.material;
    const name = selection?.name.replace(/\.[^.]+$/, "") || "";
    this.#updateTitle(material?.bookTitle || material?.title || name);
    this.#refreshSelection();
  }

  #addQuizSelection(entry, replaceId) {
    if (replaceId) {
      const index = this.#selectedQuizzes.findIndex((item) => item.id === replaceId);
      if (index < 0) {
        return;
      }
      this.#selectedQuizzes[index] = { id: replaceId, error: "", ...entry };
    } else {
      this.#selectedQuizzes.push({ id: String(++this.#quizSeq), error: "", ...entry });
    }
    this.#refreshSelection();
  }

  #removeQuizSelection(id) {
    this.#selectedQuizzes = this.#selectedQuizzes.filter((item) => item.id !== id);
    const row = this.#quizRows.get(id);
    row?.row.remove();
    this.#quizRows.delete(id);
    this.#refreshSelection(true);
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

  // 整批拒收时，保留之前的选择和校验结果。新文件的提示不阻止提交原文件。
  #rejectBatch(reason) {
    const retained = this.#selectedBook || this.#selectedQuizzes.length;
    const notice = retained ? `${reason} 本次文件未添加，已保留原选择。` : reason;
    this.#errors.set("rejected", notice);
    this.#syncStatus();
  }

  #ingestFiles(files, expected, replaceId) {
    if (this.#pending?.committing || !this.#dialog.open) {
      return;
    }
    if (replaceId && files.length !== 1) {
      this.#rejectBatch("每次只能更换一套题库。");
      return;
    }
    let bookFile = null;
    const quizFiles = [];
    for (const file of files) {
      const kind = /\.json$/i.test(file.name) ? "quiz" : "book";
      if ((expected && kind !== expected) || !/\.(pdf|docx|epub|txt|md|json)$/i.test(file.name)) {
        this.#rejectBatch(
          `无法使用「${file.name}」。教材支持 PDF、DOCX、EPUB、TXT，题库支持 JSON。`,
        );
        return;
      }
      if (kind === "book") {
        if (bookFile) {
          this.#rejectBatch("一次只能放入一份教材。");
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
      this.#addQuizSelection({ name: file.name, size: file.size, file }, replaceId);
    }
  }

  #bindEvents(signal) {
    attachImeEnterGuard(this.#titleInput, () => this.#form.requestSubmit(), { signal });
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
            this.#replacingQuizId = target.dataset.quizKey || null;
            this.#quizFileInput.multiple = !this.#replacingQuizId;
            this.#quizFileInput.click();
            break;
          case "clear-book":
            this.#selectBook();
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
            const replaceId = input === this.#quizFileInput && this.#replacingQuizId;
            this.#ingestFiles(files, expected, replaceId);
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
        if (!event.dataTransfer.types.includes("Files")) {
          return;
        }
        event.preventDefault();
        if (!overSurface(event.target)) {
          return;
        }
        const files = [...event.dataTransfer.files];
        if (!files.length) {
          this.#rejectBatch("未收到可读取的文件，请重新选择。");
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

  #finishImport(quizzes) {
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
      quizzes,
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
    const summary = describeQuiz(questions);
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
      return `${summary}，${prefix}${questions.length - linked} 题按题库章节独立练习。`;
    }
    return `${summary}，覆盖 ${matched.length}${book.format === "PDF" ? " 页" : " 个小节"}`;
  }

  async #refreshSelection(focus = false) {
    // 换选时才清除拒收提示，之前文件的进度更新不能覆盖新提示。
    this.#errors.delete("rejected");
    this.#errors.delete("batch");
    // 合并同一批的选择变更。替换、取消或关闭会使旧任务失效。
    const task = { committing: false, bookProgress: null, bookStatus: "" };
    this.#pending = task;
    await Promise.resolve();
    if (this.#pending !== task || !this.#dialog.open) {
      return;
    }
    this.#syncLibrary();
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
    this.#syncStatus(focus);
    await Promise.all([
      this.#readBookFile(this.#selectedBook, isCurrent, updateBookProgress),
      ...this.#selectedQuizzes.map((item) => this.#readQuizSelection(item, isCurrent)),
    ]);
    if (!isCurrent()) {
      return;
    }
    this.#pending = null;
    const hasErrors = this.#errors.has("book") || this.#selectedQuizzes.some((item) => item.error);
    this.#syncStatus(hasErrors && document.activeElement !== this.#titleInput);
  }

  async #startImport() {
    if (this.#pending || !this.#selectedBook?.data || this.#selectedQuizzes.some((item) => !item.data)) {
      return;
    }
    const task = { committing: true, saving: false };
    this.#pending = task;
    const isCurrent = () => this.#pending === task && this.#dialog.open;
    this.#errors.clear();
    this.#syncStatus();
    const choice = await chooseQuizAdditions(this.#selectedQuizzes.map((item) => item.data), {
      trigger: this.#submitBtn,
      signal: this.#abort.signal,
    });
    if (!isCurrent()) {
      return;
    }
    if (!choice) {
      this.#pending = null;
      this.#syncStatus();
      this.#submitBtn.focus({ preventScroll: true });
      return;
    }
    const { sections } = this.#selectedBook.data;
    if (!sections.some((section) => section.image || section.images?.length)) {
      this.#finishImport(choice.items);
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
        commit: () => this.#finishImport(choice.items),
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
    const committing = Boolean(this.#pending?.committing);
    const hasBook = Boolean(this.#selectedBook);
    const hasQuiz = this.#selectedQuizzes.length > 0;
    const book = this.#selectedBook?.data;
    const bookError = this.#errors.get("book");
    const invalidQuiz = this.#selectedQuizzes.find((item) => item.error);
    const batchError = this.#errors.get("batch");
    const rejected = this.#errors.get("rejected");
    this.#form.setAttribute("aria-busy", String(busy));
    this.#submitBtn.disabled =
      busy || !book || Boolean(batchError) || this.#selectedQuizzes.some((item) => !item.data);
    this.#submitBtn.setAttribute("aria-busy", String(busy));
    const retry = bookError && !this.#submitBtn.disabled;
    this.#submitSpinner.hidden = !busy;
    this.#submitLabel.textContent = committing
      ? "导入中…"
      : busy ? "正在核对…" : retry ? "重试导入" : "开始学习";
    this.#titleInput.disabled = committing;
    this.#quizPicker.add.disabled = committing;
    this.#quizListAdd.disabled = committing;
    this.#library.trigger.disabled = committing;
    if (committing) {
      this.#library.close();
      this.#quizHelp.close();
    }
    const active = document.activeElement;
    this.#dropzone.hidden = hasBook;
    const unit = book?.format === "PDF" ? " 页" : " 个小节";
    this.#book.sync(this.#selectedBook, {
      loading:
        busy &&
        ((this.#selectedBook?.file && !book && !bookError) || Boolean(this.#pending?.saving)),
      busy: committing,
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
        rowCtrl.replace.dataset.quizKey = item.id;
        rowCtrl.clear.dataset.action = "remove-quiz";
        rowCtrl.clear.dataset.quizKey = item.id;
        this.#quizRows.set(item.id, rowCtrl);
        this.#quizListEl.append(rowCtrl.row);
      }
      const questions = item.data?.questions;
      rowCtrl.sync(item, {
        loading: busy && item.file && !questions && !item.error,
        busy: committing,
        summary: this.#quizSummary(questions, book),
        error: item.error,
      });
    }

    const invalidRow = invalidQuiz && this.#quizRows.get(invalidQuiz.id);
    const hint = bookError ? this.#book.hint : invalidRow?.hint;
    const errorIds = [hint?.id, (batchError || rejected) && this.#errorEl.id].filter(Boolean);
    if (errorIds.length) {
      this.#submitBtn.setAttribute("aria-describedby", errorIds.join(" "));
    } else {
      this.#submitBtn.removeAttribute("aria-describedby");
    }
    this.#showBatchError([rejected, batchError].filter(Boolean).join(" "));
    this.#statusEl.textContent = this.#footerMessage(hasBook, hasQuiz, invalidQuiz);
    this.#restoreFileFocus(active, focus, invalidRow);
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
      return this.#pending.committing ? "" : "正在读取资料，可随时取消";
    }
    if (quizError) {
      return "请更换或移除异常题库";
    }
    if (hasBook && !hasQuiz) {
      return "可先阅读，稍后添加题库";
    }
    return hasQuiz && !hasBook ? "请补选教材" : "";
  }

  #restoreFileFocus(active, focus, invalidRow) {
    if (focus) {
      if (this.#errors.has("book")) {
        this.#book.replace.focus();
      } else if (invalidRow) {
        // 等整批校验完成再定位首个错误，避免并行读取的各行依次抢占滚动位置。
        invalidRow.row.scrollIntoView({ block: "nearest" });
        invalidRow.replace.focus({ preventScroll: true });
      } else {
        const add = this.#selectedQuizzes.length ? this.#quizListAdd : this.#quizPicker.add;
        add.focus({ preventScroll: true });
      }
    } else if (active === this.#book.clear && this.#dropzone.hidden === false) {
      this.#dropzone.focus({ preventScroll: true });
    } else if (active.closest(".import-file__actions") && active.hidden) {
      active.closest(".import-file__actions").querySelector("button:not([hidden])")?.focus();
    } else if (active === this.#dropzone && this.#dropzone.hidden) {
      this.#book.replace.focus({ preventScroll: true });
    } else if (active === this.#quizPicker.add && this.#quizPicker.empty.hidden) {
      this.#quizListAdd.focus({ preventScroll: true });
    }
  }

  #resetForm() {
    this.#form.reset();
    this.#releaseSelection();
    this.#replacingQuizId = null;
    this.#quizFileInput.multiple = true;
    this.#errors.clear();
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
        removeWithUndo(this.#context.materialId, this.#context.id, "note");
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
        this.#syncSaveState();
      },
      { signal },
    );

    this.#textarea.addEventListener("blur", () => this.#syncSaveState(this.#dirty), { signal });
    this.#form.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        if (!this.#syncSaveState(true)) {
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
          message: temporary ? `${result}，仅本次会话保留，刷新后清空` : result,
          notice: temporary,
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

  #syncSaveState(showError = this.#textarea.ariaInvalid === "true") {
    const isClip = Boolean(this.#context?.area);
    const hasVal = this.#textarea.value.trim().length > 0;
    const valid = this.#textarea.validity.valid && (isClip || hasVal);
    if (showError && !valid) {
      this.#textarea.setAttribute("aria-invalid", "true");
      this.#textarea.setAttribute("aria-describedby", this.#errorEl.id);
      this.#errorEl.textContent = "请输入笔记内容后再保存。";
    } else {
      this.#textarea.removeAttribute("aria-invalid");
      this.#textarea.removeAttribute("aria-describedby");
      this.#errorEl.textContent = "";
    }
    this.#saveBtn.textContent = isClip ? (hasVal ? "保存笔记" : "保存标注") : "保存笔记";
    this.#saveBtn.disabled = !valid;
    setFeedbackRole(this.#draftHint, getState().storageError ? "alert" : "status");
    this.#draftHint.textContent = getState().storageError
      ? "未能写入本机，请重试保存"
      : this.#dirty
        ? "草稿仅本次保留，取消会丢弃"
        : "";
    return valid;
  }

  #buildDom() {
    const toggleQuoteBtn = createButton({ variant: "link", size: "sm" });
    toggleQuoteBtn.setAttribute("aria-controls", "note-dialog-quote");
    toggleQuoteBtn.hidden = true;
    const toggleQuoteLabel = document.createElement("span");
    toggleQuoteLabel.textContent = "收起摘录";
    const toggleQuoteIcon = createIcon("chevron-down", {
      size: "xs",
      className: "note-dialog-chevron",
    });
    toggleQuoteBtn.append(toggleQuoteLabel, toggleQuoteIcon);

    const closeBtn = createButton(
      { variant: "tool", shape: "circle", label: "关闭" },
      createIcon("close", { size: "sm" }),
    );
    closeBtn.dataset.action = "close";

    const form = document.createElement("form");
    form.id = "note-editor-form";
    form.setAttribute("novalidate", "");
    form.className = "dialog__body note-editor-form";

    const quoteBox = document.createElement("blockquote");
    quoteBox.id = "note-dialog-quote";
    quoteBox.className = "study-card__quote note-dialog-quote";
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
    const { control: textarea } = createTextarea({
      id: "note-content-input",
      minRows: 3,
      maxRows: 6,
      required: true,
      placeholder: "写下你的理解、易错点或补充推导…",
    });

    const errorEl = document.createElement("p");
    errorEl.id = "note-content-error";
    errorEl.className = "field__error";
    errorEl.setAttribute("role", "alert");
    textarea.classList.add("note-content-input");
    field.append(label, textarea, errorEl);

    quoteBox.setAttribute("aria-label", "原文摘录");
    label.className = "sr-only";
    form.append(field);

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const draftHint = document.createElement("span");
    draftHint.className = "import-footer-status";
    const deleteBtn = createButton({ variant: "danger", size: "sm" }, "删除笔记");
    deleteBtn.hidden = true;
    const cancelBtn = createButton({}, "取消");
    cancelBtn.dataset.action = "close";
    cancelBtn.dataset.discard = "true";
    const saveBtn = createButton({ type: "submit", variant: "primary" }, "保存笔记");
    saveBtn.setAttribute("form", form.id);
    const actions = document.createElement("div");
    actions.className = "note-actions";
    actions.append(cancelBtn, saveBtn);
    footer.append(deleteBtn, draftHint, actions);
    form.append(footer);
    const { dialog, header, heading, detail } = createDialog({
      title: "添加笔记",
      titleId: "note-dialog-title",
      description: "",
      descriptionId: "note-section-title",
      size: "sm",
      closedBy: "closerequest",
      content: [quoteBox, clipSummary, form],
    });
    const row = document.createElement("div");
    row.className = "note-header";
    row.append(heading, toggleQuoteBtn, closeBtn);
    header.prepend(row);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#form = form;
    this.#heading = heading;
    detail.classList.add("note-section-title");
    this.#section = detail;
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
  #danger = false;
  #onConfirm = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }

    window.addEventListener(
      "pl:open-confirm",
      (event) => {
        const detail = event.detail || {};
        this.#titleEl.textContent = detail.title || "确认操作";
        this.#bodyEl.tabIndex = detail.focusableBody ? 0 : -1;
        this.#bodyEl.classList.toggle("maintenance-message", Boolean(detail.maintenance));
        if (detail.contentNode instanceof Node) {
          this.#bodyEl.replaceChildren(detail.contentNode);
        } else {
          this.#bodyEl.textContent = detail.message || "";
        }
        this.#confirmBtn.textContent = detail.confirmLabel || "确认";
        this.#danger = Boolean(detail.danger);
        this.#confirmBtn.className = buttonClasses({
          variant: this.#danger ? "danger" : "primary",
        });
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
      (event) => {
        // 窄窗口中确认键可能恰好出现在原操作下方，连击的第二下不算确认。
        if (event.detail > 1 && this.#danger) {
          this.#cancelBtn.focus({ preventScroll: true });
          return;
        }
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
    const body = document.createElement("div");
    body.className = "dialog__body";
    const p = document.createElement("div");
    p.id = "confirm-dialog-desc";
    p.className = "t-body confirm-dialog-desc";
    body.append(p);

    const cancelBtn = createButton({}, "取消");
    const confirmBtn = createButton({ variant: "danger" }, "确认移除");
    const { dialog, heading } = createDialog({
      title: "确认操作",
      titleId: "confirm-dialog-title",
      size: "sm",
      closedBy: "closerequest",
      content: [body],
      actions: [cancelBtn, confirmBtn],
    });
    dialog.setAttribute("aria-describedby", p.id);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#titleEl = heading;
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
  #body = null;
  #locationHeader = null;
  #tbody = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }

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
        const labels = quizLabels(getMaterialQuizzes(material));
        const name = document.createElement("span");
        name.className = "library-name";
        name.title = labels.get(quiz.id) ?? quiz.fileName ?? "配套题库.json";
        name.append(...nameParts(name.title, labels.values()));
        const summary = document.createElement("span");
        summary.className = "quiz-preview__summary";
        summary.append(name, `· 共 ${questions.length} 题`);
        this.#descEl.replaceChildren(summary);
        if (independentCount) {
          const subtitle = document.createElement("span");
          subtitle.className = "quiz-preview__note";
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
        // 弹窗在不同题库间复用，仅重置当前预览，保留外层题库列表的位置。
        this.#body.scrollTop = 0;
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
    body.append(table);

    const { dialog, heading, detail } = createDialog({
      title: "题目与教材小节",
      titleId: "quiz-preview-title",
      description: "",
      descriptionId: "quiz-preview-desc",
      showClose: true,
      content: [body],
    });
    detail.className = "t-caption";
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#titleEl = heading;
    this.#descEl = detail;
    this.#body = body;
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
        setFeedbackRole(this.#feedback);
        this.#feedback.textContent = "";
        const copy = this.#dialog.querySelector('[data-action="copy"]');
        copy.removeAttribute("aria-disabled");
        copy.removeAttribute("aria-busy");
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
    target.setAttribute("aria-busy", "true");
    setFeedbackRole(this.#feedback);
    this.#feedback.textContent = "";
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
        setFeedbackRole(this.#feedback, "alert");
        this.#feedback.textContent = "无法自动复制，请手动复制上方文字。";
      }
    } finally {
      if (request === this.#copyRequest) {
        target.removeAttribute("aria-disabled");
        target.removeAttribute("aria-busy");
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
    const { control: textarea } = createTextarea({
      label: "提示词内容",
      readOnly: true,
      rows: 10,
    });
    textarea.autofocus = true;

    const cancelBtn = createButton({}, "关闭");
    cancelBtn.dataset.action = "close";
    const copyBtn = createButton({ variant: "primary" }, "复制提示词");
    copyBtn.dataset.action = "copy";
    this.#feedback = document.createElement("span");
    setFeedbackRole(this.#feedback);
    const { dialog, heading, detail } = createDialog({
      title: "AI 提示词",
      titleId: "ai-prompt-title",
      description: "",
      descriptionId: "ai-prompt-desc",
      content: [textarea],
      actions: [this.#feedback, cancelBtn, copyBtn],
    });
    detail.className = "t-caption";
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#titleEl = heading;
    this.#descEl = detail;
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

    window.addEventListener(
      "pl:open-backup",
      (event) => {
        const picker = typeof window.showDirectoryPicker === "function";
        this.#summaryEl.removeAttribute("role");
        this.#dialog.querySelector('[data-action="download-backup"]').hidden = true;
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
        } else if (action === "download-backup") {
          this.#dialog.close();
          void startBackupPrepare();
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
    choose.setAttribute("aria-busy", "true");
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
      if (error.name !== "AbortError" && dialog.open && !controller.signal.aborted) {
        this.#summaryEl.setAttribute("role", "alert");
        this.#summaryEl.textContent = "无法访问文件夹。请重新选择，或生成快照后用浏览器下载。";
        dialog.querySelector('[data-action="download-backup"]').hidden = false;
      }
    } finally {
      controller.abort();
      choose.disabled = false;
      choose.removeAttribute("aria-busy");
      if (dialog.open && document.activeElement === document.body) {
        choose.focus();
      }
    }
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
  }

  #buildDom() {
    const body = document.createElement("div");
    body.className = "dialog__body";
    const summary = document.createElement("p");
    body.append(summary);
    const cancelBtn = createButton({}, "取消");
    cancelBtn.dataset.action = "close";
    const downloadBtn = createButton({}, "改用浏览器下载");
    downloadBtn.dataset.action = "download-backup";
    downloadBtn.hidden = true;
    const exportBtn = createButton({ variant: "primary" }, "生成备份快照");
    exportBtn.dataset.action = "start-backup";
    exportBtn.title = "备份仅可在当前版本恢复";
    const { dialog } = createDialog({
      title: "备份资料库",
      titleId: "backup-dialog-title",
      description:
        "备份包含当前资料库的教材内容、题库、答案、草稿、笔记和标注，不含导入的原始文件。ZIP 仅可在当前版本恢复，文件未加密，请妥善保管，并在其他存储设备上另存一份。校验时会在本机暂存明文副本，异常中断后可能保留。",
      descriptionId: "backup-description",
      size: "sm",
      closedBy: "closerequest",
      content: [body],
      actions: [cancelBtn, downloadBtn, exportBtn],
    });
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
    setFeedbackRole(progress);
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
      const banner = createBanner({ variant: "success" }, "恢复预检通过。当前资料库未更改。");
      this.#preview = [banner, renderSnapshotDetails({ ...summary, fileName: null })];
      this.#statusBox.replaceChildren(...this.#preview);
      this.#primaryBtn.hidden = true;
      this.#maintBtn.hidden = false;
    } catch (err) {
      if (id !== this.#preflightId || !this.#dialog.open || !this.isConnected) {
        return;
      }
      const banner = createBanner(
        { variant: "error" },
        `预检未通过。${err.message}当前资料库未更改。`,
      );
      this.#statusBox.replaceChildren(banner);
      this.#primaryBtn.textContent = "重新选择备份文件";
      this.#primaryBtn.hidden = false;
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
    const body = document.createElement("div");
    body.className = "dialog__body";
    const statusBox = document.createElement("div");
    statusBox.className = "card-stack";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".json,.zip,application/json,application/zip";
    fileInput.setAttribute("aria-label", "选择预检备份文件");
    fileInput.hidden = true;
    body.append(statusBox, fileInput);

    const cancelBtn = createButton({}, "取消");
    cancelBtn.dataset.action = "close";
    const primaryBtn = createButton({ variant: "primary" }, "选择备份文件");
    primaryBtn.dataset.action = "choose-backup";
    const maintBtn = createButton({}, "进入恢复维护");
    maintBtn.dataset.action = "enter-maintenance";
    const { dialog, heading, detail } = createDialog({
      title: "恢复预检",
      titleId: "restore-dialog-title",
      description: "",
      descriptionId: "restore-description",
      size: "sm",
      closedBy: "closerequest",
      content: [body],
      actions: [cancelBtn, primaryBtn, maintBtn],
    });
    this.replaceChildren(dialog);
    this.#dialog = dialog;
    this.#titleEl = heading;
    this.#descEl = detail;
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
