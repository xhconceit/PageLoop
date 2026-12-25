import { bindDialogFocusRestore, openModalDialog, requestCloseDialog } from "../dialog.js";
import { createIcon } from "../icons.js";
import { navigateTo } from "../router.js";
import {
  buildSnapshotSummary,
  getState,
  importMaterial,
  saveNote,
  setNoteDraft,
  startBackupPrepare,
} from "../store.js";

const SAMPLE_QUIZ_TEMPLATE = JSON.stringify(
  {
    questions: [
      {
        section: "1.1 核心概念",
        type: "single_choice",
        quote: "在此填写与题目对应的教材原文摘录。",
        prompt: "示例单选题：以下哪项符合本节结论？",
        options: { A: "选项一", B: "选项二", C: "选项三", D: "选项四" },
        answer: "B",
        explanation: "说明正确答案的依据。",
      },
      {
        section: "1.1 核心概念",
        type: "short_answer",
        quote: "在此填写原文摘录。",
        prompt: "示例简答题：请概括本节的核心原则。",
        referenceAnswer: "写出参考答案要点，提交后由学习者自评。",
      },
    ],
  },
  null,
  2,
);

export const AI_QUIZ_PROMPT = `请根据我提供的教材，为 PageLoop 生成一份可直接导入的中文 JSON 题库。

出题要求
1. 优先遵循我指定的范围、题量、难度和题型。未指定时，按教材顺序出 10 道中等难度的题，兼顾概念辨析、实际应用和常见误区。
2. 只考教材能够支持的内容。题干写明已知条件和作答任务，选择题干扰项要有合理的出错原因，解析说明依据。

输出格式
只输出一个符合 JSON 语法的对象，顶层只有 "questions" 数组，不要附带 Markdown 代码围栏或注释。
每道题包含 section（逐字复制完整小节标题，如 "1.2 最长前缀匹配"）、type（single_choice / multiple_choice / fill_blank / short_answer / essay）、prompt、可选 quote，以及对应答案与 explanation / referenceAnswer。`;

const AI_ANSWER_BASE_PROMPT = `请用中文辅导我完成这道题。按我指定的任务回答，未指定时先给提示。

「提示」：从题干里挑出一个容易忽略的条件，结合我的试答提一个引导问题，然后等我回答。不要直接说出正确选项、填空答案或完整解法。

「讲解」：先判断我的作答有哪些正确之处，再指出第一个错误或遗漏，说明原因。给出简明的参考解答，最后给一道相似的练习题。`;

