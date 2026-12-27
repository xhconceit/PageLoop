// 用视口中部的一个文字位置跟随重排。Range 仅在当前正文有效，存储仍使用滚动比例。
function centerLine(scroll, article) {
  const bounds = scroll.getBoundingClientRect();
  const caret = document.caretPositionFromPoint(
    bounds.left + bounds.width / 2,
    bounds.top + bounds.height / 2,
  );
  if (!(caret?.offsetNode instanceof Text) || !article.contains(caret.offsetNode)) {
    return null;
  }
  const range = document.createRange();
  range.setStart(caret.offsetNode, caret.offset);
  range.collapse(true);
  const line = range.getClientRects()[0];
  return line ? { range, offset: (line.top - bounds.top) / bounds.height } : null;
}

export function readingPosition(scroll, article) {
  let anchor = null;
  let top = 0;
  let applied = 0;

  function capture() {
    applied = scroll.scrollTop;
    top = applied;
    anchor = top && !article.dataset.mode ? centerLine(scroll, article) : null;
  }

  function moved() {
    if (article.dataset.mode) {
      return true;
    }
    // 加宽到只剩一屏时，浏览器会自行夹紧滚动量。保留原锚点供恢复双栏时使用。
    if (applied === scroll.scrollTop || applied > scroll.scrollHeight - scroll.clientHeight) {
      return false;
    }
    capture();
    return true;
  }

  function align() {
    if (article.dataset.mode || !scroll.clientHeight) {
      return;
    }
    const line = anchor?.range.getClientRects()[0];
    if (line) {
      const bounds = scroll.getBoundingClientRect();
      scroll.scrollTop += line.top - bounds.top - bounds.height * anchor.offset;
    } else {
      scroll.scrollTop = top;
    }
    applied = scroll.scrollTop;
  }

  return { capture, moved, align };
}
