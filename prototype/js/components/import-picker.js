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
  return { empty, add };
}

// 教材和题库各自保留操作按钮，读取结束时只更新文字和校验状态。
export function createFileRow(kind) {
  const book = kind === "book";
  const row = document.createElement("div");
  row.className = `import-file import-file--${kind}`;
  row.hidden = true;
  const icon = span("import-file__icon", createIcon(book ? "book-open" : "list", { size: "md" }));
  const name = span("import-file__name");
  name.id = `import-${kind}-name`;
  const check = createIcon("circle-check", { size: "xs" });
  const message = span("import-file__message");
  const hint = span("import-caption import-file__hint", check, message);
  hint.id = `import-${kind}-hint`;
  hint.setAttribute("role", "status");
  const replace = button("btn btn--tool btn--sm", `pick-${kind}`, "更换");
  replace.setAttribute("aria-label", book ? "更换教材" : "更换题库");
  replace.setAttribute("aria-describedby", `${name.id} ${hint.id}`);
  const clear = book
    ? button("btn btn--tool btn--circle btn--sm", "clear-book", createIcon("close"))
    : button("btn btn--link btn--sm", "clear-quiz", "移除");
  clear.setAttribute("aria-label", book ? "移除教材文件" : "移除配套题库");
  clear.setAttribute("aria-describedby", name.id);
  clear.title = clear.getAttribute("aria-label");
  row.append(icon, span("import-stack", name, hint), replace, clear);

  function sync(fileName, summary, error, description = "") {
    row.hidden = !fileName;
    name.textContent = fileName;
    name.title = fileName;
    const valid = Boolean(summary) && !error;
    row.toggleAttribute("data-valid", valid);
    row.toggleAttribute("data-invalid", Boolean(error));
    hint.setAttribute("role", error ? "alert" : "status");
    check.hidden = !valid;
    replace.setAttribute("aria-invalid", String(Boolean(error)));
    hint.title = valid ? description : "";
    const text = error || summary || (book ? "正在读取教材…" : "正在核对题库…");
    if (message.textContent !== text) {
      message.textContent = text;
      if (error && row.isConnected && !row.hidden) {
        hint.scrollIntoView({ block: "nearest" });
      }
    }
  }
  return { row, replace, sync };
}
