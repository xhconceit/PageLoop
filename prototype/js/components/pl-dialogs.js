import { bindDialogFocusRestore, openModalDialog, requestCloseDialog } from "../dialog.js";
import { createIcon } from "../icons.js";
import { importMaterial, saveNote } from "../store.js";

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

const AI_QUIZ_PROMPT = `请根据我提供的教材，为 PageLoop 生成一份可直接导入的中文 JSON 题库。

出题要求
1. 优先遵循我指定的范围、题量、难度和题型。未指定时，按教材顺序出 10 道中等难度的题，兼顾概念辨析、实际应用和常见误区。
2. 只考教材能够支持的内容。题干写明已知条件和作答任务，选择题干扰项要有合理的出错原因，解析说明依据。

输出格式
只输出一个符合 JSON 语法的对象，顶层只有 "questions" 数组，不要附带 Markdown 代码围栏或注释。
每道题包含 section（逐字复制完整小节标题，如 "1.2 最长前缀匹配"）、type（single_choice / multiple_choice / fill_blank / short_answer / essay）、prompt、可选 quote，以及对应答案与 explanation / referenceAnswer。`;

const AI_ANSWER_BASE_PROMPT = `请用中文辅导我完成这道题。按我指定的任务回答，未指定时先给提示。

「提示」：从题干里挑出一个容易忽略的条件，结合我的试答提一个引导问题，然后等我回答。不要直接说出正确选项、填空答案或完整解法。

「讲解」：先判断我的作答有哪些正确之处，再指出第一个错误或遗漏，说明原因。给出简明的参考解答，最后给一道相似的练习题。`;

