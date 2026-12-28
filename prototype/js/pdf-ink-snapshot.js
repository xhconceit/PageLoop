export function inkBounds(area, width, height) {
  if (!area) {
    return new DOMRect(0, 0, width, height);
  }
  return new DOMRect(
    (width * area.left) / 10000,
    (height * area.top) / 10000,
    (width * (area.right - area.left)) / 10000,
    (height * (area.bottom - area.top)) / 10000,
  );
}

function paintStroke(context, stroke) {
  context.save();
  context.translate(stroke.x, stroke.y);
  if (stroke.clip) {
    const clip = stroke.clip;
    context.beginPath();
    context.rect(clip.left, clip.top, clip.width, clip.height);
    context.clip();
  }
  context.globalAlpha = stroke.opacity;
  if (stroke.text) {
    context.fillStyle = stroke.ink;
    context.font = `${stroke.size}px ${stroke.family}`;
    context.fillText(stroke.text, 0, stroke.baseline, stroke.width);
  } else {
    context.lineWidth = stroke.width;
    context.strokeStyle = stroke.ink;
    if (stroke.pencil) {
      context.setLineDash([1.6, 0.8]);
    }
    context.stroke(new Path2D(stroke.path));
  }
  context.restore();
}

// 截图生成前固定页高、笔迹和纸面颜色，异步加载原页后无需再读取临时工具状态。
export function inkSnapshot(page, width) {
  if (!page?.strokes.length) {
    return null;
  }
  const { height } = page;
  const style = getComputedStyle(document.documentElement);
  const strokes = page.strokes.map((stroke) => {
    const token = stroke.color === "text" ? "--color-fg-paper" : `--color-ink-${stroke.color}`;
    const clip = stroke.clip && inkBounds(stroke.clip, width, height);
    return { ...stroke, clip, ink: style.getPropertyValue(token).trim() };
  });
  return (canvas, area) => {
    const box = inkBounds(area, width, height);
    const context = canvas.getContext("2d");
    context.save();
    // drawClip 可能保留原 PDF 裁切的变换矩阵，这里直接映射到最终画布。
    context.setTransform(canvas.width / box.width, 0, 0, canvas.height / box.height, 0, 0);
    context.translate(-box.left, -box.top);
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const stroke of strokes) {
      paintStroke(context, stroke);
    }
    context.restore();
  };
}
