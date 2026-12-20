import type { PageSlide } from "../pdf/use-page-slide";

export type Page = {
  index: number;
  total: number;
  selectSection: (index: number) => void;
  slide: PageSlide | null;
};

export const turnDistance = 56;

export function turnPage({ index, total, selectSection, slide }: Page, step: number) {
  const next = index + step;
  if (!step || next < 0 || next >= total) {
    slide?.cancel();
  } else if (slide) {
    slide.settle(step, () => selectSection(next));
  } else {
    selectSection(next);
  }
}

type Sample = { x: number; time: number };

// 慢拖看松手位置，快速轻扫看最后一小段的速度。往回拉时允许收回即将翻过的书页。
function destination(x: number, width: number, time: number, samples: Sample[]) {
  const step = Math.sign(x);
  if (Math.abs(x) < turnDistance) {
    return 0;
  }
  const farEnough = Math.abs(x) >= width * 0.4;
  const first = samples[0];
  const last = samples.at(-1);
  // WebKit 忙时抬指通知会晚到，速度和方向只取最后一段移动。停住再松手只看位置。
  if (!first || !last || time - last.time > 120) {
    return farEnough ? step : 0;
  }
  // 即使整个动作不到 100ms，也要区分先向前甩再向回收与一直向前甩。
  const tolerance = Math.min(48, Math.max(16, Math.abs(x) * 0.12));
  if (samples.some((sample) => step * (sample.x - x) > tolerance)) {
    return 0;
  }
  const speed = (step * (x - first.x)) / Math.max(16, last.time - first.time);
  return farEnough || speed >= 0.55 ? step : 0;
}

export function startPageDrag(host: HTMLElement, currentPage: () => Page, started: number) {
  const origin = currentPage();
  const index = origin.index + (origin.slide?.expedite() ?? 0);
  const width = host.clientWidth;
  const initial = origin.slide?.grab() ?? 0;
  const samples: Sample[] = [{ x: initial, time: started }];
  let x = initial;
  let step: number | undefined;
  let frame = 0;

  function draw() {
    frame = 0;
    const page = currentPage();
    // 快速连续操作时先接收新手势，等上一张落稳即接着移动。主动跳到别页会使手势失效。
    if (page.index !== index) {
      if (page.index === origin.index && page.slide?.expedite()) {
        frame = requestAnimationFrame(draw);
      }
      return;
    }
    page.slide?.move(-x);
    if (step !== undefined) {
      turnPage(page, step);
    }
  }

  function move(distance: number, time: number) {
    const position = initial + distance;
    x = width ? Math.max(-width, Math.min(width, position)) : position;
    while (samples[0] && time - samples[0].time > 100) {
      samples.shift();
    }
    samples.push({ x, time });
    if (!frame) {
      draw();
    }
  }

  function release(time: number) {
    step = Math.abs(x - initial) < turnDistance ? 0 : destination(x, width, time, samples);
    if (!frame) {
      draw();
    }
  }

  function cancel() {
    cancelAnimationFrame(frame);
    const page = currentPage();
    if (page.index === index && step === undefined) {
      page.slide?.cancel();
    }
  }

  return { move, release, cancel };
}
