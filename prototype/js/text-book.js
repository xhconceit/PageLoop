import { isTextbookHeading } from "./library-data.js";

export function parseTextbookText(rawText, fallbackTitle) {
  const lines = rawText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => line.trim());
  if (lines.length === 0) {
    return null;
  }
  // 与正式版一致，只有首个编号小节之前的首个非空行才是书名。
  // 无编号的纯文本整篇作为正文，保留首行和正文里的数字列表。
  const firstHeading = lines.findIndex(({ line }) => isTextbookHeading(line));
  const title = firstHeading > 0 ? lines[0].line.trim() : fallbackTitle || "未命名教材";
  const introTitle = firstHeading < 0 ? "正文" : "前言";
  const sections = [];
  for (let i = firstHeading > 0 ? 1 : 0; i < lines.length; i += 1) {
    const { line, number } = lines[i];
    const heading = isTextbookHeading(line);
    if (heading || !sections.length) {
      sections.push({
        id: `sec-${sections.length + 1}`,
        title: heading ? line.trim() : introTitle,
        paragraphs: [],
        lineNumber: number,
        lines: [],
      });
    }
    if (!heading) {
      const current = sections.at(-1);
      current.paragraphs.push(line);
      current.lines.push(number);
    }
  }
  return { title, sections };
}
