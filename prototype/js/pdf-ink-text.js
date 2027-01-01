import { attachImeEnterGuard } from "./ime.js";

// 输入框按屏幕尺寸排版，保存的基线和宽度使用原稿坐标，截图与缩放共用。
function textStroke(value, position, bounds, brush, size, family) {
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = `${size}px ${family}`;
  const metrics = measure.measureText(value);
  const ascent = Math.max(metrics.actualBoundingBoxAscent, metrics.fontBoundingBoxAscent);
  const descent = Math.max(metrics.actualBoundingBoxDescent, metrics.fontBoundingBoxDescent);
  const scale = Math.min(1, bounds.height / (ascent + descent));
  const width = Math.min(bounds.width, metrics.width * scale);
  const height = (ascent + descent) * scale;
  return {
    text: value,
    color: brush.color,
    opacity: brush.alpha / 100,
    family,
    size: size * scale,
    baseline: ascent * scale,
    x: Math.min(position.x, bounds.right - width),
    y: Math.min(position.y, bounds.bottom - height),
    width,
    height,
  };
}

export function editInkText(layer, point, bounds, brush, onFinish) {
  const view = layer.viewBox.baseVal;
  const style = getComputedStyle(document.documentElement);
  const family = style.getPropertyValue("--font-sans").trim();
  const size = Number.parseFloat(style.getPropertyValue("--text-md")) + (brush.weight - 3) * 2;
  const input = document.createElement("input");
  input.className = "pdf-ink-editor";
  input.setAttribute("aria-label", "文字标注");
  input.placeholder = "输入文字";
  input.enterKeyHint = "done";
  input.autocomplete = "off";
  const left = Math.max(bounds.left, Math.min(point.x, bounds.right - size * 5));
  const top = Math.max(bounds.top, Math.min(point.y, bounds.bottom - size * 1.5));
  input.style.setProperty("--_left", `${(100 * left) / view.width}%`);
  input.style.setProperty("--_top", `${(100 * top) / view.height}%`);
  input.style.setProperty("--_width", `${(100 * (bounds.right - left)) / view.width}%`);
  input.style.setProperty("--_size", `${(size * layer.clientWidth) / view.width}px`);

  function finish(cancel = false, restoreFocus = false) {
    input.removeEventListener("blur", commit);
    const value = input.value.trim();
    input.remove();
    onFinish(
      !cancel && value ? textStroke(value, point, bounds, brush, size, family) : null,
      restoreFocus,
    );
  }

  function commit() {
    finish();
  }

  input.addEventListener("blur", commit);
  const composing = attachImeEnterGuard(input, (event) => {
    event.stopPropagation();
    finish(false, true);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || composing() || event.isComposing || event.keyCode === 229) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    finish(true, true);
  });
  layer.parentElement.append(input);
  input.focus({ preventScroll: true });
  return commit;
}
