import { expect, it } from "vitest";
import { pdfParagraphEnds, pdfParagraphs } from "./pdf-paragraphs";

it("重排时合并正文折行，保留标题、列表、空行及原文位置", () => {
  const body = "1.2 网络\n网络由🌱节点\n和链路组成。\n（1）有线\n（2）无线\n\n第二章 练习\n正文";
  const parts = pdfParagraphs(body);
  expect(parts).toEqual([
    "1.2 网络",
    "网络由🌱节点\n和链路组成。",
    "（1）有线",
    "（2）无线",
    "",
    "第二章 练习",
    "正文",
  ]);
  expect(parts.join("\n")).toBe(body);
  expect(pdfParagraphEnds(body)[1]).toBe(body.indexOf("\n（1）"));
  expect(pdfParagraphEnds(body).at(-1)).toBe(body.length);
});