/**
 * 导入学习资料弹窗（1:1 还原 import-form.tsx + file-picker.tsx）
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
  #bookNameEl = null;
  #quizNameEl = null;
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
    h2.className = "t-h2";
    h2.textContent = "导入学习资料";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭导入弹窗");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    header.append(h2, closeBtn);

    const form = document.createElement("form");
    form.id = "import-material-form";
    form.setAttribute("novalidate", "");
    form.className = "dialog__body";

    // 1:1 BatchPicker 虚线拖放/选择按钮
    const batchInput = document.createElement("input");
    batchInput.type = "file";
    batchInput.multiple = true;
    batchInput.accept = ".txt,.md,.json,text/plain,application/json";
    batchInput.hidden = true;

    const dropzone = document.createElement("button");
    dropzone.type = "button";
    dropzone.className = "import-dropzone";
    dropzone.textContent = "点击选择或拖放教材（PDF/DOCX/EPUB/TXT）和 JSON 题库";

    // 第 1 行：教材文件（左标签 + 右文件框与选择按钮）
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

    const bookFile = document.createElement("input");
    bookFile.type = "file";
    bookFile.accept = ".txt,.md,text/plain";
    bookFile.hidden = true;
    const bookPickBtn = document.createElement("button");
    bookPickBtn.type = "button";
    bookPickBtn.className = "btn btn--secondary btn--sm";
    bookPickBtn.textContent = "选择文件";
    bookPickBtn.dataset.action = "pick-book";

    bookControls.append(bookBox, bookPickBtn, bookFile);

    const bookMeta = document.createElement("div");
    bookMeta.className = "import-row__meta";
    const bookHint = document.createElement("span");
    bookHint.textContent = "PDF（含扫描版）、DOCX、EPUB 或 TXT";
    const sampleFillBtn = document.createElement("button");
    sampleFillBtn.type = "button";
    sampleFillBtn.className = "btn btn--link btn--xs";
    sampleFillBtn.dataset.action = "fill-sample";
    sampleFillBtn.textContent = "填入示例《DNS 域名解析》";
    bookMeta.append(bookHint, sampleFillBtn);

    bookBody.append(bookControls, bookMeta);
    bookRow.append(bookLabel, bookBody);

    // 第 2 行：配套题库（左标签 + 右文件框与选择按钮 + 下载模板/AI出题提示词）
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
    const quizRemoveBtn = document.createElement("button");
    quizRemoveBtn.type = "button";
    quizRemoveBtn.className = "btn btn--tool btn--xs";
    quizRemoveBtn.setAttribute("aria-label", "移除配套题库");
    quizRemoveBtn.dataset.action = "clear-quiz";
    quizRemoveBtn.hidden = true;
    quizRemoveBtn.append(createIcon("close", { size: "xs" }));
    quizBox.append(quizNameEl, quizRemoveBtn);

    const quizFile = document.createElement("input");
    quizFile.type = "file";
    quizFile.accept = ".json,application/json";
    quizFile.hidden = true;
    const quizPickBtn = document.createElement("button");
    quizPickBtn.type = "button";
    quizPickBtn.className = "btn btn--secondary btn--sm";
    quizPickBtn.textContent = "选择文件";
    quizPickBtn.dataset.action = "pick-quiz";

    quizControls.append(quizBox, quizPickBtn, quizFile);

    const quizMeta = document.createElement("div");
    quizMeta.className = "import-row__meta";
    const tplBtn = document.createElement("button");
    tplBtn.type = "button";
    tplBtn.className = "btn btn--link btn--xs";
    tplBtn.dataset.action = "download-tpl";
    tplBtn.textContent = "下载题库模板";
    const aiQuizBtn = document.createElement("button");
    aiQuizBtn.type = "button";
    aiQuizBtn.className = "btn btn--link btn--xs";
    aiQuizBtn.dataset.action = "open-ai-quiz-prompt";
    aiQuizBtn.textContent = "AI 出题提示词";
    quizMeta.append(tplBtn, aiQuizBtn);

    quizBody.append(quizControls, quizMeta);
    quizRow.append(quizLabel, quizBody);

    // 第 3 行：资料名称（左标签 + 右单行输入框）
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
    this.#bookNameEl = bookNameEl;
    this.#quizNameEl = quizNameEl;
    this.#bookHintEl = bookHint;
    this.#quizRemoveBtn = quizRemoveBtn;
    this.#titleInput = titleInput;
    this.#errorEl = errorEl;
    this.#statusEl = statusEl;
    this.#submitBtn = submitBtn;
  }

  #bindEvents(signal) {
    const ingestFiles = async (fileList) => {
      for (const file of Array.from(fileList || [])) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith(".json")) {
          this.#rawQuizJson = await file.text();
          this.#selectedQuizName = file.name;
          this.#quizNameEl.textContent = file.name;
          this.#quizNameEl.classList.remove("import-file-box__placeholder");
          this.#quizRemoveBtn.hidden = false;
        } else {
          this.#rawText = await file.text();
          this.#selectedBookName = file.name;
          this.#selectedFormat = lower.endsWith(".md") ? "MD" : "TXT";
          this.#bookNameEl.textContent = file.name;
          this.#bookNameEl.classList.remove("import-file-box__placeholder");
          this.#bookHintEl.textContent = `已读取 ${file.name} · 已生成小节目录`;
          if (!this.#titleInput.value.trim()) {
            this.#titleInput.value = file.name.replace(/\.[^.]+$/, "");
          }
        }
      }
      this.#errorEl.textContent = "";
      this.#syncStatus();
    };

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
          this.#rawQuizJson = "";
          this.#selectedQuizName = "";
          this.#quizNameEl.textContent = "未选择文件";
          this.#quizNameEl.classList.add("import-file-box__placeholder");
          this.#quizRemoveBtn.hidden = true;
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
        } else if (act === "fill-sample") {
          this.#titleInput.value = "计算机网络 · DNS 域名解析";
          this.#rawText =
            "1.1 层次化域名空间\n互联网采用层次树状结构的命名方法，将主机名映射为 IP 地址。域名自右向左分为顶级域、二级域与主机名。\n\n1.2 递归查询与迭代查询\n本地 DNS 服务器通常替主机向根域名服务器和顶级域名服务器发起迭代查询，并将结果缓存在本地以减少后续解析延迟。";
          this.#rawQuizJson = JSON.stringify(
            {
              questions: [
                {
                  section: "1.2 递归查询与迭代查询",
                  type: "single_choice",
                  quote: "本地 DNS 服务器通常替主机向根域名服务器和顶级域名服务器发起迭代查询",
                  prompt: "本地 DNS 服务器向根域名服务器查询时，通常采用哪种方式？",
                  options: {
                    A: "迭代查询",
                    B: "广播查询",
                    C: "静态硬编码",
                    D: "仅查询默认网关",
                  },
                  answer: "A",
                  explanation: "本地 DNS 服务器代表客户端向上级逐层发起迭代查询，减轻根服务器负担。",
                },
              ],
            },
            null,
            2,
          );
          this.#selectedBookName = "DNS域名解析.txt";
          this.#selectedQuizName = "DNS域名解析-题库.json";
          this.#bookNameEl.textContent = this.#selectedBookName;
          this.#bookNameEl.classList.remove("import-file-box__placeholder");
          this.#bookHintEl.textContent = "已识别 2 个小节 · 已生成小节目录";
          this.#quizNameEl.textContent = this.#selectedQuizName;
          this.#quizNameEl.classList.remove("import-file-box__placeholder");
          this.#quizRemoveBtn.hidden = false;
          this.#errorEl.textContent = "";
          this.#syncStatus();
        }
      },
      { signal },
    );

    this.#batchInput.addEventListener("change", () => void ingestFiles(this.#batchInput.files), {
      signal,
    });
    this.#bookFileInput.addEventListener(
      "change",
      () => void ingestFiles(this.#bookFileInput.files),
      { signal },
    );
    this.#quizFileInput.addEventListener(
      "change",
      () => void ingestFiles(this.#quizFileInput.files),
      { signal },
    );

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
        if (!this.#rawText.trim()) {
          this.#errorEl.textContent = "请先选择教材文件。";
          this.#statusEl.textContent = "请检查文件";
          return;
        }
        const result = importMaterial({
          title: this.#titleInput.value,
          fileName: this.#selectedBookName,
          format: this.#selectedFormat,
          rawText: this.#rawText,
          quizFileName: this.#selectedQuizName,
          rawQuizJson: this.#rawQuizJson,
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
    const ready = this.#rawText.trim().length > 0;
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
    this.#bookNameEl.textContent = "未选择文件";
    this.#bookNameEl.classList.add("import-file-box__placeholder");
    this.#quizNameEl.textContent = "未选择文件";
    this.#quizNameEl.classList.add("import-file-box__placeholder");
    this.#quizRemoveBtn.hidden = true;
    this.#bookHintEl.textContent = "PDF（含扫描版）、DOCX、EPUB 或 TXT";
    this.#errorEl.textContent = "";
    this.#syncStatus();
  }
}

/**
 * 读书笔记新建/编辑弹窗
 */
