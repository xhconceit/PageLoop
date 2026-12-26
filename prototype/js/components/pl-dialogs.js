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
import { materialLabels } from "../library-data.js";
import { groupQuestions } from "../practice-navigation.js";
import { readQuizText } from "../quiz.js";
import { navigateTo } from "../router.js";
import { enhanceSelect } from "../selection.js";
import {
  deleteNote,
  getState,
  importMaterial,
  makeNoteDraftKey,
  parseQuizJson,
  readBackupFile,
  restoreNote,
  retryPersist,
  saveNote,
  setNoteDraft,
  startBackupPrepare,
} from "../store.js";

export { AI_QUIZ_PROMPT };

/**
 * 导入学习资料弹窗（1:1 还原 import-form.tsx + file-picker.tsx，含已有文件复用）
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
  #bookBox = null;
  #bookSelect = null;
  #bookMenu;
  #quizMenu;
  #bookNameEl = null;
  #bookPickBtn = null;
  #quizBox = null;
  #quizSelect = null;
  #quizNameEl = null;
  #quizPickBtn = null;
  #bookHintEl = null;
  #quizRemoveBtn = null;
  #titleInput = null;
  #errorEl = null;
  #statusEl = null;
  #submitBtn = null;
  #sections = [];
  #quizQuestions = [];
  #quizHintEl = null;
  #pending = new Map();
  #errors = new Map();
  #autoTitle = "";
  #rawQuizJson = "";
  #selectedBookName = "";
  #selectedQuizName = "";
  #selectedFormat = "TXT";
  #reuseBook = null;
  #reuseQuiz = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildDom();
      this.#initialized = true;
    }

    this.#bookMenu = enhanceSelect(this.#bookSelect, { signal });
    this.#quizMenu = enhanceSelect(this.#quizSelect, { signal });
    this.#bookMenu.wrapper.hidden = true;
    this.#quizMenu.wrapper.hidden = true;
    bindDialogFocusRestore(this.#dialog, signal);

    this.#dialog.addEventListener(
      "close",
      () => {
        this.#pending.clear();
        window.dispatchEvent(
          new CustomEvent("pl:import-dialog-toggle", { detail: { open: false } }),
        );
      },
      { signal },
    );

    window.addEventListener(
      "pl:open-import",
      (event) => {
        if (this.#dialog.open || getState().simulatedError) {
          return;
        }
        this.#resetForm();
        this.#syncSavedPickers();
        window.dispatchEvent(
          new CustomEvent("pl:import-dialog-toggle", { detail: { open: true } }),
        );
        openModalDialog(this.#dialog, {
          trigger: event.detail?.trigger || document.activeElement,
          initialFocus: this.#dropzone,
        });
      },
      { signal },
    );

    this.#bindEvents(signal);
  }

  disconnectedCallback() {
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
    header.append(h2);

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

    const dropzone = document.createElement("button");
    dropzone.type = "button";
    dropzone.className = "import-dropzone";
    const formats = document.createElement("span");
    formats.className = "import-dropzone__formats";
    formats.textContent = "（PDF/DOCX/EPUB/TXT）";
    const prompt = document.createElement("span");
    prompt.append("点击选择或拖放教材", formats, "和 JSON 题库");
    dropzone.append(prompt);
    const batchPicker = document.createElement("div");
    batchPicker.className = "import-batch";
    batchPicker.append(batchInput, dropzone);

    // 第 1 行：教材文件
    const bookRow = document.createElement("div");
    bookRow.className = "import-row";
    const bookLabel = document.createElement("span");
    bookLabel.className = "import-row__label";
    bookLabel.textContent = "教材文件";

    const bookBody = document.createElement("div");
    bookBody.className = "import-row__body";
    const bookControls = document.createElement("div");
    bookControls.className = "import-row__controls";

    const bookBox = document.createElement("div");
    bookBox.className = "import-file-box";
    const bookNameEl = document.createElement("span");
    bookNameEl.className = "import-file-box__name import-file-box__placeholder";
    bookNameEl.textContent = "未选择文件";
    bookBox.append(bookNameEl);

    const bookSelect = document.createElement("select");
    bookSelect.className = "select";
    bookSelect.setAttribute("aria-label", "选择已有教材");
    bookSelect.hidden = true;

    const bookFile = document.createElement("input");
    bookFile.type = "file";
    bookFile.setAttribute("aria-label", "教材文件");
    bookFile.accept = ".pdf,.docx,.epub,.txt,.md,text/plain";
    bookFile.hidden = true;
    const bookPickBtn = document.createElement("button");
    bookPickBtn.type = "button";
    bookPickBtn.className = "btn btn--secondary";
    bookPickBtn.textContent = "选择文件";
    bookPickBtn.dataset.action = "pick-book";

    bookControls.append(bookBox, bookSelect, bookPickBtn, bookFile);

    const bookMeta = document.createElement("div");
    bookMeta.className = "import-row__meta";
    const bookHint = document.createElement("span");
    bookHint.id = "import-book-hint";
    bookHint.setAttribute("aria-live", "polite");
    bookHint.textContent = "PDF（含扫描版）、DOCX、EPUB 或 TXT";
    bookMeta.append(bookHint);

    bookBody.append(bookControls, bookMeta);
    bookRow.append(bookLabel, bookBody);

    // 第 2 行：配套题库
    const quizRow = document.createElement("div");
    quizRow.className = "import-row";
    const quizLabel = document.createElement("span");
    quizLabel.className = "import-row__label";
    quizLabel.textContent = "配套题库";

    const quizBody = document.createElement("div");
    quizBody.className = "import-row__body";
    const quizControls = document.createElement("div");
    quizControls.className = "import-row__controls";

    const quizBox = document.createElement("div");
    quizBox.className = "import-file-box";
    const quizNameEl = document.createElement("span");
    quizNameEl.className = "import-file-box__name import-file-box__placeholder";
    quizNameEl.textContent = "未选择文件";
    quizBox.append(quizNameEl);

    const quizSelect = document.createElement("select");
    quizSelect.className = "select";
    quizSelect.setAttribute("aria-label", "选择已有题库");
    quizSelect.hidden = true;

    const quizRemoveBtn = document.createElement("button");
    quizRemoveBtn.type = "button";
    quizRemoveBtn.className = "btn btn--tool btn--xs";
    quizRemoveBtn.setAttribute("aria-label", "移除配套题库");
    quizRemoveBtn.dataset.action = "clear-quiz";
    quizRemoveBtn.hidden = true;
    const removeLabel = document.createElement("span");
    removeLabel.className = "import-remove-label";
    removeLabel.textContent = "移除";
    quizRemoveBtn.append(createIcon("close", { size: "xs" }), removeLabel);

    const quizFile = document.createElement("input");
    quizFile.type = "file";
    quizFile.setAttribute("aria-label", "配套题库");
    quizFile.accept = ".json,application/json";
    quizFile.hidden = true;
    const quizPickBtn = document.createElement("button");
    quizPickBtn.type = "button";
    quizPickBtn.className = "btn btn--secondary";
    quizPickBtn.textContent = "选择文件";
    quizPickBtn.dataset.action = "pick-quiz";

    quizControls.append(quizBox, quizSelect, quizRemoveBtn, quizPickBtn, quizFile);

    const quizMeta = document.createElement("div");
    quizMeta.className = "import-row__meta";
    const quizHint = document.createElement("span");
    quizHint.id = "import-quiz-hint";
    quizHint.setAttribute("aria-live", "polite");
    quizHint.textContent = "选填，支持 JSON 文件";
    const aiQuizBtn = document.createElement("button");
    aiQuizBtn.type = "button";
    aiQuizBtn.className = "import-meta-link--accent";
    aiQuizBtn.dataset.action = "open-ai-quiz-prompt";
    aiQuizBtn.textContent = "AI 出题提示词";
    const tplBtn = document.createElement("button");
    tplBtn.type = "button";
    tplBtn.className = "import-meta-link";
    tplBtn.dataset.action = "download-tpl";
    tplBtn.textContent = "下载题库模板";

    const exampleDetails = document.createElement("details");
    exampleDetails.className = "import-example-details";
    const exampleSummary = document.createElement("summary");
    exampleSummary.className = "import-meta-link";
    exampleSummary.textContent = "查看题库格式示例";

    const exampleDesc = document.createElement("p");
    exampleDesc.className = "import-example-body";
    exampleDesc.textContent =
      "section 可填教材的完整小节标题或 PDF 页码（如「第 1 页」）。 也可以自定义章节名，无法唯一匹配教材的题目会按章节名分组，供你独立练习。";
    const examplePre = document.createElement("pre");
    examplePre.className = "import-example-pre";
    examplePre.textContent = `{
  "questions": [
    {
      "section": "1.1 默认路由",
      "prompt": "什么时候会用到默认路由？",
      "referenceAnswer": "目的地址没有匹配到更具体的路由时。"
    },
    {
      "section": "1.2 最长前缀匹配",
      "prompt": "一个目的地址同时匹配 /16 和 /24 两条路由，应优先选择哪条？为什么？",
      "referenceAnswer": "选择 /24，因为它的匹配前缀更长。"
    }
  ]
}`;
    exampleDetails.append(exampleSummary, exampleDesc, examplePre);

    const links = document.createElement("div");
    links.className = "import-row__links";
    links.append(aiQuizBtn, tplBtn, exampleDetails);
    quizMeta.append(quizHint, links);
    quizBody.append(quizControls, quizMeta);
    quizRow.append(quizLabel, quizBody);

    // 第 3 行：资料名称
    const titleRow = document.createElement("div");
    titleRow.className = "import-row import-row--title";
    const titleLabel = document.createElement("label");
    titleLabel.className = "import-row__label";
    titleLabel.htmlFor = "import-title-input";
    titleLabel.textContent = "资料名称";
    const titleInput = document.createElement("input");
    titleInput.id = "import-title-input";
    titleInput.type = "text";
    titleInput.className = "input";
    titleInput.placeholder = "选填，默认使用教材标题";
    titleRow.append(titleLabel, titleInput);

    const errorEl = document.createElement("div");
    errorEl.id = "import-form-error";
    errorEl.className = "field__error import-error";
    errorEl.setAttribute("role", "alert");

    form.append(batchPicker, bookRow, quizRow, titleRow, errorEl);

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const statusEl = document.createElement("span");
    statusEl.className = "import-footer-status";
    statusEl.setAttribute("role", "status");
    statusEl.textContent = "等待选择教材";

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
    submitBtn.textContent = "开始学习";
    footer.append(statusEl, cancelBtn, submitBtn);

    surface.append(header, form, footer);
    dialog.append(surface);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#form = form;
    this.#dropzone = dropzone;
    this.#batchInput = batchInput;
    this.#bookFileInput = bookFile;
    this.#quizFileInput = quizFile;
    this.#bookBox = bookBox;
    this.#bookSelect = bookSelect;
    this.#bookNameEl = bookNameEl;
    this.#bookPickBtn = bookPickBtn;
    this.#quizBox = quizBox;
    this.#quizSelect = quizSelect;
    this.#quizNameEl = quizNameEl;
    this.#quizPickBtn = quizPickBtn;
    this.#bookHintEl = bookHint;
    this.#quizRemoveBtn = quizRemoveBtn;
    this.#quizHintEl = quizHint;
    this.#titleInput = titleInput;
    this.#errorEl = errorEl;
    this.#statusEl = statusEl;
    this.#submitBtn = submitBtn;
  }

  #syncSavedPickers() {
    const { materials } = getState();
    const labels = materialLabels(materials);
    const quizzes = materials.filter((m) => m.questions.length > 0);
    this.#bookBox.hidden = materials.length > 0;
    this.#quizBox.hidden = quizzes.length > 0;
    this.#quizRemoveBtn.className = quizzes.length
      ? "btn btn--link btn--sm"
      : "btn btn--tool btn--xs";
    this.#savedMenu("book", materials, labels);
    this.#savedMenu("quiz", quizzes, labels);
  }

  #savedMenu(kind, materials, labels) {
    const isBook = kind === "book";
    const menu = isBook ? this.#bookMenu : this.#quizMenu;
    const field = isBook ? this.#bookSelect : this.#quizSelect;
    const selected = isBook ? this.#reuseBook : this.#reuseQuiz;
    const name = isBook ? this.#selectedBookName : this.#selectedQuizName;
    menu.wrapper.hidden = !materials.length;
    menu.wrapper.toggleAttribute("data-filled", Boolean(name));
    field.title = name;
    const removeLabel = isBook ? "移除教材文件" : "移除配套题库";
    const placeholder = selected ? removeLabel : name || field.getAttribute("aria-label");
    const options = materials.map((material) => {
      const file = isBook ? material.fileName : material.quizFileName;
      return new Option(`${labels.get(material.id)} · ${file}`, material.id);
    });
    field.replaceChildren(new Option(placeholder, ""), ...options);
    field.value = selected?.id ?? "";
    menu.sync();
  }

  #updateTitle(name) {
    if (!this.#titleInput.value.trim() || this.#titleInput.value === this.#autoTitle) {
      this.#titleInput.value = name;
    }
    this.#autoTitle = name;
  }

  #select(kind, bookOrQuiz = null) {
    this.#pending.delete(kind);
    this.#errors.delete("batch");
    this.#errors.delete(kind);
    if (kind === "book") {
      this.#reuseBook = bookOrQuiz;
      this.#sections = bookOrQuiz?.sections || [];
      this.#selectedFormat = bookOrQuiz?.format || "TXT";
      this.#selectedBookName = bookOrQuiz?.fileName || "";
      this.#updateTitle(bookOrQuiz?.bookTitle || bookOrQuiz?.title || "");
    } else {
      this.#reuseQuiz = bookOrQuiz;
      this.#rawQuizJson = "";
      this.#quizQuestions = bookOrQuiz?.questions || [];
      this.#selectedQuizName = bookOrQuiz ? bookOrQuiz.quizFileName || "配套题库.json" : "";
    }
    this.#syncSavedPickers();
    this.#syncStatus();
  }

  #prepareFile(kind, file) {
    if (kind === "book") {
      this.#reuseBook = null;
      this.#selectedBookName = file.name;
      this.#sections = [];
    } else {
      this.#reuseQuiz = null;
      this.#selectedQuizName = file.name;
      this.#rawQuizJson = "";
      this.#quizQuestions = [];
    }
    this.#syncSavedPickers();
    this.#syncStatus();
  }

  async #readFile(kind, file) {
    const ticket = Symbol();
    this.#pending.set(kind, ticket);
    this.#errors.delete(kind);
    this.#prepareFile(kind, file);
    try {
      if (kind === "book") {
        const { format, title, sections } = await readBook(file);
        if (this.#pending.get(kind) !== ticket) {
          return;
        }
        this.#selectedFormat = format;
        this.#sections = sections;
        this.#updateTitle(title);
      } else {
        const text = await readQuizText(file);
        if (this.#pending.get(kind) !== ticket) {
          return;
        }
        const { questions, error } = parseQuizJson(text, file.name);
        if (error) {
          throw new Error(error);
        }
        this.#rawQuizJson = text;
        this.#quizQuestions = questions;
      }
    } catch (error) {
      if (this.#pending.get(kind) !== ticket) {
        return;
      }
      this.#errors.set(kind, error.message || "文件读取失败，请重新选择。");
    } finally {
      if (this.#pending.get(kind) === ticket) {
        this.#pending.delete(kind);
        this.#syncStatus();
      }
    }
  }

  #ingestFiles(files, expected) {
    const choices = new Map();
    for (const file of files) {
      const kind = /\.json$/i.test(file.name) ? "quiz" : "book";
      if (
        (expected && kind !== expected) ||
        !/\.(pdf|docx|epub|txt|md|json)$/i.test(file.name) ||
        choices.has(kind)
      ) {
        this.#errors.set(
          "batch",
          choices.has(kind)
            ? `一次只能放入一份${kind === "book" ? "教材" : "题库"}，请重新选择。`
            : `无法使用「${file.name}」。教材支持 PDF、DOCX、EPUB、TXT，题库支持 JSON。`,
        );
        this.#syncStatus();
        return;
      }
      choices.set(kind, file);
    }
    this.#errors.delete("batch");
    for (const [kind, file] of choices) {
      void this.#readFile(kind, file);
    }
  }

  #bindEvents(signal) {
    attachImeEnterGuard(this.#titleInput, () => this.#form.requestSubmit(), { signal });
    for (const [kind, select] of [
      ["book", this.#bookSelect],
      ["quiz", this.#quizSelect],
    ]) {
      select.addEventListener(
        "change",
        () => {
          this.#select(
            kind,
            getState().materials.find((m) => m.id === select.value),
          );
        },
        { signal },
      );
    }
    this.#dropzone.addEventListener("click", () => this.#batchInput.click(), { signal });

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
          case "pick-book":
            this.#bookFileInput.click();
            break;
          case "pick-quiz":
            this.#quizFileInput.click();
            break;
          case "clear-quiz":
            this.#select("quiz");
            this.#quizPickBtn.focus({ preventScroll: true });
            break;
          case "download-tpl":
            downloadQuizTemplate();
            break;
          case "open-ai-quiz-prompt":
            window.dispatchEvent(
              new CustomEvent("pl:open-ai-prompt", {
                detail: {
                  title: "AI 出题提示词",
                  description:
                    "把提示词和教材一起发给 AI，将返回的 JSON 保存为 .json 文件，再作为配套题库导入。提示词不含你的教材。",
                  content: AI_QUIZ_PROMPT,
                  trigger: target,
                },
              }),
            );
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
    const prompt = this.#dropzone.firstChild;
    const resetDrag = () => {
      delete this.#dropzone.dataset.dragging;
      this.#dropzone.replaceChildren(prompt);
    };
    this.#dropzone.addEventListener(
      "dragover",
      (event) => {
        event.preventDefault();
        this.#dropzone.dataset.dragging = "true";
        this.#dropzone.textContent = "松开以选用文件";
      },
      { signal },
    );
    this.#dropzone.addEventListener("dragleave", resetDrag, { signal });
    this.#dropzone.addEventListener(
      "drop",
      (event) => {
        event.preventDefault();
        resetDrag();
        const files = [...event.dataTransfer.files];
        if (!files.length) {
          this.#errors.set("batch", "未收到可读取的文件，请用「选择文件」重新选择。");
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
        if (this.#pending.size) {
          return;
        }
        if (!this.#sections.length && !this.#errors.has("book")) {
          this.#errors.set("book", "请先选择教材文件。");
        }
        if (this.#errors.size) {
          this.#syncStatus(true);
          return;
        }
        const result = importMaterial({
          title: this.#titleInput.value,
          bookTitle: this.#reuseBook?.bookTitle || this.#autoTitle,
          fileName: this.#selectedBookName,
          format: this.#selectedFormat,
          sections: this.#sections,
          quizFileName: this.#selectedQuizName,
          rawQuizJson: this.#rawQuizJson,
          reuseBook: this.#reuseBook,
          reuseQuiz: this.#reuseQuiz,
        });
        if (result.error) {
          this.#errors.set(this.#selectedQuizName ? "quiz" : "book", result.error);
          this.#syncStatus(true);
          return;
        }
        this.#dialog.close();
        window.dispatchEvent(
          new CustomEvent("pl:material-imported", { detail: { material: result.material } }),
        );
      },
      { signal },
    );
  }

  #syncStatus(focus = false) {
    const busy = this.#pending.size > 0;
    const ready = this.#sections.length > 0;
    const firstError = ["batch", "book", "quiz"].find((kind) => this.#errors.has(kind));
    this.#form.setAttribute("aria-busy", String(busy));
    this.#submitBtn.disabled = busy || !this.#selectedBookName;
    if (firstError) {
      this.#statusEl.textContent = "请检查文件";
    } else if (busy) {
      this.#statusEl.textContent = this.#pending.has("book") ? "正在读取教材…" : "正在核对题库…";
    } else {
      this.#statusEl.textContent = ready ? "准备就绪" : "等待选择教材";
    }
    this.#submitBtn.toggleAttribute("data-validation-error", Boolean(firstError));
    this.#syncFileLabels();
    this.#syncFileHints(ready);
    this.#syncErrors(firstError, focus);
  }

  #showError(firstError) {
    const message = this.#errors.get(firstError);
    if (message) {
      const anchor =
        firstError === "batch"
          ? this.#dropzone
          : (firstError === "book" ? this.#bookPickBtn : this.#quizPickBtn).parentElement;
      if (
        this.#errorEl.previousElementSibling !== anchor ||
        this.#errorEl.textContent !== message
      ) {
        const text = document.createElement("span");
        text.textContent = message;
        this.#errorEl.replaceChildren(createIcon("close"), text);
        anchor.after(this.#errorEl);
        this.#errorEl.scrollIntoView({ block: "nearest" });
      }
      // 以同一条错误为描述入口，同时读出该字段的格式提示。
      const hint = { book: this.#bookHintEl, quiz: this.#quizHintEl }[firstError];
      this.#errorEl.setAttribute("aria-label", hint ? `${message} ${hint.textContent}` : message);
    } else {
      this.#errorEl.removeAttribute("aria-label");
      this.#errorEl.replaceChildren();
    }
  }

  #syncErrors(firstError, focus) {
    this.#showError(firstError);
    for (const [kind, control, hint] of [
      ["batch", this.#dropzone, null],
      ["book", this.#bookPickBtn, this.#bookHintEl],
      ["book", this.#bookSelect, this.#bookHintEl],
      ["quiz", this.#quizPickBtn, this.#quizHintEl],
      ["quiz", this.#quizSelect, this.#quizHintEl],
    ]) {
      const invalid = firstError === kind;
      const description = invalid ? this.#errorEl.id : hint?.id;
      if (description) {
        control.setAttribute("aria-describedby", description);
      } else {
        control.removeAttribute("aria-describedby");
      }
      if (invalid && (focus || control.tagName === "SELECT")) {
        control.setAttribute("aria-invalid", "true");
        if (focus && control.tagName !== "SELECT") {
          control.focus();
        }
      } else {
        control.removeAttribute("aria-invalid");
      }
    }
  }

  #syncFileLabels() {
    this.#quizRemoveBtn.hidden = !this.#selectedQuizName;
    for (const [name, label, text, pick] of [
      [this.#selectedBookName, "教材文件", this.#bookNameEl, this.#bookPickBtn],
      [this.#selectedQuizName, "配套题库", this.#quizNameEl, this.#quizPickBtn],
    ]) {
      text.textContent = name || "未选择文件";
      text.parentElement.toggleAttribute("data-filled", Boolean(name));
      text.title = name;
      text.classList.toggle("import-file-box__placeholder", !name);
      pick.textContent = name ? "重新选择" : "选择文件";
      pick.setAttribute("aria-label", (name ? "重新选择" : "选择") + label);
    }
  }

  #syncFileHints(ready) {
    const pdf = this.#selectedFormat === "PDF";
    this.#bookHintEl.textContent = ready
      ? `已识别 ${this.#sections.length} ${pdf ? "页" : "个小节"} · 已生成${pdf ? "页码" : "小节"}目录`
      : "PDF（含扫描版）、DOCX、EPUB 或 TXT";
    const questions = this.#quizQuestions;
    const description = describeQuiz(questions);
    const split = description.indexOf("（");
    if (split > 0) {
      const types = document.createElement("span");
      types.className = "import-quiz-types";
      types.append("（", description.slice(split + 1, -1), "）");
      this.#quizHintEl.replaceChildren("已校验 ", String(questions.length), " 道题目", types);
    } else {
      this.#quizHintEl.textContent = description;
    }
    if (ready && questions.length) {
      const { byNumber } = groupQuestions({
        format: this.#selectedFormat,
        sections: this.#sections,
        questions,
      });
      const count = questions.filter((q) => byNumber.get(q.number).index === null).length;
      if (count) {
        const linked = questions.length - count;
        const prefix = linked ? `${linked} 题已关联教材，` : "";
        this.#quizHintEl.append(
          document.createElement("br"),
          `${prefix}${count} 题按题库章节独立练习。`,
        );
      }
    }
  }

  #resetForm() {
    this.#form.reset();
    this.#form.querySelector("details").open = false;
    this.#errors.clear();
    this.#pending.clear();
    this.#select("book");
    this.#select("quiz");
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
  #removeBtn = null;
  #clipSummary = null;
  #clipAbort = null;
  #textarea = null;
  #errorEl = null;
  #draftHint = null;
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
        const key = makeNoteDraftKey(
          detail.materialId,
          detail.sectionIndex ?? 0,
          detail.quote || "",
          detail.area,
        );
        const draft = getState().noteDrafts[key];
        this.#context = { ...detail, id: detail.id || draft?.noteId };
        this.#dirty = Boolean(draft);
        this.#quoteExpanded = true;
        const isClip = Boolean(detail.area);
        this.#heading.textContent = isClip ? "图片摘录" : detail.id ? "编辑笔记" : "添加笔记";

        this.#showExcerpt(detail, isClip);
        this.#textarea.required = !isClip;
        this.#textarea.value = draft?.content ?? detail.content ?? "";
        this.#textarea.setSelectionRange(0, 0);
        this.#textarea.removeAttribute("aria-describedby");
        this.#textarea.placeholder = isClip
          ? "可直接保存图片，也可以补充笔记…"
          : "写下你的理解、易错点或补充推导…";
        this.#textarea.removeAttribute("aria-invalid");
        this.#errorEl.textContent = "";
        this.#saveBtn.textContent = isClip ? "保存摘录" : "保存笔记";
        this.#syncSaveState();

        openModalDialog(this.#dialog, {
          trigger: detail.trigger || document.activeElement,
          initialFocus: this.#textarea,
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
            setNoteDraft({
              materialId: this.#context.materialId,
              sectionIndex: this.#context.sectionIndex ?? 0,
              quote: this.#context.quote || "",
              area: this.#context.area || null,
              content: null,
            });
          }
          requestCloseDialog(this.#dialog);
        }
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
          setNoteDraft({
            materialId: this.#context.materialId,
            sectionIndex: this.#context.sectionIndex ?? 0,
            quote: this.#context.quote || "",
            area: this.#context.area || null,
            noteId: this.#context.id || null,
            content: this.#textarea.value,
          });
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
          this.#saveNote(isClip);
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

  #showExcerpt(detail, isClip) {
    const hasQuote = Boolean(detail.quote);
    const book = getState().materials.find((m) => m.id === detail.materialId);
    const section = book?.sections[detail.sectionIndex ?? 0];
    this.#section.textContent = section?.title || "";
    this.#section.title = this.#section.textContent;
    this.#section.classList.toggle("sr-only", hasQuote);
    this.#removeBtn.hidden = !detail.id || !getState().demoPreview;
    this.#quoteBox.textContent = detail.quote || "";
    this.#quoteBox.hidden = !hasQuote;
    this.#toggleQuoteBtn.hidden = !hasQuote;
    this.#syncQuoteToggle();

    this.#clipSummary.hidden = !isClip;
    this.#clipAbort?.abort();
    if (isClip && section) {
      this.#clipAbort = new AbortController();
      showClipPreview(
        this.#clipSummary,
        section,
        detail.area,
        this.#textarea,
        this.#clipAbort.signal,
      );
    }
  }

  #saveNote(isClip) {
    saveNote(this.#context.materialId, {
      id: this.#context.id,
      sectionIndex: this.#context.sectionIndex ?? 0,
      quote: this.#context.quote || "",
      area: this.#context.area || null,
      content: this.#textarea.value,
    });
    if (document.documentElement.dataset.platform === "web") {
      return;
    }
    window.dispatchEvent(
      new CustomEvent("pl:toast", {
        detail: {
          message: isClip ? "图片摘录已保存" : this.#context.id ? "笔记已更新" : "笔记已保存",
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
    this.#saveBtn.disabled = !(hasVal || isClip);
    this.#draftHint.textContent = this.#dirty
      ? "草稿仅本次保留，取消会丢弃"
      : document.documentElement.dataset.platform === "web"
        ? "刷新页面后笔记会清空"
        : "保存后写入本机资料库";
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
    this.#removeBtn = document.createElement("button");
    this.#removeBtn.type = "button";
    this.#removeBtn.className = "btn btn--tool btn--circle";
    this.#removeBtn.setAttribute("aria-label", "删除此条笔记");
    this.#removeBtn.append(createIcon("trash", { size: "sm" }));
    this.#removeBtn.addEventListener("click", () => {
      const { materialId, id } = this.#context;
      const removed = deleteNote(materialId, id);
      if (!removed) {
        return;
      }
      dialog.close();
      window.dispatchEvent(
        new CustomEvent("pl:toast", {
          detail: {
            message: "已删除一条笔记",
            tone: "neutral",
            undoLabel: "撤销",
            onUndo: () => restoreNote(materialId, removed),
          },
        }),
      );
    });
    row.append(h2, toggleQuoteBtn, this.#removeBtn, closeBtn);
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
    draftHint.textContent = "保存后写入本机资料库";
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
    footer.append(draftHint, actions);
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
        if (!material) {
          return;
        }
        const { byNumber } = groupQuestions(material);
        const independentCount = material.questions.filter(
          (q) => byNumber.get(q.number).index === null,
        ).length;
        const isPdf = material.format === "PDF";
        const locationLabel = independentCount > 0 ? "练习分组" : `教材${isPdf ? "页码" : "小节"}`;
        this.#titleEl.textContent = `题目与${locationLabel}`;
        this.#locationHeader.textContent = locationLabel;
        this.#descEl.replaceChildren(
          material.quizFileName || "配套题库.json",
          " · 共 ",
          String(material.questions.length),
          " 题",
        );
        if (independentCount) {
          const subtitle = document.createElement("span");
          subtitle.textContent = `${independentCount} 题按题库章节独立练习。`;
          this.#descEl.append(subtitle);
        }
        this.#tbody.closest("table").setAttribute("aria-label", this.#titleEl.textContent);
        this.#renderQuizRows(material, byNumber);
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

  #renderQuizRows(material, byNumber) {
    const rows = document.createDocumentFragment();
    for (const q of material.questions) {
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
      if (byNumber.get(q.number).index === null) {
        const indepTag = document.createElement("span");
        indepTag.className = "quiz-table__type";
        indepTag.textContent = "独立练习";
        tdSec.append(indepTag);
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
          : "生成快照后可以继续编辑，确认后浏览器将下载原型 ZIP。未确认的笔记和快照之后的修改不会写进这份备份。";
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
      "备份包含教材、题库、答案、草稿、笔记和标注。ZIP 文件未加密，请妥善保管，并在其他存储设备上另存一份。校验时会在本机暂存明文副本，异常中断后可能保留。";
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
    exportBtn.title = "仅生成供本原型恢复的 ZIP，不能用于正式版";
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
      (event) => {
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
          if (Object.keys(getState().noteDrafts).length || !retryPersist()) {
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
    this.#descEl.textContent = "在独立目录重建并试读备份。本次只检查，不会替换当前资料库。";
    const info = document.createElement("p");
    info.className = "t-body";
    info.textContent =
      "选择 PageLoop 导出的 ZIP 文件。预检会在本机暂存明文副本，异常中断后可能保留。请仅使用来源可信的备份。";
    this.#statusBox.replaceChildren(info);
    this.#cancelBtn.textContent = "取消";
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
      const summary = await readBackupFile(file);
      if (id !== this.#preflightId || !this.#dialog.open || !this.isConnected) {
        return;
      }
      const state = getState();
      const banner = document.createElement("div");
      banner.className = "banner banner--success";
      banner.setAttribute("role", "status");
      banner.setAttribute("aria-live", "polite");
      banner.append(
        createIcon("check", { size: "sm", tone: "success" }),
        "恢复预检通过。当前资料库未更改。",
      );
      const compare = document.createElement("p");
      compare.className = "t-meta t-num";
      compare.append(
        "当前库版本 ",
        String(state.revision),
        "，下一编号 ",
        String(state.nextMaterialId),
        "。 独立库版本 ",
        "0",
        "，下一编号 ",
        String(Math.max(summary.nextMaterialId, state.nextMaterialId)),
        "。",
      );
      this.#statusBox.replaceChildren(
        banner,
        renderSnapshotDetails({ ...summary, fileName: null }),
        compare,
      );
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
