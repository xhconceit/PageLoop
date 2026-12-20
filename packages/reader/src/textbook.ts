// 插图锚定在正文的 UTF-16 间隙，不占用字符。source 为包内路径或内联的静态 SVG。
export type BookImage = { offset: number; source: string | Blob; alt: string; inline: boolean };

export type Textbook = {
  title: string;
  author?: string;
  format?: "PDF" | "DOCX" | "EPUB" | "TXT";
  originalFile?: Blob;
  // PDF 按原始页码定位，其他格式按提取的正文行号定位。
  sections: {
    title: string;
    body: string;
    startLine: number;
    aliases?: string[];
    images?: BookImage[];
  }[];
};
