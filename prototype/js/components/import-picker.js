import { setFeedbackRole } from "../ui/feedback.js";
import { createButton, createIcon, createProgress, setProgressValue } from "../ui/index.js";

function span(className, ...content) {
  const node = document.createElement("span");
  node.className = className;
  node.append(...content);
  return node;
}

export function createBookDropzone() {
  const title = document.createElement("strong");
  title.textContent = "选择教材";
  const formats = span("import-caption", "PDF（含扫描版）、DOCX、EPUB、TXT");
  formats.id = "import-book-formats";
  const dropzone = createButton(
    { unstyled: true, className: "import-dropzone", label: "选择教材" },
    createIcon("import-files", { className: "import-illustration" }),
    span("import-stack", span("import-command", title, " 或拖到这里"), formats),
  );
  dropzone.dataset.action = "pick-files";
  dropzone.setAttribute("aria-describedby", `${formats.id} import-quiz-format`);
  return dropzone;
}

export function createQuizPicker(help) {
  const empty = document.createElement("div");
  empty.className = "import-quiz-empty";
  const heading = document.createElement("div");
  heading.className = "import-quiz-heading";
  const label = document.createElement("strong");
  label.textContent = "配套题库";
  heading.append(label, span("import-caption", "选填"), help.trigger, help.panel);
  const details = document.createElement("div");
  details.className = "import-stack";
  const format = span("import-caption", "JSON 文件，可与教材一起拖入");
  format.id = "import-quiz-format";
  details.append(heading, format);
  const add = createButton({ variant: "secondary" }, createIcon("plus"), "添加题库");
  add.dataset.action = "pick-quiz";
  add.setAttribute("aria-describedby", format.id);
  empty.append(details, add);
  return { empty, add, heading };
}

function formatFileSize(bytes) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let unit = 0;
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${Number(bytes.toFixed(1))} ${units[unit]}`;
}

// 读取结束时保留原来的按钮和焦点，只更新文件信息和校验状态。
export function createFileRow(kind, { suffix: idSuffix = "", hideReplace = false } = {}) {
  const book = kind === "book";
  const idBase = `import-${kind}${idSuffix ? `-${idSuffix}` : ""}`;
  const row = document.createElement("div");
  row.className = `import-file import-file--${kind}`;
  row.hidden = true;
  const icon = span(
    "import-file__icon",
    createIcon(book ? "book-open" : "list", { size: book ? "lg" : "md" }),
  );
  const prefix = span("import-file__prefix");
  const suffix = span("import-file__suffix");
  const name = span("import-file__name", prefix, suffix);
  name.id = `${idBase}-name`;
  row.setAttribute("role", "group");
  row.setAttribute("aria-labelledby", name.id);
  const meta = span("import-file__meta");
  meta.id = `${idBase}-meta`;
  const check = createIcon("circle-check", { size: "xs" });
  const message = span("import-file__message");
  const hint = span("import-file__hint", check, message);
  hint.id = `${idBase}-hint`;
  setFeedbackRole(hint);
  const replace = createButton({ variant: "tool", size: "sm" }, "更换");
  replace.dataset.action = `pick-${kind}`;
  replace.hidden = hideReplace;
  replace.setAttribute("aria-label", book ? "更换教材" : "更换题库");
  replace.setAttribute("aria-describedby", `${name.id} ${meta.id} ${hint.id}`);
  const clear = createButton({ variant: "tool", shape: "circle", size: "sm" }, createIcon("close"));
  clear.dataset.action = `clear-${kind}`;
  clear.setAttribute("aria-label", book ? "移除教材文件" : "移除配套题库");
  clear.title = clear.getAttribute("aria-label");
  const progress = createProgress({
    value: null,
    size: "sm",
    decorative: true,
    showPercentage: false,
    className: "import-file__progress",
  });
  progress.hidden = true;
  const helpSlot = span("import-quiz-heading");
  const info = span("import-file__info import-caption", meta, hint);
  if (!book) {
    info.append(helpSlot);
  }
  row.append(icon, name, span("import-file__actions", replace, clear), info, progress);

  function sync(
    file,
    { loading, busy = false, progress: ratio = null, statusText = "", summary, error },
  ) {
    const fileName = file?.name || "";
    const isLoading = Boolean(loading);
    row.hidden = !fileName;
    // 只截短前段，保留文件名末尾的版次等标识和扩展名。
    const ending = fileName.match(/.{0,3}\.([a-z0-9]{1,5})$/iu);
    prefix.textContent = fileName.slice(0, ending?.index);
    suffix.textContent = ending?.[0] || "";
    name.title = fileName;
    const format = ending?.[1].toUpperCase();
    const size = file?.size == null ? "" : formatFileSize(file.size);
    meta.textContent = [format, size].filter(Boolean).join(" · ");
    meta.hidden = !meta.textContent;
    const valid = Boolean(summary) && !error;
    row.toggleAttribute("data-loading", isLoading);
    row.toggleAttribute("data-valid", valid);
    row.toggleAttribute("data-invalid", Boolean(error));
    replace.hidden = hideReplace && !error;
    replace.disabled = busy;
    clear.disabled = busy;
    if (!book) {
      replace.setAttribute("aria-label", `更换题库 ${fileName}`);
    }
    const clearLabel = isLoading
      ? book
        ? "取消读取教材"
        : "取消校验题库"
      : book
        ? "移除教材文件"
        : `移除题库 ${fileName}`;
    clear.setAttribute("aria-label", clearLabel);
    // 题库的移除按钮已包含文件名，校验失败时直接关联本行的原因。
    if (error) {
      clear.setAttribute("aria-describedby", book ? `${name.id} ${hint.id}` : hint.id);
    } else if (book || isLoading) {
      clear.setAttribute("aria-describedby", name.id);
    } else {
      clear.removeAttribute("aria-describedby");
    }
    clear.title = clearLabel;
    progress.hidden = !isLoading;
    if (isLoading) {
      const value = Number.isFinite(ratio) ? Math.max(4, Math.round(ratio * 100)) : null;
      setProgressValue(progress, { value });
    }
    setFeedbackRole(hint, error ? "alert" : "status");
    check.hidden = !valid;
    if (error) {
      row.setAttribute("aria-describedby", hint.id);
      replace.setAttribute("aria-invalid", "true");
    } else {
      row.removeAttribute("aria-describedby");
      replace.removeAttribute("aria-invalid");
    }
    const fallbackProgress = book ? "正在读取…" : "正在校验…";
    const text = error || summary || (isLoading ? statusText || fallbackProgress : "");
    hint.hidden = !text;
    if (message.textContent !== text) {
      message.textContent = text;
      if (book && error && row.isConnected && !row.hidden) {
        hint.scrollIntoView({ block: "nearest" });
      }
    }
  }
  return { row, replace, clear, hint, sync, helpSlot };
}
