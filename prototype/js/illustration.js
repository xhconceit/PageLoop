import { openModalDialog, requestCloseDialog } from "./dialog.js";
import { createIcon } from "./icons.js";
import { paintRoutingClip } from "./reading-routing.js";

// 使用示例 EPUB 中两张原图在正式版识别的文字，保留误识别供核对。
const pictures = [
  {
    label: "默认路由示意图",
    text: "1.1 默认路由\n\n当目的地址没有\n\n抑配到更具体的路\n\n时，\n\n路\n\nfor 1 LAE\n\n转发。",
  },
  {
    label: "最长前缀匹配示意图",
    text: "1.2 最长前缀匹配\n当目的地址同时匹配多条路由时，路由器优先选择前级最长的那一条。",
  },
];

function pictureButton(label, variant, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn btn--${variant}`;
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}

function recognitionPanel(text, dialog) {
  const panel = document.createElement("div");
  panel.className = "illustration-ocr";
  const row = document.createElement("div");
  row.className = "illustration-controls";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.textContent = "在本机识别简体中文和英文";
  const result = document.createElement("textarea");
  result.className = "textarea";
  result.readOnly = true;
  result.rows = 2;
  result.setAttribute("aria-label", "插图识别结果");
  const select = pictureButton("全选", "link btn--sm", () => result.select());
  let timer;
  const recognize = pictureButton("识别文字", "secondary btn--sm", () => {
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
      recognize.textContent = "识别文字";
      status.textContent = "已取消识别。";
      return;
    }
    recognize.textContent = "取消识别";
    status.textContent = "正在本机识别文字…";
    timer = window.setTimeout(() => {
      timer = null;
      recognize.textContent = "识别文字";
      status.textContent = "识别结果仅供参考，请核对原图。";
      result.value = text;
      row.append(select);
      panel.append(result);
    }, 850);
  });
  dialog.addEventListener("close", () => window.clearTimeout(timer), { once: true });
  row.append(recognize, status);
  panel.append(row);
  return panel;
}

let pictureDialogId = 0;

function showPicture(trigger, image, text) {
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
  enlarged.src = image.src;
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
  dialog.append(header, body, controls, recognitionPanel(text, dialog));
  dialog.addEventListener(
    "close",
    () => {
      // 快速重开时，旧弹窗延迟派发的 close 不应清掉新关联。
      if (trigger.getAttribute("aria-controls") === dialog.id) {
        trigger.setAttribute("aria-expanded", "false");
        trigger.removeAttribute("aria-controls");
      }
      dialog.remove();
    },
    { once: true },
  );
  document.body.append(dialog);
  trigger.setAttribute("aria-controls", dialog.id);
  trigger.setAttribute("aria-expanded", "true");
  openModalDialog(dialog, { trigger, initialFocus: close });
}

export function createIllustration(section) {
  if (section.illustration !== "routing") {
    return null;
  }
  const index = section.title.includes("1.2 ") ? 1 : 0;
  const { label, text } = pictures[index];
  const image = document.createElement("img");
  image.alt = `正在加载 · ${label}`;
  image.draggable = false;
  const wrapper = document.createElement("span");
  wrapper.className = "reading-illustration";
  wrapper.append(image);
  // 替代文字不会改变正文选区对应的文本偏移。仅在图片可用时提供放大入口。
  image.addEventListener(
    "load",
    () => {
      image.alt = label;
      const trigger = pictureButton("", "link illustration-trigger", () =>
        showPicture(trigger, image, text),
      );
      trigger.setAttribute("aria-label", `查看大图 · ${label}`);
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.setAttribute("aria-expanded", "false");
      trigger.title = "查看大图";
      trigger.append(image);
      wrapper.append(trigger);
    },
    { once: true },
  );
  image.addEventListener(
    "error",
    () => {
      image.removeAttribute("src");
      image.alt = `无法显示插图 · ${label}`;
    },
    { once: true },
  );
  image.src = `./assets/routing-${index + 1}.png`;
  return wrapper;
}

// 每条文字附带归一化的行框，模拟识别时只取与摘录相交的字。
function clipText(lines, area) {
  return lines
    .flatMap(({ left, top, right, bottom, text }) => {
      if (area.bottom <= top || area.top >= bottom) {
        return [];
      }
      const offset = (x) => Math.max(0, ((x - left) * text.length) / (right - left));
      return [text.slice(Math.floor(offset(area.left)), Math.ceil(offset(area.right)))];
    })
    .filter(Boolean)
    .join("\n");
}

function pagePreview(section) {
  // 内置演示 PDF 由文本排版，按当前页面字体绘制离线摘录。
  const sheet = document.querySelector(".pdf-page-sheet");
  const style = getComputedStyle(sheet || document.body);
  const canvas = document.createElement("canvas");
  canvas.width = sheet?.clientWidth || document.documentElement.clientWidth;
  canvas.height = sheet?.scrollHeight || Math.round(canvas.width * 0.7);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = style.getPropertyValue("--color-bg-canvas");
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = style.getPropertyValue("--color-fg-primary");
  const padding = parseFloat(style.getPropertyValue("--space-6"));
  let y = padding;
  const lines = [];
  for (const [i, text] of [section.title, ...section.paragraphs].entries()) {
    const node = i ? sheet?.querySelector("p") : sheet?.querySelector("h1");
    const font = node ? getComputedStyle(node) : style;
    ctx.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
    ctx.textBaseline = "top";
    const height = parseFloat(font.lineHeight) || parseFloat(font.fontSize);
    function draw(value) {
      ctx.fillText(value, padding, y);
      lines.push({
        text: value,
        left: (padding / canvas.width) * 10000,
        right: ((padding + ctx.measureText(value).width) / canvas.width) * 10000,
        top: (y / canvas.height) * 10000,
        bottom: ((y + height) / canvas.height) * 10000,
      });
      y += height;
    }
    let line = "";
    for (const char of text) {
      if (ctx.measureText(line + char).width > canvas.width - 2 * padding) {
        draw(line);
        line = "";
      }
      line += char;
    }
    draw(line);
    y += height / 2;
  }
  return { source: canvas, lines };
}

// 列表和笔记编辑器的摘录预览同用 800px 长边上限，与阅读缩放相互独立。
export async function drawClip(canvas, section, area, signal) {
  signal?.throwIfAborted();
  if (section.illustration === "routing") {
    const text = await paintRoutingClip(canvas, section, area, signal);
    const title = section.title.replace(/^第 \d+ 页 · /, "");
    const lines = [
      { left: 670, top: 1100, right: 670 + title.length * 358, bottom: 1880, text: title },
      { left: 670, top: 2550, right: 8420, bottom: 3060, text: section.paragraphs.at(-1) },
    ];
    return text ?? clipText(lines, area);
  }
  const { source, lines } = pagePreview(section);
  const width = ((area.right - area.left) * source.width) / 10000;
  const height = ((area.bottom - area.top) * source.height) / 10000;
  const scale = Math.min(2, 800 / Math.max(width, height));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext("2d");
  context.scale(scale, scale);
  context.drawImage(
    source,
    (-area.left * source.width) / 10000,
    (-area.top * source.height) / 10000,
  );
  return clipText(lines, area);
}

export function showClipPreview(host, section, area, textarea, signal) {
  const frame = document.createElement("span");
  frame.className = "clip-frame";
  frame.setAttribute("role", "img");
  frame.setAttribute("aria-label", `第 ${section.lineNumber} 页图片摘录`);
  const preview = document.createElement("canvas");
  preview.className = "clip-image";
  frame.append(preview);
  const recognize = document.createElement("button");
  recognize.type = "button";
  recognize.className = "btn btn--secondary btn--sm";
  recognize.textContent = "识别文字";
  recognize.disabled = true;
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  status.textContent = "本机识别简体中文和英文，结果将追加到笔记。";
  host.replaceChildren(frame, recognize, status);

  drawClip(preview, section, area, signal)
    .then((result) => {
      if (signal.aborted) {
        return;
      }
      frame.style.setProperty("--_ratio", preview.width / preview.height);
      recognize.disabled = false;
      let task;
      const cancel = () => {
        clearTimeout(task);
        task = null;
        recognize.textContent = "识别文字";
        status.textContent = "已取消识别。";
      };
      signal.addEventListener("abort", cancel, { once: true });
      recognize.addEventListener(
        "click",
        () => {
          if (task) {
            return cancel();
          }
          recognize.textContent = "取消识别";
          status.textContent = "正在识别，关闭或保存会取消识别。";
          task = setTimeout(() => {
            task = null;
            recognize.textContent = "识别文字";
            if (!result) {
              status.textContent = "未识别到文字，可重新框选更清晰的区域。";
              return;
            }
            textarea.value = [textarea.value, result].filter(Boolean).join("\n");
            textarea.dispatchEvent(new Event("input", { bubbles: true }));
            status.textContent = "已追加识别结果，请核对后保存。";
          }, 800);
        },
        { signal },
      );
    })
    .catch(() => {
      if (signal.aborted) {
        return;
      }
      status.textContent = "图片摘录加载失败，请返回原页查看。";
    });
}
