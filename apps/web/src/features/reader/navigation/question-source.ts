import type { TextRange } from "../../../data/state/text-marks";

type QuestionSource = { range: TextRange; notice?: never } | { range: null; notice: string };

// PDF 文字层可能在换行时插入空白。匹配时忽略空白，再映射回正文的 UTF-16 位置。
export function questionSource(body: string, quote?: string): QuestionSource {
  const target = quote?.replace(/\s/g, "");
  if (!target) {
    return { range: null, notice: "本题未提供原文摘录。" };
  }
  const text = body.replace(/\s/g, "");
  const start = text.indexOf(target);
  if (start < 0) {
    return { range: null, notice: "未找到摘录。" };
  }
  if (text.indexOf(target, start + 1) >= 0) {
    return { range: null, notice: "摘录出现多次。" };
  }
  let first = 0;
  let index = 0;
  for (const match of body.matchAll(/\S/g)) {
    if (index === start) {
      first = match.index;
    }
    index += 1;
    if (index === start + target.length) {
      return { range: { start: first, end: match.index + 1 } };
    }
  }
  return { range: null, notice: "未找到摘录。" };
}
