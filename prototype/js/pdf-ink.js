import { inkBounds, inkSnapshot } from "./pdf-ink-snapshot.js";
import { editInkText } from "./pdf-ink-text.js";
import { inkToolbar } from "./pdf-ink-toolbar.js";

const SVG_NS = "http://www.w3.org/2000/svg";
// 用固定的逻辑页宽和纸张原始比例记录笔迹，缩放和调整窗口时由 SVG 等比映射。
const PAGE_WIDTH = 460;

function shapePath(tool, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const origin = `M${from.x} ${from.y}`;
  if (tool === "rect") {
    return `${origin}h${dx}v${dy}h${-dx}Z`;
  }
  if (tool === "ellipse") {
    const arc = `a${Math.abs(dx / 2)} ${Math.abs(dy / 2)} 0 1 1`;
    return `M${from.x} ${from.y + dy / 2}${arc} ${dx} 0${arc} ${-dx} 0`;
  }
  let path = `${origin}L${to.x} ${to.y}`;
  if (tool === "arrow") {
    const length = Math.min(14, Math.hypot(dx, dy) / 2);
    const angle = Math.atan2(dy, dx);
    for (const a of [angle - 0.55, angle + 0.55]) {
      path += `M${to.x} ${to.y}l${-length * Math.cos(a)} ${-length * Math.sin(a)}`;
    }
  }
  return path;
}

function freehand(tool) {
  return tool === "pen" || tool === "marker" || tool === "pencil";
}

function createStroke(brush, origin, clip) {
  const { color, tool, alpha, weight } = brush;
  const pencil = tool === "pencil";
  const marker = tool === "marker";
  return {
    path: `M${origin.x} ${origin.y}l0 0`,
    color,
    clip: clip && { ...clip },
    pencil,
    width: weight * (marker ? 5 : pencil ? 0.7 : 1),
    opacity: (alpha / 100) * (marker ? 0.4 : pencil ? 0.78 : 1),
    x: 0,
    y: 0,
  };
}

function transform(path, stroke) {
  path.setAttribute("transform", `translate(${stroke.x} ${stroke.y})`);
}

function strokePath(stroke) {
  const path = document.createElementNS(SVG_NS, stroke.text ? "text" : "path");
  path.dataset.ink = stroke.color;
  if (stroke.text) {
    path.textContent = stroke.text;
    path.setAttribute("y", String(stroke.baseline));
    path.setAttribute("font-family", stroke.family);
    path.setAttribute("font-size", String(stroke.size));
    path.setAttribute("textLength", String(stroke.width));
    path.setAttribute("lengthAdjust", "spacingAndGlyphs");
  } else {
    path.setAttribute("d", stroke.path);
    path.setAttribute("stroke-width", String(stroke.width));
    if (stroke.pencil) {
      path.setAttribute("stroke-dasharray", "1.6 .8");
    }
  }
  if (stroke.clip) {
    const { left, top, right, bottom } = stroke.clip;
    // 基准是整张纸。用笔迹自身的包围盒裁剪会截掉水平线和竖线。
    path.setAttribute(
      "clip-path",
      `inset(${top / 100}% ${(10000 - right) / 100}% ${(10000 - bottom) / 100}% ${left / 100}%) view-box`,
    );
  }
  path.setAttribute("opacity", String(stroke.opacity));
  transform(path, stroke);
  return path;
}

