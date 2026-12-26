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

// 正文节点一直挂载，预览层仅暂存出场页或手势指向的相邻页。
export function bindPageTurns(scroll, buffer, { page, select, preview }, signal) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const tokens = getComputedStyle(document.documentElement);
  const easing = (back) => tokens.getPropertyValue(back ? "--ease-standard" : "--ease-out").trim();
  let animations = [];
  let drag;
  let step = 0;
  let offset = 0;
  let wheel = 0;
  let lastWheel = -Infinity;
  let locked = 0;
  let timer;

  function clearMotion() {
    for (const animation of animations) {
      animation.cancel();
    }
    animations = [];
    for (const item of [scroll, buffer]) {
      item.removeAttribute("data-turning");
      item.style.removeProperty("--_page-offset");
    }
    buffer.hidden = true;
    buffer.removeAttribute("data-outgoing");
    buffer.replaceChildren();
    step = 0;
    offset = 0;
  }

  function cancel() {
    clearMotion();
    drag = null;
    wheel = 0;
    window.clearTimeout(timer);
  }

  function effect() {
    return reduced.matches ? "none" : page().effect;
  }

  function allowed(direction) {
    const { index, total } = page();
    return direction !== 0 && index + direction >= 0 && index + direction < total;
  }

  function place(node, x) {
    node.setAttribute("data-turning", "");
    node.style.setProperty("--_page-offset", `${x}px`);
  }

  function slide(node, from, to, time, back = false) {
    const animation = node.animate(
      [from, to].map((x) => ({ transform: `translate3d(${x}px, 0, 0)` })),
      { duration: time, easing: easing(back), fill: "both" },
    );
    animations.push(animation);
    return animation;
  }

  function turn(direction) {
    cancel();
    if (!allowed(direction)) {
      return;
    }
    if (effect() === "none") {
      select(direction);
      return;
    }
    const view = scroll.querySelector("article").cloneNode(true);
    const heading = view.querySelector("h1");
    heading.replaceWith(
      Object.assign(document.createElement("p"), {
        textContent: heading.textContent,
        className: heading.className,
      }),
    );
    buffer.append(view);
    buffer.hidden = false;
    buffer.setAttribute("data-outgoing", "");
    buffer.scrollTo(scroll.scrollLeft, scroll.scrollTop);
    const distance = scroll.clientWidth * direction;
    const time = Number.parseFloat(tokens.getPropertyValue("--duration-page-turn"));
    select(direction);
    if (effect() === "slide") {
      slide(buffer, 0, -distance, time);
    }
    slide(scroll, distance, 0, time).onfinish = clearMotion;
  }

  function move(dx) {
    if (effect() === "none") {
      return;
    }
    const direction = -Math.sign(dx);
    if (animations.length || direction !== step) {
      clearMotion();
      if (!allowed(direction)) {
        return;
      }
      step = direction;
      buffer.append(preview(step));
      buffer.hidden = false;
      buffer.scrollTo(0, 0);
    }
    if (!step) {
      return;
    }
    const width = scroll.clientWidth;
    offset = -direction * Math.min(Math.abs(dx), width);
    place(buffer, direction * width + offset);
    if (effect() === "slide") {
      place(scroll, offset);
    }
  }

  function settle(direction) {
    if ((direction && !allowed(direction)) || !step || effect() === "none") {
      clearMotion();
      if (allowed(direction)) {
        select(direction);
      }
      return;
    }
    const width = scroll.clientWidth;
    const back = direction === 0;
    const time = back
      ? Math.min(
          Number.parseFloat(tokens.getPropertyValue("--duration-page-return-max")),
          Number.parseFloat(tokens.getPropertyValue("--duration-page-return-min")) +
            Math.abs(offset) * 0.3,
        )
      : Math.max(
          Number.parseFloat(tokens.getPropertyValue("--duration-page-swipe-min")),
          Number.parseFloat(tokens.getPropertyValue("--duration-page-swipe-max")) *
            (1 - Math.abs(offset) / width),
        );
    const target = -direction * width;
    const origin = step * width;
    if (effect() === "slide") {
      slide(scroll, offset, target, time, back);
    }
    slide(buffer, origin + offset, origin + target, time, back).onfinish = () => {
      clearMotion();
      if (!back) {
        select(direction);
      }
    };
  }

  function wheelScale(mode) {
    if (mode === WheelEvent.DOM_DELTA_PAGE) {
      return distanceThreshold;
    }
    return mode === WheelEvent.DOM_DELTA_LINE ? distanceThreshold / 3 : 1;
  }

  function releaseWheel() {
    const direction = Math.abs(wheel) >= distanceThreshold ? -Math.sign(wheel) : 0;
    locked = direction;
    wheel = 0;
    settle(direction);
  }

  scroll.addEventListener(
    "wheel",
    (event) => {
      if (
        drag ||
        event.buttons ||
        !canStart(event, scroll) ||
        Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.5
      ) {
        return;
      }
      if (event.cancelable) {
        event.preventDefault();
      }
      if (event.timeStamp - lastWheel > 180) {
        locked = 0;
        wheel = 0;
      }
      lastWheel = event.timeStamp;
      if (locked === Math.sign(event.deltaX)) {
        return;
      }
      locked = 0;
      wheel -= event.deltaX * wheelScale(event.deltaMode);
      move(wheel);
      window.clearTimeout(timer);
      if (effect() === "none" && Math.abs(wheel) >= distanceThreshold) {
        releaseWheel();
      } else {
        timer = window.setTimeout(releaseWheel, 64);
      }
    },
    { signal, passive: false },
  );

  scroll.addEventListener(
    "pointerdown",
    (event) => {
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        !canStart(event, scroll) ||
        startsOnText(event)
      ) {
        return;
      }
      cancel();
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        samples: [{ dx: 0, time: event.timeStamp }],
      };
      scroll.setPointerCapture(event.pointerId);
    },
    { signal },
  );
  scroll.addEventListener(
    "selectstart",
    (event) => {
      if (drag) {
        event.preventDefault();
      }
    },
    { signal },
  );
  scroll.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId !== drag?.id) {
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = Math.abs(event.clientY - drag.y);
      if (dy >= 12 && dy >= Math.abs(dx)) {
        cancel();
        return;
      }
      if (Math.abs(dx) <= dy * 1.5) {
        return;
      }
      drag.samples = drag.samples.filter((sample) => event.timeStamp - sample.time <= 100);
      drag.samples.push({ dx, time: event.timeStamp });
      move(dx);
    },
    { signal },
  );
  scroll.addEventListener(
    "pointerup",
    (event) => {
      if (event.pointerId !== drag?.id) {
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = Math.abs(event.clientY - drag.y);
      const { samples } = drag;
      drag = null;
      const speed = (dx - samples[0].dx) / Math.max(16, event.timeStamp - samples[0].time);
      const sign = Math.sign(dx);
      const tolerance = Math.min(48, Math.max(16, Math.abs(dx) * 0.12));
      const reversed = samples.some((sample) => sign * (sample.dx - dx) > tolerance);
      const far = Math.abs(dx) >= scroll.clientWidth * 0.4;
      const valid = Math.abs(dx) >= distanceThreshold && Math.abs(dx) > dy * 1.5 && !reversed;
      settle(valid && (far || speed * sign >= 0.55) ? -sign : 0);
    },
    { signal },
  );
  for (const type of ["pointercancel", "lostpointercapture", "contextmenu"]) {
    scroll.addEventListener(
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
  reduced.addEventListener("change", cancel, { signal });
  signal.addEventListener("abort", cancel, { once: true });
  return { turn, cancel };
}
