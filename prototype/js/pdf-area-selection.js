const PAGE_UNITS = 10000;
const STEP = 200;
const INITIAL_AREA = { left: 2000, top: 3000, right: 8000, bottom: 7000 };
const WHOLE_PAGE = { left: 0, top: 0, right: PAGE_UNITS, bottom: PAGE_UNITS };
const ARROWS = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function point(event, bounds) {
  return {
    x: Math.round(((event.clientX - bounds.left) * PAGE_UNITS) / bounds.width),
    y: Math.round(((event.clientY - bounds.top) * PAGE_UNITS) / bounds.height),
  };
}

// 鼠标与键盘共用边界规则。移动只限制位移，缩放只改拖动的边。
function adjust(area, edge, dx, dy) {
  const { left, top, right, bottom } = area;
  if (!edge) {
    const x = clamp(dx, -left, PAGE_UNITS - right);
    const y = clamp(dy, -top, PAGE_UNITS - bottom);
    return { left: left + x, top: top + y, right: right + x, bottom: bottom + y };
  }
  return {
    left: edge.includes("w") ? clamp(left + dx, 0, right - STEP) : left,
    top: edge.includes("n") ? clamp(top + dy, 0, bottom - STEP) : top,
    right: edge.includes("e") ? clamp(right + dx, left + STEP, PAGE_UNITS) : right,
    bottom: edge.includes("s") ? clamp(bottom + dy, top + STEP, PAGE_UNITS) : bottom,
  };
}

function newArea(from, to) {
  const left = clamp(Math.min(from.x, to.x), 0, PAGE_UNITS - STEP);
  const top = clamp(Math.min(from.y, to.y), 0, PAGE_UNITS - STEP);
  return {
    left,
    top,
    right: clamp(Math.max(from.x, to.x), left + STEP, PAGE_UNITS),
    bottom: clamp(Math.max(from.y, to.y), top + STEP, PAGE_UNITS),
  };
}

function areaForKey(event, area) {
  if (event.ctrlKey || event.metaKey) {
    return event.key.toLowerCase() === "a" ? WHOLE_PAGE : null;
  }
  const delta = ARROWS[event.key];
  return delta ? adjust(area ?? INITIAL_AREA, event.shiftKey ? "se" : "", ...delta) : null;
}

export function createAreaSelection({ onChange, onConfirm, onCancel }) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = "pdf-area-overlay";
  element.setAttribute("aria-label", "框选 PDF 区域");
  element.setAttribute(
    "aria-description",
    "方向键移动，Shift 加方向键调整大小，回车确认，Esc 取消选区。",
  );
  const rect = document.createElement("span");
  rect.className = "pdf-area-rect";
  rect.hidden = true;
  for (const edge of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) {
    const handle = document.createElement("span");
    handle.className = "pdf-area-handle";
    handle.dataset.edge = edge;
    rect.append(handle);
  }
  element.append(rect);

  let selecting = false;
  let area = null;
  let drag = null;

  function update(next, reveal = false) {
    if (area === next && !reveal) {
      return;
    }
    area = next;
    element.hidden = !selecting && !area;
    rect.hidden = !area;
    if (area) {
      const width = area.right - area.left;
      const height = area.bottom - area.top;
      rect.toggleAttribute("data-whole", width === PAGE_UNITS && height === PAGE_UNITS);
      rect.style.setProperty("--_left", `${area.left / 100}cqw`);
      rect.style.setProperty("--_top", `${area.top / 100}cqh`);
      rect.style.setProperty("--_width", `${width / 100}cqw`);
      rect.style.setProperty("--_height", `${height / 100}cqh`);
      // 放大阅读时先滚到选区，外层才能测得可见区域并聚焦操作条。
      if (reveal) {
        rect.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
    onChange(area);
  }

  function stopDrag() {
    const active = drag;
    drag = null;
    if (active?.target.hasPointerCapture(active.id)) {
      active.target.releasePointerCapture(active.id);
    }
    return active;
  }

  function clear() {
    stopDrag();
    update(null);
  }

  function setMode(active) {
    if (active !== selecting) {
      stopDrag();
    }
    selecting = active;
    element.toggleAttribute("data-selecting", selecting);
    element.tabIndex = selecting ? 0 : -1;
    element.hidden = !selecting && !area;
  }

  element.addEventListener("pointerdown", (event) => {
    if (drag || event.button !== 0 || !event.isPrimary) {
      return;
    }
    const edge = event.target.dataset.edge;
    if (!selecting && !edge) {
      return;
    }
    if (!selecting) {
      event.preventDefault();
    }
    event.target.setPointerCapture(event.pointerId);
    drag = {
      id: event.pointerId,
      target: event.target,
      from: point(event, element.getBoundingClientRect()),
      original: area,
      create: event.target === element,
      edge,
    };
  });

  function move(event) {
    if (event.pointerId !== drag?.id) {
      return;
    }
    const bounds = element.getBoundingClientRect();
    const to = point(event, bounds);
    const dx = to.x - drag.from.x;
    const dy = to.y - drag.from.y;
    if (!drag.create) {
      update(adjust(drag.original, drag.edge, dx, dy));
    } else if (
      Math.max(Math.abs(dx) * bounds.width, Math.abs(dy) * bounds.height) >=
      5 * PAGE_UNITS
    ) {
      update(newArea(drag.from, to));
    } else if (event.type === "pointerup") {
      update(WHOLE_PAGE);
    }
    if (event.type === "pointerup") {
      stopDrag();
    }
  }

  element.addEventListener("pointermove", move);
  element.addEventListener("pointerup", move);
  // 选区在 pointerup 时已更新。阻止触屏随后在原位置合成点击，误触刚出现的操作条。
  element.addEventListener(
    "touchend",
    (event) => {
      if (event.cancelable) {
        event.preventDefault();
      }
    },
    { passive: false },
  );
  element.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === drag?.id) {
      update(stopDrag().original);
    }
  });

  element.addEventListener("keydown", (event) => {
    if (!selecting || event.defaultPrevented || event.isComposing || event.altKey) {
      return;
    }
    if (event.key === "Escape" && (area || drag)) {
      event.preventDefault();
      clear();
      onCancel();
      return;
    }
    if (drag) {
      return;
    }
    const next = areaForKey(event, area);
    if (next) {
      event.preventDefault();
      update(next, true);
    }
  });

  element.addEventListener("click", (event) => {
    if (selecting && !drag && event.detail === 0) {
      update(area ?? INITIAL_AREA, true);
      onConfirm();
    }
  });

  setMode(false);
  return { element, setMode, clear, focus: () => element.focus({ preventScroll: true }) };
}