function draw(layer, page) {
  layer.setAttribute("viewBox", `0 0 ${PAGE_WIDTH} ${page.height}`);
  layer.replaceChildren(...page.strokes.map(strokePath));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pointAt(event, layer, page, bounds) {
  const rect = layer.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * PAGE_WIDTH;
  const y = ((event.clientY - rect.top) / rect.height) * page.height;
  return {
    x: clamp(x, bounds.left, bounds.right),
    y: clamp(y, bounds.top, bounds.bottom),
    outside: x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom,
  };
}

// 只用 Path2D 做几何命中测试，不绘制位图。细线也有可触及的选区。
function strokeAt(drag, point) {
  for (let i = drag.strokes.length - 1; i >= 0; i--) {
    const stroke = drag.strokes[i];
    const x = point.x - stroke.x;
    const y = point.y - stroke.y;
    if (stroke.text) {
      if (x >= 0 && x <= stroke.width && y >= 0 && y <= stroke.height) {
        return i;
      }
      continue;
    }
    drag.hit.lineWidth = stroke.width + drag.padding;
    if (drag.hit.isPointInStroke(drag.outlines[i], x, y)) {
      return i;
    }
  }
  return -1;
}

function moveStroke(drag, point) {
  const { bounds, box, stroke, start, previous } = drag;
  stroke.x = clamp(
    previous.x + point.x - start.x,
    box.left - bounds.x,
    box.right - bounds.x - bounds.width,
  );
  stroke.y = clamp(
    previous.y + point.y - start.y,
    box.top - bounds.y,
    box.bottom - bounds.y - bounds.height,
  );
  transform(drag.path, stroke);
}

function drawStroke(drag, point) {
  const { tool, start, stroke, last } = drag;
  if (freehand(tool)) {
    if (point.x === last.x && point.y === last.y) {
      return;
    }
    const midX = (last.x + point.x) / 2;
    const midY = (last.y + point.y) / 2;
    drag.curve += `Q${last.x} ${last.y} ${midX} ${midY}`;
    stroke.path = `${drag.curve}L${point.x} ${point.y}`;
  } else {
    stroke.path = shapePath(tool, start, point);
  }
  drag.path.setAttribute("d", stroke.path);
}

function startGesture(layer, page, brush, start, box, clip) {
  const tool = brush.tool;
  const strokes = page.strokes.slice();
  const drag = { tool, start, last: start, strokes, box };
  if (tool === "eraser" || tool === "move") {
    drag.padding = (PAGE_WIDTH * 12) / layer.getBoundingClientRect().width;
    drag.hit = document.createElement("canvas").getContext("2d");
    drag.hit.lineCap = "round";
    drag.hit.lineJoin = "round";
    drag.outlines = strokes.map((s) => (s.text ? null : new Path2D(s.path)));
    if (tool === "eraser") {
      return drag;
    }
    const index = strokeAt(drag, start);
    if (index < 0) {
      return null;
    }
    const path = layer.children[index];
    const previous = strokes[index];
    const stroke = { ...previous };
    strokes[index] = stroke;
    return { ...drag, path, stroke, previous, bounds: path.getBBox() };
  }
  const stroke = createStroke(brush, start, clip);
  const path = strokePath(stroke);
  strokes.push(stroke);
  layer.append(path);
  return { ...drag, stroke, path, curve: `M${start.x} ${start.y}` };
}

function eraseStroke(layer, drag, point) {
  const dx = point.x - drag.last.x;
  const dy = point.y - drag.last.y;
  const steps = Math.max(1, Math.ceil((2 * Math.hypot(dx, dy)) / drag.padding));
  for (let i = 1; i <= steps; i++) {
    const index = strokeAt(drag, {
      x: drag.last.x + (dx * i) / steps,
      y: drag.last.y + (dy * i) / steps,
    });
    if (index >= 0) {
      drag.outlines.splice(index, 1);
      drag.strokes.splice(index, 1);
      layer.children[index].remove();
    }
  }
}

function changed(drag, page) {
  if (drag.tool === "eraser") {
    return drag.strokes.length !== page.strokes.length;
  }
  if (drag.tool === "move") {
    return drag.stroke.x !== drag.previous.x || drag.stroke.y !== drag.previous.y;
  }
  return freehand(drag.tool) || drag.path.getTotalLength() > 0;
}

export function createPdfInk({ onDone, onTool, onAction }) {
  // 仅属于当前窗口。复用原件的两份资料有相同 sections，批注仍然相互独立。
  const books = new Map();
  const brush = { tool: "pen", color: "correction", weight: 3, alpha: 100 };
  let active = false;
  let visible = true;
  let layer;
  let page;
  let gesture;
  let area = null;
  let commitText;
  const events = new AbortController();
  const { toolbar, floating, actions, syncBrush, syncHistory } = inkToolbar(
    brush,
    select,
    history,
    { onDone, onAction },
  );

  function cancel() {
    if (!gesture) {
      return;
    }
    const { pointerId } = gesture;
    gesture = null;
    if (layer.hasPointerCapture(pointerId)) {
      layer.releasePointerCapture(pointerId);
    }
    draw(layer, page);
  }

  function select(tool) {
    commitText?.();
    cancel();
    if (tool === "marker") {
      brush.color = "marker";
    } else if (brush.tool === "marker" && brush.color === "marker") {
      brush.color = "correction";
    }
    brush.tool = tool;
    syncBrush();
    syncLayer();
    onTool?.(tool);
  }

  function history(redo) {
    if (!page) {
      return;
    }
    commitText?.();
    cancel();
    const from = redo ? page.future : page.past;
    const to = redo ? page.past : page.future;
    if (from.length > 0) {
      to.push(page.strokes);
      page.strokes = from.pop();
      draw(layer, page);
      syncHistory(page);
    }
  }

  function save(strokes) {
    page.past.push(page.strokes);
    if (page.past.length > 40) {
      page.past.shift();
    }
    page.strokes = strokes;
    page.future.length = 0;
    syncHistory(page);
  }

  function finishText(stroke, restoreFocus) {
    commitText = null;
    if (stroke) {
      layer.append(strokePath(stroke));
      save([...page.strokes, stroke]);
    }
    if (restoreFocus) {
      const text = toolbar.querySelector('button[data-tool="text"]');
      const control = text?.checkVisibility() ? text : toolbar.querySelector(".pdf-ink-more-btn");
      control?.focus({ preventScroll: true });
    }
  }

  function beginStroke(event, origin, box) {
    gesture = startGesture(layer, page, brush, origin, box, area);
    if (!gesture) {
      return;
    }
    gesture.pointerId = event.pointerId;
    layer.setPointerCapture(event.pointerId);
    if (gesture.tool === "eraser") {
      eraseStroke(layer, gesture, origin);
    }
  }

  function start(event) {
    if (
      !active ||
      !visible ||
      gesture ||
      !event.isPrimary ||
      event.button !== 0 ||
      brush.tool === "select"
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (document.querySelector(":popover-open")) {
      return;
    }
    commitText?.();
    const rect = layer.getBoundingClientRect();
    if (!page.strokes.length && !page.future.length) {
      page.height = (PAGE_WIDTH * rect.height) / rect.width;
      draw(layer, page);
    }
    const box = inkBounds(area, PAGE_WIDTH, page.height);
    const origin = pointAt(event, layer, page, box);
    if (origin.outside) {
      return;
    }
    if (brush.tool === "text") {
      commitText = editInkText(layer, origin, box, brush, finishText);
      return;
    }
    beginStroke(event, origin, box);
  }

  function advance(event) {
    if (event.pointerId !== gesture?.pointerId) {
      return;
    }
    const point = pointAt(event, layer, page, gesture.box);
    if (gesture.tool === "move") {
      moveStroke(gesture, point);
    } else if (gesture.tool === "eraser") {
      if (point.x !== gesture.last.x || point.y !== gesture.last.y) {
        eraseStroke(layer, gesture, point);
      }
    } else {
      drawStroke(gesture, point);
    }
    gesture.last = point;
  }

  function finish(event) {
    if (event.pointerId !== gesture?.pointerId) {
      return;
    }
    if (event.type !== "pointerup") {
      cancel();
      return;
    }
    advance(event);
    if (!changed(gesture, page)) {
      cancel();
      return;
    }
    save(gesture.strokes);
    gesture = null;
  }

  function syncLayer() {
    if (!layer) {
      return;
    }
    layer.toggleAttribute("hidden", !visible);
    if (active && visible && brush.tool !== "select") {
      layer.dataset.tool = brush.tool;
    } else {
      delete layer.dataset.tool;
    }
  }

  function notedPages(generation, materialId) {
    const pages = books.get(JSON.stringify([generation, materialId]));
    const result = [];
    for (const [sectionIndex, sheet] of pages ?? []) {
      if (sheet.strokes.length) {
        result.push({ sectionIndex, strokeCount: sheet.strokes.length });
      }
    }
    return result.sort((a, b) => a.sectionIndex - b.sectionIndex);
  }

  function attach(sheet, generation, materialId, index, preview = false) {
    const key = JSON.stringify([generation, materialId]);
    const pages = books.get(key) ?? new Map();
    const saved = pages.get(index);
    if (!preview && saved === page && layer?.parentElement === sheet) {
      syncLayer();
      return;
    }
    if (preview && (!visible || !saved?.strokes.length)) {
      return;
    }
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.classList.add("pdf-ink-layer");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("preserveAspectRatio", "none");
    sheet.querySelector(".pdf-ink-layer")?.remove();
    sheet.append(svg);
    if (preview) {
      draw(svg, saved);
      return;
    }
    commitText?.();
    cancel();
    layer?.remove();
    layer = svg;
    page = saved ?? { height: PAGE_WIDTH, strokes: [], past: [], future: [] };
    pages.set(index, page);
    books.set(key, pages);
    layer.addEventListener("pointerdown", start);
    layer.addEventListener("pointermove", advance);
    layer.addEventListener("pointerup", finish);
    layer.addEventListener("pointercancel", finish);
    layer.addEventListener("lostpointercapture", finish);
    draw(layer, page);
    syncLayer();
    syncHistory(page);
  }

  function setActive(next) {
    if (active === next) {
      return;
    }
    commitText?.();
    cancel();
    active = next;
    if (!active) {
      toolbar.querySelector(":popover-open")?.hidePopover();
    }
    syncLayer();
  }

  function setVisible(next) {
    if (visible !== next) {
      commitText?.();
      cancel();
      visible = next;
      syncLayer();
    }
  }

  function setArea(next) {
    area = next;
  }

  function snapshot() {
    commitText?.();
    return inkSnapshot(page, PAGE_WIDTH);
  }

  function shortcut(event) {
    if (!active || event.defaultPrevented || event.isComposing || event.altKey) {
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || !["z", "y"].includes(event.key.toLowerCase())) {
      return;
    }
    if (
      event.target.closest("input, textarea, [contenteditable]") ||
      document.querySelector("dialog[open], :popover-open")
    ) {
      return;
    }
    event.preventDefault();
    history(event.shiftKey || event.key.toLowerCase() === "y");
  }
  document.addEventListener("keydown", shortcut, { signal: events.signal });

  function destroy() {
    setActive(false);
    events.abort();
    layer?.remove();
    books.clear();
  }

  return {
    toolbar,
    floating,
    actions,
    attach,
    notedPages,
    setActive,
    setVisible,
    select,
    getTool: () => brush.tool,
    setArea,
    snapshot,
    destroy,
  };
}
