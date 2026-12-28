const distanceThreshold = 56;

function startsOnText(event) {
  const line = event.target.closest("p,h1,span,mark,u");
  if (!line || event.pointerType === "touch") {
    return false;
  }
  const range = document.createRange();
  range.selectNodeContents(line);
  return [...range.getClientRects()].some(
    (rect) =>
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom,
  );
}

function canStart(event, scroll) {
  return (
    !event.defaultPrevented &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.altKey &&
    !event.ctrlKey &&
    scroll.hasAttribute("data-turn-enabled") &&
    scroll.scrollWidth <= scroll.clientWidth + 1 &&
    !event.target.closest("button,input,select,textarea,a,[contenteditable]") &&
    window.getSelection()?.isCollapsed !== false
  );
}

export function bindPager(button, turn, signal) {
  let timer;
  let suppress = false;
  function stop() {
    window.clearTimeout(timer);
    timer = null;
  }
  function cancel() {
    if (timer) {
      suppress = true;
    }
    stop();
  }
  function repeat() {
    suppress = true;
    if (!button.disabled && button.checkVisibility()) {
      turn();
    }
    if (!button.disabled && button.checkVisibility()) {
      timer = window.setTimeout(repeat, 160);
    } else {
      stop();
    }
  }
  button.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || !event.isPrimary) {
        return;
      }
      stop();
      suppress = false;
      timer = window.setTimeout(repeat, 450);
    },
    { signal },
  );
  button.addEventListener("pointerup", stop, { signal });
  button.addEventListener(
    "pointermove",
    (event) => {
      if (!timer) {
        return;
      }
      const rect = button.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX >= rect.right ||
        event.clientY < rect.top ||
        event.clientY >= rect.bottom
      ) {
        cancel();
      }
    },
    { signal },
  );
  for (const type of ["pointerleave", "pointercancel", "lostpointercapture", "blur"]) {
    button.addEventListener(type, cancel, { signal });
  }
  button.addEventListener(
    "contextmenu",
    (event) => {
      if (timer) {
        event.preventDefault();
      }
    },
    { signal },
  );
  window.addEventListener("blur", cancel, { signal });
  document.addEventListener("visibilitychange", cancel, { signal });
  signal.addEventListener("abort", cancel, { once: true });
  button.addEventListener(
    "click",
    (event) => {
      if (!suppress || event.detail === 0) {
        turn();
      }
      suppress = false;
    },
    { signal },
  );
  return cancel;
}

