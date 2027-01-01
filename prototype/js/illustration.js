import { setFeedbackRole } from "./ui/feedback.js";
import { afterOverlayExit, openModalDialog, requestCloseDialog } from "./dialog.js";
import { createIcon } from "./icons.js";
import { mediaBlob } from "./media.js";
import { drawClip } from "./pdf-page.js";
import { renderParagraph } from "./reading-selection.js";
import { recognizeImage, recognizeMixedClip } from "./recognition.js";

function pictureButton(label, variant, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn btn--${variant}`;
  button.textContent = label;
  if (action) {
    button.addEventListener("click", action);
  }
  return button;
}

// 每次尝试独立取消。切页、关窗或中止后，晚到的结果不能回写到下一条笔记。
function recognitionAction({
  button,
  status,
  read,
  apply,
  signal,
  empty,
  working,
  cancelled,
  failed,
  onState,
}) {
  let current;
  signal.addEventListener("abort", () => current?.abort(), { once: true });
  async function start() {
    if (current) {
      current.abort();
      current = null;
      button.textContent = "重新识别";
      status.textContent = cancelled ?? "已取消识别。";
      onState?.("cancelled");
      return;
    }
    const task = new AbortController();
    current = task;
    button.textContent = "取消识别";
    setFeedbackRole(status);
    status.textContent = working ?? "正在本机识别文字…";
    onState?.("working");
    try {
      const text = await read(task.signal);
      if (task.signal.aborted) {
        return;
      }
      if (text?.trim()) {
        onState?.("done");
        apply(text);
        button.textContent = "识别文字";
      } else {
        status.textContent = empty;
        button.textContent = "重新识别";
        onState?.("empty");
      }
    } catch {
      if (!task.signal.aborted) {
        setFeedbackRole(status, "alert");
        status.textContent = failed ?? "文字识别失败，请重试或返回原图核对。";
        button.textContent = "重新识别";
        onState?.("error");
      }
    } finally {
      if (current === task) {
        current = null;
      }
    }
  }
  button.addEventListener("click", start, { signal });
  return start;
}

async function recognizeBlob(blob, signal) {
  const bitmap = await createImageBitmap(blob);
  try {
    return await recognizeImage(bitmap, signal);
  } finally {
    bitmap.close();
  }
}

function recognitionPanel(blob, dialog) {
  const panel = document.createElement("div");
  panel.className = "illustration-ocr";
  const row = document.createElement("div");
  row.className = "illustration-controls";
  const status = document.createElement("p");
  setFeedbackRole(status);
  status.textContent = "在本机识别简体中文和英文";
  const result = document.createElement("textarea");
  result.className = "textarea";
  result.readOnly = true;
  result.rows = 2;
  result.setAttribute("aria-label", "插图识别结果");
  const select = pictureButton("全选", "link btn--sm", () => result.select());
  const button = pictureButton("识别文字", "secondary btn--sm");
  const pending = new AbortController();
  recognitionAction({
    button,
    status,
    signal: pending.signal,
    read: (signal) => recognizeBlob(blob, signal),
    empty: "未识别到文字，可重试或返回原图查看。",
    apply(text) {
      status.textContent = "识别结果仅供参考，请核对原图。";
      result.value = text;
      row.append(select);
      panel.append(result);
    },
  });
  dialog.addEventListener("close", () => pending.abort(), { once: true });
  row.append(button, status);
  panel.append(row);
  return panel;
}

let pictureDialogId = 0;

function showPicture(trigger, image, blob) {
  const dialog = document.createElement("dialog");
  dialog.id = `picture-dialog-${++pictureDialogId}`;
  dialog.className = "dialog illustration-modal";
  dialog.setAttribute("closedby", "any");
  dialog.setAttribute("aria-label", image.alt);
  const header = document.createElement("div");
  header.className = "illustration-controls";
  const heading = document.createElement("h2");
  heading.textContent = image.alt;
  const close = pictureButton("", "tool btn--circle", () => requestCloseDialog(dialog));
  close.setAttribute("aria-label", "关闭大图");
  close.append(createIcon("close"));
  header.append(heading, close);
  const body = document.createElement("div");
  body.className = "illustration-viewport";
  // 大图可原生拖放，正文缩略图的 draggable=false 只用于避免与选文冲突。
  const enlarged = document.createElement("img");
  enlarged.alt = image.alt;
  enlarged.className = "illustration-large";
  body.append(enlarged);
  const controls = document.createElement("div");
  controls.className = "illustration-controls illustration-zoom";
  let zoom = 100;
  const percent = document.createTextNode("");
  const fitHeight = () => {
    const ratio = enlarged.naturalWidth / enlarged.naturalHeight || 1;
    enlarged.style.setProperty("--_height-fit", `${ratio * zoom}cqh`);
  };
  enlarged.addEventListener("load", fitHeight, { once: true });
  const url = URL.createObjectURL(blob);
  enlarged.src = url;
  const setZoom = (value) => {
    zoom = value;
    enlarged.style.setProperty("--_width", `${zoom}cqw`);
    fitHeight();
    smaller.disabled = zoom === 100;
    larger.disabled = zoom === 400;
    percent.data = String(zoom);
    reset.setAttribute("aria-label", `适应窗口，当前 ${zoom}%`);
  };
  const smaller = pictureButton("缩小", "tool", () => setZoom(zoom - 50));
  const reset = pictureButton("", "link", () => setZoom(100));
  reset.append(percent, "%");
  reset.title = "适应窗口";
  const larger = pictureButton("放大", "tool", () => setZoom(zoom + 50));
  controls.append(smaller, reset, larger);
  setZoom(100);
  dialog.append(header, body, controls, recognitionPanel(blob, dialog));
  dialog.addEventListener(
    "close",
    () => {
      // 快速重开时，旧弹窗延迟派发的 close 不应清掉新关联。
      if (trigger.getAttribute("aria-controls") === dialog.id) {
        trigger.setAttribute("aria-expanded", "false");
        trigger.removeAttribute("aria-controls");
      }
      void afterOverlayExit(dialog, () => {
        URL.revokeObjectURL(url);
        dialog.remove();
      });
    },
    { once: true },
  );
  document.body.append(dialog);
  trigger.setAttribute("aria-controls", dialog.id);
  trigger.setAttribute("aria-expanded", "true");
  openModalDialog(dialog, { trigger, initialFocus: close });
}

async function pictureSource(section, image) {
  if (image.key) {
    return mediaBlob(section, image.key);
  }
  const asset = section.title.includes("1.2 ") ? "routing-2.png" : "routing-1.png";
  const response = await fetch(new URL(`../assets/${asset}`, import.meta.url));
  if (!response.ok) {
    throw new Error("插图加载失败。");
  }
  return response.blob();
}

function createIllustration(section, entry, index) {
  const label = entry.alt || `插图 ${index + 1}`;
  const image = document.createElement("img");
  image.alt = `正在加载 · ${label}`;
  if (entry.width) {
    image.width = entry.width;
  }
  image.draggable = false;
  const wrapper = document.createElement("span");
  wrapper.className = "reading-illustration";
  wrapper.toggleAttribute("data-inline", entry.offset !== undefined);
  wrapper.append(image);
  if (entry.unavailable) {
    image.alt = `无法显示插图 · ${label}`;
    return wrapper;
  }
  pictureSource(section, entry)
    .then(async (blob) => {
      const url = URL.createObjectURL(blob);
      try {
        image.src = url;
        await image.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
      image.alt = label;
      const trigger = pictureButton("", "link illustration-trigger", () =>
        showPicture(trigger, image, blob),
      );
      trigger.setAttribute("aria-label", `查看大图 · ${label}`);
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.setAttribute("aria-expanded", "false");
      trigger.title = "查看大图";
      trigger.append(image);
      wrapper.append(trigger);
    })
    .catch(() => {
      image.removeAttribute("src");
      image.alt = `无法显示插图 · ${label}`;
    });
  return wrapper;
}

const illustratedBook = "707897aac2a04127957fe5afc4ecdb2f69c1d46498780b947105dc1ae8715ca2";
export function appendIllustrations(frag, section, marks, digest) {
  const { paragraphs } = section;
  // 旧版资料仅有已保存的示例图标识，新导入按文档中的图片引用与段落顺序显示。
  const entries =
    section.images ??
    (digest === illustratedBook && section.illustration === "routing"
      ? [{ after: paragraphs.length, alt: `${section.title}示意图` }]
      : []);
  const groups = Map.groupBy(
    entries.map((entry, index) => ({
      after: entry.after,
      offset: entry.offset,
      element: createIllustration(section, entry, index),
    })),
    (image) => image.after,
  );
  for (let i = 0; i <= paragraphs.length; i++) {
    const images = groups.get(i) ?? [];
    if (i) {
      const inline = images.filter((image) => image.offset !== undefined);
      frag.append(renderParagraph(paragraphs[i - 1], i - 1, marks, inline));
    }
    for (const image of images) {
      if (image.offset === undefined) {
        frag.append(image.element);
      }
    }
  }
}

const recognized = new WeakMap();
const SCANNED_OCR_STATES = {
  working: {
    icon: "loader",
    iconSize: "lg",
    iconClass: "scanned-ocr__spinner",
    title: "正在本机识别本页文字…",
    hint: "识别完全在本机完成，可随时取消或切回原版阅读。",
    actionLabel: "取消识别",
    showAction: true,
  },
  cancelled: {
    icon: "scan-text",
    iconSize: "md",
    iconClass: "",
    title: "已取消识别",
    hint: "可随时重新识别本页文字，或切回原版页面查看。",
    actionLabel: "重新识别",
    showAction: true,
  },
  empty: {
    icon: "scan-text",
    iconSize: "md",
    iconClass: "",
    title: "本页未识别到文字",
    hint: "扫描清晰度不足或页面以图表为主，可重试或切回原版查看。",
    actionLabel: "重新识别",
    showAction: true,
  },
  error: {
    icon: "alert-circle",
    iconSize: "md",
    iconClass: "",
    title: "本页文字识别失败",
    hint: "请稍后重试，或切回原版页面核对内容。",
    actionLabel: "重新识别",
    showAction: true,
  },
  done: {
    icon: "scan-text",
    iconSize: "sm",
    iconClass: "",
    title: "本机识别结果仅供参考，可复制文字或记录笔记。",
    hint: "",
    actionLabel: "",
    showAction: false,
  },
  unavailable: {
    icon: "scan-text",
    iconSize: "md",
    iconClass: "",
    title: "本页没有可提取的文字",
    hint: "当前页面不包含可选文本层，可切回原版查看。",
    actionLabel: "",
    showAction: false,
  },
};

class ScannedText extends HTMLElement {
  #pending;
  connectedCallback() {
    const section = this.section;
    const panel = document.createElement("div");
    panel.className = "scanned-ocr";
    const badge = document.createElement("span");
    badge.className = "scanned-ocr__badge";
    badge.setAttribute("aria-hidden", "true");
    const copy = document.createElement("div");
    copy.className = "scanned-ocr__copy";
    const status = document.createElement("p");
    status.className = "scanned-ocr__title";
    setFeedbackRole(status);
    const hint = document.createElement("p");
    hint.className = "scanned-ocr__hint";
    copy.append(status, hint);
    const actions = document.createElement("div");
    actions.className = "scanned-ocr__actions";
    const button = pictureButton("取消识别", "secondary btn--sm btn--pill");
    actions.append(button);
    if (typeof this.onShowPaper === "function") {
      const paperButton = pictureButton("查看原版", "tool btn--sm btn--pill", () =>
        this.onShowPaper(),
      );
      actions.append(paperButton);
    }
    panel.append(badge, copy, actions);
    this.replaceChildren(panel);

    const setState = (stateKey) => {
      const config = SCANNED_OCR_STATES[stateKey];
      panel.dataset.state = stateKey;
      badge.replaceChildren(
        createIcon(config.icon, { size: config.iconSize, className: config.iconClass }),
      );
      status.textContent = config.title;
      hint.textContent = config.hint;
      hint.hidden = !config.hint;
      button.hidden = !config.showAction;
      if (config.showAction) {
        button.textContent = config.actionLabel;
      }
    };

    const appendLines = (text) => {
      for (const line of text.split(/\n+/)) {
        const p = document.createElement("p");
        p.className = "scanned-text";
        p.textContent = line;
        this.append(p);
      }
    };

    if (!section.image) {
      setState("unavailable");
      return;
    }

    if (recognized.has(section)) {
      setState("done");
      appendLines(recognized.get(section));
      return;
    }

    this.#pending = new AbortController();
    const start = recognitionAction({
      button,
      status,
      signal: this.#pending.signal,
      working: SCANNED_OCR_STATES.working.title,
      cancelled: SCANNED_OCR_STATES.cancelled.title,
      empty: SCANNED_OCR_STATES.empty.title,
      failed: SCANNED_OCR_STATES.error.title,
      onState: setState,
      async read(signal) {
        const blob = await mediaBlob(section, section.image);
        signal.throwIfAborted();
        return recognizeBlob(blob, signal);
      },
      apply: (text) => {
        recognized.set(section, text);
        appendLines(text);
      },
    });
    void start();
  }
  disconnectedCallback() {
    this.#pending?.abort();
  }
}
customElements.define("pl-scanned-text", ScannedText);

export function createScannedText(section, onShowPaper) {
  const node = document.createElement("pl-scanned-text");
  node.section = section;
  node.onShowPaper = onShowPaper;
  return node;
}

function clipResult(value, status, onNote) {
  const panel = document.createElement("div");
  panel.className = "clip-result";
  const output = document.createElement("textarea");
  output.className = "textarea";
  output.readOnly = true;
  output.setAttribute("aria-label", "识别结果");
  output.value = value;
  const actions = document.createElement("div");
  actions.className = "note-actions";
  const copy = pictureButton("复制文字", "secondary", async () => {
    try {
      await navigator.clipboard.writeText(value);
      if (output.checkVisibility()) {
        status.textContent = "已复制识别结果。";
      }
    } catch {
      if (output.checkVisibility()) {
        output.select();
        status.textContent = "已全选，请按 ⌘C 或 Ctrl+C 复制。";
      }
    }
  });
  const note = pictureButton("添加想法", "primary", () => {
    panel.remove();
    onNote();
  });
  actions.append(copy, note);
  panel.append(output, actions);
  return panel;
}

export function showClipPreview({ host, section, area, textarea, signal, pageNumber, onEdit }) {
  const frame = document.createElement("span");
  frame.className = "clip-frame";
  frame.setAttribute("role", "img");
  frame.setAttribute("aria-label", `第 ${pageNumber} 页图片摘录`);
  const preview = document.createElement("canvas");
  preview.className = "clip-image";
  frame.append(preview);
  const button = pictureButton("识别文字", "secondary btn--sm");
  button.disabled = true;
  const status = document.createElement("span");
  setFeedbackRole(status);
  status.textContent = "正在加载图片摘录…";
  host.replaceChildren(frame, button, status);
  const positions = [];
  drawClip(preview, section, area, signal, positions)
    .then((text) => {
      if (signal.aborted) {
        return;
      }
      frame.style.setProperty("--_ratio", preview.width / preview.height);
      button.disabled = false;
      status.textContent = "本机识别简体中文和英文，结果将追加到笔记。";
      function appendText(value) {
        textarea.value = [textarea.value, value].filter(Boolean).join("\n");
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        status.textContent = "已追加识别结果，请核对后保存。";
      }
      let previewOnly = Boolean(onEdit);
      const start = recognitionAction({
        button,
        status,
        signal,
        working: "正在本机识别文字…",
        empty: "未识别到文字，可重新框选更清晰的区域。",
        read: async (task) => {
          if (!section.image) {
            return text;
          }
          if (!text) {
            return recognizeImage(preview, task);
          }
          const blob = await mediaBlob(section, section.image);
          return recognizeMixedClip(blob, area, positions, task);
        },
        apply(value) {
          if (!previewOnly) {
            appendText(value);
            return;
          }
          button.hidden = true;
          status.textContent = "识别结果仅供参考，请核对原图。";
          host.append(
            clipResult(value, status, () => {
              previewOnly = false;
              button.hidden = false;
              appendText(value);
              onEdit();
            }),
          );
        },
      });
      if (previewOnly) {
        void start();
      }
    })
    .catch(() => {
      if (!signal.aborted) {
        setFeedbackRole(status, "alert");
        status.textContent = "图片摘录加载失败，请返回原页查看。";
      }
    });
}
