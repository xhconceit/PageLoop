// PDF 保留了印刷时的行尾。以空行、章节标题、列表和句末作为段落边界。
// 段内仍保留原始换行，文字选区、笔记和题库引用继续使用相同的 UTF-16 偏移。
function heading(text: string) {
  return /^(?:第[零〇一二三四五六七八九十百千万两\d]+[章节篇部]|\d+(?:\.\d+)+\s+\S)/u.test(text);
}

function paragraphBreak(previous: string, next: string) {
  return (
    !previous ||
    !next ||
    heading(previous) ||
    heading(next) ||
    /^[（(]\d+[)）]|^\d+[、.]\s|^[-•●]\s/u.test(next) ||
    /[。！？：.!?:][”’"）)]?$/u.test(previous)
  );
}

export function pdfParagraphs(body: string): string[] {
  const lines = body.split("\n");
  const paragraphs: string[] = [];
  let start = 0;
  let previous = "";
  for (const [index, line] of lines.entries()) {
    const next = line.trim();
    if (index && paragraphBreak(previous, next)) {
      paragraphs.push(lines.slice(start, index).join("\n"));
      start = index;
    }
    previous = next;
  }
  paragraphs.push(lines.slice(start).join("\n"));
  return paragraphs;
}

export function pdfParagraphEnds(body: string) {
  let offset = -1;
  return pdfParagraphs(body).map((paragraph) => {
    offset += paragraph.length + 1;
    return offset;
  });
}
