export type Textbook = {
  title: string;
  sections: { title: string; body: string; startLine: number }[];
};

function hasText(line: string): boolean {
  return line.trim() !== "";
}

function trimBlankLines(lines: string[]): string {
  const first = lines.findIndex(hasText);
  if (first === -1) {
    return "";
  }
  const last = lines.findLastIndex(hasText);
  return lines.slice(first, last + 1).join("\n");
}

export function parseTextbook(text: string, fallbackTitle: string): Textbook {
  if (!text.trim()) {
    throw new Error("教材文件为空，请选择包含正文的 TXT 文件。");
  }

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const headings: { title: string; index: number }[] = [];
  for (const [index, line] of lines.entries()) {
    const title = line.trim();
    if (/^\d+(?:\.\d+)+\s+\S/.test(title)) {
      headings.push({ title, index });
    }
  }
  const firstHeading = headings[0];
  if (!firstHeading) {
    throw new Error("未找到带编号的小节标题，请将标题单独写在一行，例如「1.1 默认路由」。");
  }

  const sections = headings.map(({ title, index }, position) => ({
    title,
    body: trimBlankLines(lines.slice(index + 1, headings[position + 1]?.index)),
    startLine: index + 1,
  }));
  const beforeSections = lines.slice(0, firstHeading.index);
  const titleIndex = beforeSections.findIndex(hasText);
  const introIndex = beforeSections.findIndex((line, index) => index > titleIndex && hasText(line));
  if (introIndex >= 0) {
    sections.unshift({
      title: "前言",
      body: trimBlankLines(beforeSections.slice(introIndex)),
      startLine: introIndex + 1,
    });
  }
  return { title: beforeSections[titleIndex]?.trim() || fallbackTitle, sections };
}