class PlNoteDialog extends HTMLElement {
  #initialized = false;
  #abort = null;
  #dialog = null;
  #form = null;
  #heading = null;
  #quoteBox = null;
  #textarea = null;
  #errorEl = null;
  #context = null;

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
        this.#heading.textContent = detail.id ? "编辑读书笔记" : "记笔记";
        this.#quoteBox.textContent = detail.quote ? `摘录：${detail.quote}` : "";
        this.#quoteBox.hidden = !detail.quote;
        this.#textarea.value = detail.content || "";
        this.#textarea.removeAttribute("aria-invalid");
        this.#errorEl.textContent = "";
        openModalDialog(this.#dialog, {
          trigger: detail.trigger || document.activeElement,
          initialFocus: this.#textarea,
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

    this.#textarea.addEventListener(
      "input",
      () => {
        if (this.#textarea.getAttribute("aria-invalid") === "true" && this.#textarea.value.trim()) {
          this.#textarea.removeAttribute("aria-invalid");
          this.#errorEl.textContent = "";
        }
      },
      { signal },
    );

    this.#form.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        if (!this.#textarea.value.trim()) {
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
            content: this.#textarea.value,
          });
          window.dispatchEvent(
            new CustomEvent("pl:toast", {
              detail: { message: this.#context.id ? "笔记已更新" : "笔记已保存", tone: "success" },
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

  #buildDom() {
    const dialog = document.createElement("dialog");
    dialog.className = "dialog dialog--sm";
    dialog.setAttribute("closedby", "closerequest");
    dialog.setAttribute("aria-labelledby", "note-dialog-title");

    const header = document.createElement("div");
    header.className = "dialog__header";
    const h2 = document.createElement("h2");
    h2.id = "note-dialog-title";
    h2.className = "t-h2";
    h2.textContent = "记笔记";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--tool btn--circle";
    closeBtn.setAttribute("aria-label", "关闭笔记弹窗");
    closeBtn.dataset.action = "close";
    closeBtn.append(createIcon("close", { size: "sm" }));
    header.append(h2, closeBtn);

    const form = document.createElement("form");
    form.id = "note-editor-form";
    form.setAttribute("novalidate", "");
    form.className = "dialog__body";

    const quoteBox = document.createElement("blockquote");
    quoteBox.className = "study-card__quote";
    quoteBox.hidden = true;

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
    textarea.placeholder = "记录你的理解、疑问或易错点…";
    const errorEl = document.createElement("p");
    errorEl.id = "note-content-error";
    errorEl.className = "field__error";
    errorEl.setAttribute("role", "status");
    errorEl.setAttribute("aria-live", "polite");
    field.append(label, textarea, errorEl);

    form.append(quoteBox, field);

    const footer = document.createElement("div");
    footer.className = "dialog__footer";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.dataset.action = "close";
    cancelBtn.textContent = "取消";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn--primary";
    saveBtn.setAttribute("form", "note-editor-form");
    saveBtn.textContent = "保存笔记";
    footer.append(cancelBtn, saveBtn);

    dialog.append(header, form, footer);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#form = form;
    this.#heading = h2;
    this.#quoteBox = quoteBox;
    this.#textarea = textarea;
    this.#errorEl = errorEl;
  }
}

/**
 * 不可逆操作确认弹窗（初始焦点强制落在“取消”按钮）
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
        this.#bodyEl.textContent = detail.message || "";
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
    h2.className = "t-h2";
    header.append(h2);

    const body = document.createElement("div");
    body.className = "dialog__body";
    const p = document.createElement("p");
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
 * 题目与教材小节预览弹窗（1:1 还原 material-files.tsx QuizPreview）
 */
class PlQuizPreviewDialog extends HTMLElement {
  #initialized = false;
  #abort = null;
  #dialog = null;
  #descEl = null;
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
        this.#descEl.textContent = `${material.quizFileName || "配套题库.json"} · 共 ${material.questions.length} 题`;
        const rows = document.createDocumentFragment();
        const typeNames = {
          single_choice: "单选",
          multiple_choice: "多选",
          fill_blank: "填空",
          short_answer: "简答",
          essay: "论述",
        };
        for (const q of material.questions) {
          const tr = document.createElement("tr");
          const tdNum = document.createElement("td");
          tdNum.className = "t-num";
          tdNum.textContent = String(q.number);
          const tdType = document.createElement("td");
          tdType.textContent = typeNames[q.type] || "练习";
          const tdSec = document.createElement("td");
          tdSec.textContent = q.section;
          const tdPrompt = document.createElement("td");
          tdPrompt.textContent = q.prompt;
          tr.append(tdNum, tdType, tdSec, tdPrompt);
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
    h2.className = "t-h2";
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
    for (const label of ["题号", "题型", "对应小节", "题干"]) {
      const th = document.createElement("th");
      th.textContent = label;
      hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    table.append(thead, tbody);
    body.append(table);

    dialog.append(header, body);
    this.replaceChildren(dialog);

    this.#dialog = dialog;
    this.#descEl = desc;
    this.#tbody = tbody;
  }
}

/**
 * AI 出题 / 答题提示词预览与复制弹窗（1:1 还原 ai-prompt-dialog.tsx）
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
    h2.className = "t-h2";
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
      const ref = question.referenceAnswer || (Array.isArray(question.answer) ? question.answer.join("、") : String(question.answer));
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
}
