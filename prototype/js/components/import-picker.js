import { createIcon } from "../icons.js";

function span(className, ...content) {
  const node = document.createElement("span");
  node.className = className;
  node.append(...content);
  return node;
}

function button(className, action, ...content) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.dataset.action = action;
  node.append(...content);
  return node;
}

export function createBookDropzone() {
  const title = document.createElement("strong");
  title.textContent = "选择教材";
  const formats = span("import-caption", "PDF（含扫描版）、DOCX、EPUB、TXT");
  formats.id = "import-book-formats";
  const dropzone = button(
    "import-dropzone",
    "pick-files",
    createIcon("import-files", { className: "import-illustration" }),
    span("import-stack", span("import-command", title, " 或拖到这里"), formats),
  );
  dropzone.setAttribute("aria-label", "选择教材");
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
  const add = button("btn btn--secondary", "pick-quiz", createIcon("plus"), "添加题库");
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
export function createFileRow(kind) {
  const book = kind === "book";
  const row = document.createElement("div");
  row.className = `import-file import-file--${kind}`;
  row.hidden = true;
  const icon = span("import-file__icon", createIcon(book ? "book-open" : "list", { size: "md" }));
  const prefix = span("import-file__prefix");
  const suffix = span("import-file__suffix");
  const name = span("import-file__name", prefix, suffix);
  name.id = `import-${kind}-name`;
  const meta = span("import-file__meta");
  meta.id = `import-${kind}-meta`;
  const check = createIcon("circle-check", { size: "xs" });
  const message = span("import-file__message");
  const hint = span("import-file__hint", check, message);
  hint.id = `import-${kind}-hint`;
  hint.setAttribute("role", "status");
  const replace = button("btn btn--tool btn--sm", `pick-${kind}`, "更换");
  replace.setAttribute("aria-label", book ? "更换教材" : "更换题库");
  replace.setAttribute("aria-describedby", `${name.id} ${meta.id} ${hint.id}`);
  const clear = button("btn btn--tool btn--circle btn--sm", `clear-${kind}`, createIcon("close"));
  clear.setAttribute("aria-label", book ? "移除教材文件" : "移除配套题库");
  clear.setAttribute("aria-describedby", name.id);
  clear.title = clear.getAttribute("aria-label");
  const helpSlot = span("import-quiz-heading");
  const info = span("import-file__info import-caption", meta, hint);
  if (!book) {
    info.append(helpSlot);
  }
  row.append(icon, name, span("import-file__actions", replace, clear), info);

  function sync(file, { loading, summary, error, description = "" }) {
    const fileName = file?.name || "";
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
    row.toggleAttribute("data-loading", Boolean(loading));
    row.toggleAttribute("data-valid", valid);
    row.toggleAttribute("data-invalid", Boolean(error));
    hint.setAttribute("role", error ? "alert" : "status");
    check.hidden = !valid;
    replace.setAttribute("aria-invalid", String(Boolean(error)));
    hint.title = valid ? description : "";
    const progress = book ? "读取中" : "校验中";
    const text = error || summary || (loading ? progress : "");
    hint.hidden = !text;
    if (message.textContent !== text) {
      message.textContent = text;
      if (error && row.isConnected && !row.hidden) {
        hint.scrollIntoView({ block: "nearest" });
      }
    }
  }
  return { row, replace, sync, helpSlot };
}