function renderSnapshotSummaryNode(summary) {
  const wrap = document.createElement("div");
  wrap.className = "snapshot-details";
  const p = document.createElement("p");
  p.textContent = `快照时间 ${new Date(summary.createdAt).toLocaleString("zh-CN")} · 来源版本 ${summary.sourceRevision} · ${summary.materialCount} 份资料 · ${summary.objectCount} 个独立文件 · 数据共 ${summary.totalBytes.toLocaleString("zh-CN")} 字节`;
  wrap.append(p);
  if (summary.fileName) {
    wrap.append(Object.assign(document.createElement("p"), { textContent: summary.fileName }));
  }
  return wrap;
}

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
  #rawText = "";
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

    bindDialogFocusRestore(this.#dialog, signal);

    this.#dialog.addEventListener(
      "close",
      () => {
        window.dispatchEvent(new CustomEvent("pl:import-dialog-toggle", { detail: { open: false } }));
      },
      { signal },
    );

    window.addEventListener(
      "pl:open-import",
      (event) => {
        this.#resetForm();
        this.#syncSavedPickers();
        window.dispatchEvent(new CustomEvent("pl:import-dialog-toggle", { detail: { open: true } }));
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
    dialog.className = "dialog";
    dialog.setAttribute("closedby", "closerequest");
    dialog.setAttribute("aria-labelledby", "import-dialog-title");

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
    batchInput.multiple = true;
    batchInput.accept = ".pdf,.docx,.epub,.txt,.md,.json,text/plain,application/json";
    batchInput.hidden = true;

    const dropzone = document.createElement("button");
    dropzone.type = "button";
    dropzone.className = "import-dropzone";
    dropzone.textContent = "点击选择或拖放教材（PDF/DOCX/EPUB/TXT）和 JSON 题库";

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
    bookFile.accept = ".pdf,.docx,.epub,.txt,.md,text/plain";
    bookFile.hidden = true;
    const bookPickBtn = document.createElement("button");
    bookPickBtn.type = "button";
    bookPickBtn.className = "btn btn--secondary btn--sm";
    bookPickBtn.textContent = "选择文件";
    bookPickBtn.dataset.action = "pick-book";

    bookControls.append(bookBox, bookSelect, bookPickBtn, bookFile);

    const bookMeta = document.createElement("div");
    bookMeta.className = "import-row__meta";
    const bookHint = document.createElement("span");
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
    quizRemoveBtn.append(createIcon("close", { size: "xs" }));

    const quizFile = document.createElement("input");
    quizFile.type = "file";
    quizFile.accept = ".json,application/json";
    quizFile.hidden = true;
    const quizPickBtn = document.createElement("button");
    quizPickBtn.type = "button";
    quizPickBtn.className = "btn btn--secondary btn--sm";
    quizPickBtn.textContent = "选择文件";
    quizPickBtn.dataset.action = "pick-quiz";

    quizControls.append(quizBox, quizSelect, quizRemoveBtn, quizPickBtn, quizFile);

    const quizMeta = document.createElement("div");
    quizMeta.className = "import-row__meta";
    const quizHint = document.createElement("span");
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
    const exampleBody = document.createElement("div");
    exampleBody.className = "import-example-body";
    const exampleDesc = document.createElement("p");
    exampleDesc.textContent =
      "section 可填教材的完整小节标题或 PDF 页码（如「第 1 页」）。也可以自定义章节名，无法唯一匹配教材的题目会按章节名分组，供你独立练习。";
    const examplePre = document.createElement("pre");
    examplePre.className = "import-example-pre";
    examplePre.textContent = SAMPLE_QUIZ_TEMPLATE;
    exampleBody.append(exampleDesc, examplePre);
    exampleDetails.append(exampleSummary, exampleBody);

    quizMeta.append(quizHint, aiQuizBtn, tplBtn, exampleDetails);
    quizBody.append(quizControls, quizMeta);
    quizRow.append(quizLabel, quizBody);

    // 第 3 行：资料名称
    const titleRow = document.createElement("div");
    titleRow.className = "import-row";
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

    const errorEl = document.createElement("p");
    errorEl.id = "import-form-error";
    errorEl.className = "field__error";
    errorEl.setAttribute("role", "status");
    errorEl.setAttribute("aria-live", "polite");

    form.append(batchInput, dropzone, bookRow, quizRow, titleRow, errorEl);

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

    dialog.append(header, form, footer);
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
    this.#titleInput = titleInput;
    this.#errorEl = errorEl;
    this.#statusEl = statusEl;
    this.#submitBtn = submitBtn;
  }

  #syncSavedPickers() {
    const materials = getState().materials;
    const hasBooks = materials.length > 0;
    const savedQuizzes = materials.filter((m) => m.questions.length > 0);

    this.#bookBox.hidden = hasBooks;
    this.#bookSelect.hidden = !hasBooks;
    if (hasBooks) {
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = this.#reuseBook
        ? "移除教材文件"
        : this.#selectedBookName || "选择已有教材";
      this.#bookSelect.replaceChildren(placeholder);
      for (const m of materials) {
        const opt = document.createElement("option");
        opt.value = m.id;
        opt.textContent = `${m.title} · ${m.fileName}`;
        opt.selected = this.#reuseBook?.id === m.id;
        this.#bookSelect.append(opt);
      }
    }

    const hasQuizzes = savedQuizzes.length > 0;
    this.#quizBox.hidden = hasQuizzes;
    this.#quizSelect.hidden = !hasQuizzes;
    if (hasQuizzes) {
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = this.#reuseQuiz
        ? "移除配套题库"
        : this.#selectedQuizName || "选择已有题库";
      this.#quizSelect.replaceChildren(placeholder);
      for (const m of savedQuizzes) {
        const opt = document.createElement("option");
        opt.value = m.id;
        opt.textContent = `${m.title} · ${m.quizFileName || "配套题库.json"}`;
        opt.selected = this.#reuseQuiz?.id === m.id;
        this.#quizSelect.append(opt);
      }
    }
  }

  #bindEvents(signal) {
    const ingestFiles = async (fileList) => {
      for (const file of Array.from(fileList || [])) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith(".json")) {
          this.#reuseQuiz = null;
          this.#rawQuizJson = await file.text();
          this.#selectedQuizName = file.name;
          this.#quizNameEl.textContent = file.name;
          this.#quizNameEl.classList.remove("import-file-box__placeholder");
          this.#quizPickBtn.textContent = "重新选择";
          this.#quizRemoveBtn.hidden = false;
        } else {
          this.#reuseBook = null;
          const isBinary = lower.endsWith(".pdf") || lower.endsWith(".docx") || lower.endsWith(".epub");
          this.#selectedFormat = lower.endsWith(".pdf")
            ? "PDF"
            : lower.endsWith(".docx")
              ? "DOCX"
              : lower.endsWith(".epub")
                ? "EPUB"
                : lower.endsWith(".md")
                  ? "MD"
                  : "TXT";
          this.#rawText = isBinary
            ? `1.1 ${file.name.replace(/\.[^.]+$/, "")}\n这是在浏览器零依赖原型中为《${file.name}》生成的本地章节模拟内容，用于预览阅读与练习联动。`
            : await file.text();
          this.#selectedBookName = file.name;
          this.#bookNameEl.textContent = file.name;
          this.#bookNameEl.classList.remove("import-file-box__placeholder");
          this.#bookPickBtn.textContent = "重新选择";
          this.#bookHintEl.textContent = `已识别 ${file.name} · 已生成${this.#selectedFormat === "PDF" ? "页码" : "小节"}目录`;
          if (!this.#titleInput.value.trim()) {
            this.#titleInput.value = file.name.replace(/\.[^.]+$/, "");
          }
        }
      }
      this.#errorEl.textContent = "";
      this.#syncSavedPickers();
      this.#syncStatus();
    };

    this.#bookSelect.addEventListener(
      "change",
      () => {
        const id = this.#bookSelect.value;
        const found = getState().materials.find((m) => m.id === id) || null;
        this.#reuseBook = found;
        this.#rawText = "";
        this.#selectedBookName = found ? found.fileName : "";
        this.#bookPickBtn.textContent = found ? "重新选择" : "选择文件";
        this.#bookHintEl.textContent = found
          ? `已复用 ${found.fileName} · 共 ${found.sections.length} ${found.format === "PDF" ? "页" : "节"}`
          : "PDF（含扫描版）、DOCX、EPUB 或 TXT";
        if (found && !this.#titleInput.value.trim()) {
          this.#titleInput.value = `${found.title}（副本）`;
        }
        this.#errorEl.textContent = "";
        this.#syncSavedPickers();
        this.#syncStatus();
      },
      { signal },
    );

    this.#quizSelect.addEventListener(
      "change",
      () => {
        const id = this.#quizSelect.value;
        const found = getState().materials.find((m) => m.id === id) || null;
        this.#reuseQuiz = found;
        this.#rawQuizJson = "";
        this.#selectedQuizName = found ? found.quizFileName || "配套题库.json" : "";
        this.#quizPickBtn.textContent = found ? "重新选择" : "选择文件";
        this.#quizRemoveBtn.hidden = !found;
        this.#syncSavedPickers();
      },
      { signal },
    );

    this.#dropzone.addEventListener("click", () => this.#batchInput.click(), { signal });

    this.#dialog.addEventListener(
      "click",
      (event) => {
        const target = event.target.closest("[data-action]");
        if (!target) {
          return;
        }
        const act = target.dataset.action;
        if (act === "close") {
          requestCloseDialog(this.#dialog);
        } else if (act === "pick-book") {
          this.#bookFileInput.click();
        } else if (act === "pick-quiz") {
          this.#quizFileInput.click();
        } else if (act === "clear-quiz") {
          this.#reuseQuiz = null;
          this.#rawQuizJson = "";
          this.#selectedQuizName = "";
          this.#quizNameEl.textContent = "未选择文件";
          this.#quizNameEl.classList.add("import-file-box__placeholder");
          this.#quizPickBtn.textContent = "选择文件";
          this.#quizRemoveBtn.hidden = true;
          this.#syncSavedPickers();
          this.#quizPickBtn.focus({ preventScroll: true });
        } else if (act === "download-tpl") {
          downloadQuizTemplate();
        } else if (act === "open-ai-quiz-prompt") {
          window.dispatchEvent(
            new CustomEvent("pl:open-ai-prompt", {
              detail: {
                title: "AI 出题提示词",
                description: "复制后连同教材发给 AI，将返回的 JSON 保存为 .json 文件再导入 PageLoop。",
                content: AI_QUIZ_PROMPT,
                trigger: target,
              },
            }),
          );
        }
      },
      { signal },
    );

    this.#batchInput.addEventListener("change", () => void ingestFiles(this.#batchInput.files), { signal });
    this.#bookFileInput.addEventListener("change", () => void ingestFiles(this.#bookFileInput.files), { signal });
    this.#quizFileInput.addEventListener("change", () => void ingestFiles(this.#quizFileInput.files), { signal });

    this.#dropzone.addEventListener(
      "dragover",
      (event) => {
        event.preventDefault();
        this.#dropzone.dataset.dragging = "true";
        this.#dropzone.textContent = "松开以选用文件";
      },
      { signal },
    );
    this.#dropzone.addEventListener(
      "dragleave",
      () => {
        delete this.#dropzone.dataset.dragging;
        this.#dropzone.textContent = "点击选择或拖放教材（PDF/DOCX/EPUB/TXT）和 JSON 题库";
      },
      { signal },
    );
    this.#dropzone.addEventListener(
      "drop",
      (event) => {
        event.preventDefault();
        delete this.#dropzone.dataset.dragging;
        this.#dropzone.textContent = "点击选择或拖放教材（PDF/DOCX/EPUB/TXT）和 JSON 题库";
        void ingestFiles(event.dataTransfer?.files);
      },
      { signal },
    );

    this.#form.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        if (!this.#form.checkValidity()) {
          this.#errorEl.textContent = "请检查输入内容后再提交。";
          return;
        }
        if (!this.#rawText.trim() && !this.#reuseBook) {
          this.#errorEl.textContent = "请先选择教材文件。";
          this.#statusEl.textContent = "请检查文件";
          this.#dropzone.focus();
          return;
        }
        const result = importMaterial({
          title: this.#titleInput.value,
          fileName: this.#selectedBookName,
          format: this.#selectedFormat,
          rawText: this.#rawText,
          quizFileName: this.#selectedQuizName,
          rawQuizJson: this.#rawQuizJson,
          reuseBook: this.#reuseBook,
          reuseQuiz: this.#reuseQuiz,
        });
        if (result.error) {
          this.#errorEl.textContent = result.error;
          this.#statusEl.textContent = "请检查文件";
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

  #syncStatus() {
    const ready = this.#rawText.trim().length > 0 || Boolean(this.#reuseBook);
    this.#submitBtn.disabled = !ready;
    this.#statusEl.textContent = ready ? "准备就绪" : "等待选择教材";
  }

  #resetForm() {
    this.#form.reset();
    this.#rawText = "";
    this.#rawQuizJson = "";
    this.#selectedBookName = "";
    this.#selectedQuizName = "";
    this.#selectedFormat = "TXT";
    this.#reuseBook = null;
    this.#reuseQuiz = null;
    this.#bookNameEl.textContent = "未选择文件";
    this.#bookNameEl.classList.add("import-file-box__placeholder");
    this.#bookPickBtn.textContent = "选择文件";
    this.#quizNameEl.textContent = "未选择文件";
    this.#quizNameEl.classList.add("import-file-box__placeholder");
    this.#quizPickBtn.textContent = "选择文件";
    this.#quizRemoveBtn.hidden = true;
    this.#bookHintEl.textContent = "PDF（含扫描版）、DOCX、EPUB 或 TXT";
    this.#errorEl.textContent = "";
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
  #clipSummary = null;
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
        this.#context = detail;
        this.#dirty = false;
        this.#quoteExpanded = true;
        const isClip = Boolean(detail.area);
        this.#heading.textContent = isClip ? "图片摘录" : detail.id ? "编辑笔记" : "添加笔记";

        const hasQuote = Boolean(detail.quote);
        this.#quoteBox.textContent = detail.quote || "";
        this.#quoteBox.hidden = !hasQuote;
        this.#toggleQuoteBtn.hidden = !hasQuote;
        this.#syncQuoteToggle();

        this.#clipSummary.hidden = !isClip;
        if (isClip) {
          const { left, top, right, bottom } = detail.area;
          const pct = (v) => `${Math.round(v / 100)}%`;
          this.#clipSummary.textContent = `已框选 PDF 区域（横向 ${pct(left)}–${pct(right)}，纵向 ${pct(top)}–${pct(bottom)}）。可直接保存摘录，也可以补充笔记。`;
        }

        this.#textarea.required = !isClip;
        this.#textarea.value = detail.content || "";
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
        if (this.#textarea.getAttribute("aria-invalid") === "true" && this.#textarea.validity.valid) {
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
          saveNote(this.#context.materialId, {
            id: this.#context.id,
            sectionIndex: this.#context.sectionIndex ?? 0,
            quote: this.#context.quote || "",
            area: this.#context.area || null,
            content: this.#textarea.value,
          });
          window.dispatchEvent(
            new CustomEvent("pl:toast", {
              detail: {
                message: isClip ? "图片摘录已保存" : this.#context.id ? "笔记已更新" : "笔记已保存",
                tone: "success",
              },
            }),
          );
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

  #syncQuoteToggle() {
    this.#toggleQuoteBtn.setAttribute("aria-expanded", String(this.#quoteExpanded));
    this.#toggleQuoteLabel.textContent = this.#quoteExpanded ? "收起摘录" : "展开摘录";
    this.#toggleQuoteIcon.dataset.expanded = String(this.#quoteExpanded);
  }

  #syncSaveState() {
    const isClip = Boolean(this.#context?.area);
    const hasVal = this.#textarea.value.trim().length > 0;
    this.#saveBtn.disabled = !(hasVal || isClip);
    this.#draftHint.textContent = this.#dirty ? "草稿仅本次保留，取消会丢弃" : "保存后写入本机资料库";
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
    toggleQuoteBtn.className = "btn btn--link btn--xs";
    toggleQuoteBtn.setAttribute("aria-controls", "note-dialog-quote");
    toggleQuoteBtn.hidden = true;
    const toggleQuoteLabel = document.createElement("span");
    toggleQuoteLabel.textContent = "收起摘录";
    const toggleQuoteIcon = createIcon("chevron-down", { size: "xs", className: "note-dialog-chevron" });
    toggleQuoteBtn.append(toggleQuoteLabel, toggleQuoteIcon);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭笔记弹窗");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    header.append(h2, toggleQuoteBtn, closeBtn);

    const form = document.createElement("form");
    form.id = "note-editor-form";
    form.setAttribute("novalidate", "");
    form.className = "dialog__body";

    const quoteBox = document.createElement("blockquote");
    quoteBox.id = "note-dialog-quote";
    quoteBox.className = "study-card__quote";
    quoteBox.hidden = true;

    const clipSummary = document.createElement("p");
    clipSummary.className = "dialog-summary-box";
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
    textarea.rows = 4;
    textarea.required = true;
    textarea.placeholder = "写下你的理解、易错点或补充推导…";
    const errorEl = document.createElement("p");
    errorEl.id = "note-content-error";
    errorEl.className = "field__error";
    errorEl.setAttribute("role", "status");
    errorEl.setAttribute("aria-live", "polite");
    field.append(label, textarea, errorEl);

    form.append(quoteBox, clipSummary, field);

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
    footer.append(draftHint, cancelBtn, saveBtn);

    dialog.append(header, form, footer);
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
        const sectionTitles = new Set(material.sections.map((s) => s.title));
        const independentCount = material.questions.filter((q) => !sectionTitles.has(q.section)).length;
        const isPdf = material.format === "PDF";
        const locationLabel = independentCount > 0 ? "练习分组" : `教材${isPdf ? "页码" : "小节"}`;
        this.#titleEl.textContent = `题目与${locationLabel}`;
        this.#locationHeader.textContent = locationLabel;
        this.#descEl.textContent =
          independentCount > 0
            ? `${material.quizFileName || "配套题库.json"} · 共 ${material.questions.length} 题（含 ${independentCount} 题未匹配教材小节，将按章节名分组供独立练习）`
            : `${material.quizFileName || "配套题库.json"} · 共 ${material.questions.length} 题`;

        const rows = document.createDocumentFragment();
        const typeNames = {
          single_choice: "单选题",
          multiple_choice: "多选题",
          fill_blank: "填空题",
          short_answer: "简答题",
          essay: "论述题",
        };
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
          if (!sectionTitles.has(q.section)) {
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
    heading.append(h2, desc);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭题库预览");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    header.append(heading, closeBtn);

    const body = document.createElement("div");
    body.className = "dialog__body";
    const table = document.createElement("table");
    table.className = "quiz-table";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    const thNum = Object.assign(document.createElement("th"), { scope: "col", textContent: "题号" });
    const thQ = Object.assign(document.createElement("th"), { scope: "col", textContent: "题目" });
    const thLoc = Object.assign(document.createElement("th"), { scope: "col", textContent: "教材小节" });
    hr.append(thNum, thQ, thLoc);
    thead.append(hr);
    const tbody = document.createElement("tbody");
    table.append(thead, tbody);
    body.append(table);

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
        this.#textarea.value = detail.content || AI_ANSWER_BASE_PROMPT;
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
          try {
            await navigator.clipboard.writeText(this.#textarea.value);
            window.dispatchEvent(
              new CustomEvent("pl:toast", { detail: { message: "已复制 AI 提示词", tone: "success" } }),
            );
          } catch {
            this.#textarea.select();
            window.dispatchEvent(
              new CustomEvent("pl:toast", {
                detail: { message: "已全选内容，请按 Ctrl+C / ⌘C 复制", tone: "neutral" },
              }),
            );
          }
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

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭提示词弹窗");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    header.append(heading, closeBtn);

    const body = document.createElement("div");
    body.className = "dialog__body";
    const textarea = document.createElement("textarea");
    textarea.className = "textarea t-mono";
    textarea.readOnly = true;
    textarea.rows = 10;
    textarea.setAttribute("aria-label", "提示词全文预览");
    body.append(textarea);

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
    footer.append(cancelBtn, copyBtn);

    dialog.append(header, body, footer);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#titleEl = h2;
    this.#descEl = desc;
    this.#textarea = textarea;
  }
}

export function buildAnswerPrompt(question, record) {
  const lines = [AI_ANSWER_BASE_PROMPT, "", `【题目】${question.prompt}`];
  if (question.options) {
    lines.push(
      "【选项】",
      ...Object.entries(question.options).map(([k, v]) => `${k}. ${v}`),
    );
  }
  const submitted = record?.submitted !== null && record?.submitted !== undefined && !record?.retrying;
  const userAns = submitted ? record.submitted : record?.draft;
  if (userAns !== null && userAns !== undefined && String(userAns).trim()) {
    const formatted = Array.isArray(userAns) ? userAns.join("、") : String(userAns);
    lines.push(`【我的作答】${formatted}`);
  }
  if (submitted) {
    if (question.referenceAnswer || question.answer) {
      const ref =
        question.referenceAnswer ||
        (Array.isArray(question.answer) ? question.answer.join("、") : String(question.answer));
      lines.push(`【参考答案】${ref}`);
    }
    if (question.explanation) {
      lines.push(`【解析】${question.explanation}`);
    }
    if (question.quote) {
      lines.push(`【教材摘录】${question.quote}`);
    }
  }
  return lines.join("\n");
}

/**
 * 备份资料库弹窗（1:1 还原多阶段流程：选择文件夹 → 顶栏下方非阻塞 BackupProgress）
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
        const state = getState();
        const quizCount = state.materials.reduce((acc, m) => acc + m.questions.length, 0);
        const noteCount = state.materials.reduce((acc, m) => acc + m.notes.length, 0);
        this.#summaryEl.textContent = `当前资料库共 ${state.materials.length} 本教材、${quizCount} 道题目、${noteCount} 条笔记。选择文件夹后会先试读快照，再由你确认导出。`;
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
          this.#dialog.close();
          startBackupPrepare();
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
    dialog.setAttribute("aria-labelledby", "backup-dialog-title");

    const header = document.createElement("div");
    header.className = "dialog__header";
    const h2 = document.createElement("h2");
    h2.id = "backup-dialog-title";
    h2.className = "dialog__title";
    h2.textContent = "备份资料库";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭备份弹窗");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    header.append(h2, closeBtn);

    const body = document.createElement("div");
    body.className = "dialog__body";
    const desc = document.createElement("p");
    desc.className = "t-body";
    desc.textContent =
      "备份包含教材、题库、答案、草稿、笔记和标注。ZIP 文件未加密，请妥善保管，并在其他存储设备上另存一份。";
    const summary = document.createElement("p");
    summary.className = "t-meta";
    body.append(desc, summary);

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
    exportBtn.textContent = "选择文件夹";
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
          } else {
            requestCloseDialog(this.#dialog);
          }
        } else if (action === "choose-backup") {
          this.#fileInput.click();
        } else if (action === "enter-maintenance") {
          this.#showMaintenanceConfirm();
        } else if (action === "confirm-maintenance") {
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
    this.#confirming = false;
    this.#titleEl.textContent = "恢复预检";
    this.#descEl.textContent = "在独立目录重建并试读备份。本次只检查，不会替换当前资料库。";
    const info = document.createElement("p");
    info.className = "t-body";
    info.textContent =
      "选择导出的备份文件。预检会在浏览器本地校验快照结构，不会修改当前资料库。";
    this.#statusBox.replaceChildren(info);
    this.#cancelBtn.textContent = "取消";
    this.#primaryBtn.textContent = "选择备份文件";
    this.#primaryBtn.dataset.action = "choose-backup";
    this.#primaryBtn.className = "btn btn--primary";
    this.#maintBtn.hidden = false;
  }

  #showMaintenanceConfirm() {
    this.#confirming = true;
    this.#titleEl.textContent = "重启并进入恢复维护？";
    this.#descEl.textContent =
      "请先保存并退出其他 PageLoop 窗口。本窗口会等待学习记录保存完毕，再进入维护页面。";
    const tip = document.createElement("p");
    tip.className = "t-body";
    tip.textContent = "进入后可选择备份或保留的旧库。只有重新预检并确认后，才会切换整份资料库。";
    this.#statusBox.replaceChildren(tip);
    this.#cancelBtn.textContent = "取消";
    this.#primaryBtn.textContent = "重启并进入维护";
    this.#primaryBtn.dataset.action = "confirm-maintenance";
    this.#primaryBtn.className = "btn btn--primary";
    this.#maintBtn.hidden = true;
    this.#cancelBtn.focus({ preventScroll: true });
  }

  async #validateSnapshot(file) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.materials)) {
        throw new Error("备份文件缺少有效的 materials 数组。");
      }
      const state = getState();
      const banner = document.createElement("div");
      banner.className = "banner banner--success";
      banner.setAttribute("role", "status");
      banner.append(createIcon("check", { size: "sm", tone: "success" }), "恢复预检通过。当前资料库未更改。");

      const summary = buildSnapshotSummary(parsed.materials, parsed.revision ?? 1);
      summary.fileName = file.name;
      const compare = document.createElement("p");
      compare.className = "t-meta t-num";
      compare.textContent = `当前库版本 ${state.revision}，下一编号 ${state.nextMaterialId}。独立库版本 ${summary.sourceRevision}，下一编号 ${parsed.nextMaterialId ?? parsed.materials.length + 1}。`;

      this.#statusBox.replaceChildren(banner, renderSnapshotSummaryNode(summary), compare);
      this.#cancelBtn.textContent = "关闭";
    } catch (err) {
      const banner = document.createElement("div");
      banner.className = "banner banner--error";
      banner.setAttribute("role", "alert");
      banner.append(
        createIcon("x-circle", { size: "sm", tone: "error" }),
        `预检未通过。${err instanceof Error ? err.message : "无法读取该备份文件。"}当前资料库未更改。`,
      );
      this.#statusBox.replaceChildren(banner);
      this.#cancelBtn.textContent = "关闭";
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
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭恢复预检弹窗");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    header.append(h2, closeBtn);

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
    body.append(desc, statusBox, fileInput);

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