// 原生 scroll-snap 三槽水平翻页轨道：触控板双指与触屏横滑直走 Chrome 合成器，
// 双指不抬起绝不提前吸附翻页，相邻页预绘制就绪，手势全程零 JS 阻塞。
export function bindPageTurns(
  viewport,
  scroll,
  prevBuffer,
  nextBuffer,
  { page, select, preview },
  signal,
) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const commitRatio = 0.32;
  const swipeSpeed = 0.55;
  const axisSlop = 8;

  let drag = null;
  let pendingDir = 0;
  let prevKey = "";
  let nextKey = "";
  let isTrack = false;

  function effect() {
    return reduced.matches ? "none" : page().effect;
  }

  function allowed(direction) {
    const { index, total } = page();
    return direction !== 0 && index + direction >= 0 && index + direction < total;
  }

  function restSlot() {
    return prevBuffer.hidden ? 0 : 1;
  }

  function releaseDragCapture(active) {
    if (active && viewport.hasPointerCapture(active.id)) {
      viewport.releasePointerCapture(active.id);
    }
  }

  function jumpToSlot(slot) {
    const width = viewport.clientWidth;
    if (!width) {
      return;
    }
    viewport.dataset.turnJumping = "";
    viewport.scrollLeft = slot * width;
    // 强制在当前帧应用 scrollLeft 后再恢复 scroll-snap，避免触发额外回弹动画。
    void viewport.offsetWidth;
    delete viewport.dataset.turnJumping;
  }

  function renderSlot(buffer, step, key, cachedKey) {
    if (!allowed(step)) {
      buffer.hidden = true;
      if (cachedKey) {
        buffer.replaceChildren();
      }
      return "";
    }
    buffer.hidden = false;
    if (cachedKey !== key) {
      buffer.replaceChildren(preview(step));
      buffer.scrollTo(0, 0);
    }
    return key;
  }

  function sync() {
    const info = page();
    const eff = effect();
    const shouldTrack =
      scroll.hasAttribute("data-turn-enabled") && eff !== "none" && info.total > 1;
    pendingDir = 0;
    if (!shouldTrack) {
      if (isTrack) {
        isTrack = false;
        delete viewport.dataset.turnTrack;
        delete viewport.dataset.turnDragging;
        delete viewport.dataset.turnJumping;
        prevBuffer.hidden = true;
        nextBuffer.hidden = true;
        prevBuffer.replaceChildren();
        nextBuffer.replaceChildren();
        prevKey = "";
        nextKey = "";
        viewport.scrollLeft = 0;
      }
      return;
    }
    isTrack = true;
    viewport.dataset.turnTrack = eff;
    const base = `${info.materialId ?? ""}:${info.mode ?? ""}:${info.zoom ?? ""}:${info.night ? 1 : 0}`;
    prevKey = renderSlot(prevBuffer, -1, `${base}:${info.index - 1}`, prevKey);
    nextKey = renderSlot(nextBuffer, 1, `${base}:${info.index + 1}`, nextKey);
    if (!drag?.axis) {
      jumpToSlot(restSlot());
    }
  }

  function realign() {
    if (!isTrack || drag?.axis) {
      return;
    }
    jumpToSlot(restSlot());
  }

  function cancel() {
    const active = drag;
    drag = null;
    releaseDragCapture(active);
    delete viewport.dataset.turnDragging;
    pendingDir = 0;
    if (isTrack) {
      jumpToSlot(restSlot());
    }
  }

  function commitFromScroll() {
    if (!isTrack || drag?.axis) {
      return;
    }
    delete viewport.dataset.turnDragging;
    const width = viewport.clientWidth;
    if (!width) {
      return;
    }
    const rest = restSlot();
    const slot = Math.round(viewport.scrollLeft / width);
    const delta = slot - rest;
    pendingDir = 0;
    if (delta !== 0 && allowed(delta)) {
      select(delta);
    } else if (Math.abs(viewport.scrollLeft - rest * width) > 1) {
      jumpToSlot(rest);
    }
  }

  function turn(direction) {
    if (!allowed(direction)) {
      return;
    }
    if (!isTrack || effect() === "none") {
      select(direction);
      return;
    }
    if (drag) {
      cancel();
    }
    if (pendingDir !== 0) {
      select(pendingDir);
      pendingDir = 0;
    }
    const width = viewport.clientWidth;
    if (!width || !allowed(direction)) {
      if (allowed(direction)) {
        select(direction);
      }
      return;
    }
    pendingDir = direction;
    viewport.scrollTo({
      left: (restSlot() + direction) * width,
      behavior: "smooth",
    });
  }

  function computeSpeed(samples) {
    if (samples.length < 2) {
      return 0;
    }
    const first = samples[0];
    const last = samples.at(-1);
    return (last.dx - first.dx) / Math.max(16, last.time - first.time);
  }

  function decideDirection(dx, samples) {
    const width = viewport.clientWidth || 1;
    const sign = Math.sign(dx);
    if (!sign) {
      return 0;
    }
    const speed = computeSpeed(samples);
    const far = Math.abs(dx) >= width * commitRatio && speed * sign > -0.3;
    const flick = Math.abs(dx) >= distanceThreshold && speed * sign >= swipeSpeed;
    const dir = far || flick ? -sign : 0;
    return allowed(dir) ? dir : 0;
  }

  viewport.addEventListener("scrollend", commitFromScroll, { signal });

  // 仅桌面鼠标在空白处按下时启用拖拽翻页；触控板双指与触屏全部交由原生 scroll-snap 合成器。
  viewport.addEventListener(
    "pointerdown",
    (event) => {
      if (
        !isTrack ||
        event.pointerType !== "mouse" ||
        !event.isPrimary ||
        event.button !== 0 ||
        !canStart(event, scroll) ||
        startsOnText(event)
      ) {
        return;
      }
      if (pendingDir !== 0) {
        commitFromScroll();
      }
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        startScroll: viewport.scrollLeft,
        axis: null,
        samples: [{ dx: 0, time: event.timeStamp }],
      };
    },
    { signal },
  );
  viewport.addEventListener(
    "selectstart",
    (event) => {
      if (drag?.axis === "x") {
        event.preventDefault();
      }
    },
    { signal },
  );
  viewport.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId !== drag?.id) {
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.axis) {
        if (Math.hypot(dx, dy) < axisSlop) {
          return;
        }
        if (Math.abs(dx) >= Math.abs(dy) * 1.2) {
          drag.axis = "x";
          viewport.dataset.turnDragging = "";
          viewport.setPointerCapture(event.pointerId);
        } else {
          drag = null;
          return;
        }
      }
      drag.samples = drag.samples.filter((sample) => event.timeStamp - sample.time <= 100);
      drag.samples.push({ dx, time: event.timeStamp });
      viewport.scrollLeft = drag.startScroll - dx;
    },
    { signal },
  );
  viewport.addEventListener(
    "pointerup",
    (event) => {
      if (event.pointerId !== drag?.id) {
        return;
      }
      const active = drag;
      drag = null;
      releaseDragCapture(active);
      if (active.axis !== "x") {
        return;
      }
      const dx = event.clientX - active.x;
      active.samples = active.samples.filter((sample) => event.timeStamp - sample.time <= 100);
      active.samples.push({ dx, time: event.timeStamp });
      const dir = decideDirection(dx, active.samples);
      const width = viewport.clientWidth;
      const target = (restSlot() + dir) * width;
      if (Math.abs(viewport.scrollLeft - target) <= 2) {
        delete viewport.dataset.turnDragging;
        if (dir !== 0) {
          select(dir);
        } else {
          jumpToSlot(restSlot());
        }
        return;
      }
      pendingDir = dir;
      viewport.scrollTo({ left: target, behavior: "smooth" });
    },
    { signal },
  );
  for (const type of ["pointercancel", "lostpointercapture", "contextmenu"]) {
    viewport.addEventListener(
      type,
      () => {
        if (drag) {
          cancel();
        }
      },
      { signal },
    );
  }
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && drag) {
        cancel();
      }
    },
    { signal },
  );
  window.addEventListener("blur", cancel, { signal });
  document.addEventListener("visibilitychange", cancel, { signal });
  reduced.addEventListener("change", sync, { signal });
  signal.addEventListener("abort", cancel, { once: true });
  return { turn, sync, realign, cancel };
}
