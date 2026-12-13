import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { parseDocx } from "./docx";

const namespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function docx(body: string, styles = "") {
  const archive = new JSZip().file(
    "word/document.xml",
    `<w:document xmlns:w="${namespace}"><w:body>${body}</w:body></w:document>`,
  );
  if (styles) {
    archive.file("word/styles.xml", `<w:styles xmlns:w="${namespace}">${styles}</w:styles>`);
  }
  return archive.generateAsync({ type: "arraybuffer" });
}

describe("parseDocx", () => {
  it("用样例的书名、作者和完整标题导入两个小节，按提取的非空行定位", async () => {
    const file = readFileSync(resolve(import.meta.dirname, "../../../examples/路由选择入门.docx"));
    expect(await parseDocx(Uint8Array.from(file).buffer, "教材")).toEqual({
      title: "路由选择入门",
      author: "PageLoop",
      sections: [
        {
          title: "1.1 默认路由",
          body: "当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。",
          startLine: 2,
        },
        {
          title: "1.2 最长前缀匹配",
          body: "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。",
          startLine: 4,
        },
      ],
    });
  });

  it("识别中文标题样式和段落大纲，保留前言、同名小节与手动换行", async () => {
    const file = await docx(
      `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>查表课</w:t></w:r></w:p>
       <w:p><w:r><w:t>请先读图。</w:t></w:r></w:p>
       <w:p><w:pPr><w:pStyle w:val="2"/></w:pPr><w:r><w:t>练习</w:t></w:r></w:p>
       <w:p><w:r><w:t>从左</w:t></w:r><w:r><w:t>向右</w:t><w:br/><w:t>读。</w:t></w:r></w:p>
       <w:p><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:r><w:t>练习</w:t></w:r></w:p>
       <w:p><w:r><w:t>第二组</w:t></w:r></w:p>`,
      '<w:style w:styleId="2"><w:name w:val="标题 2"/></w:style>',
    );
    expect(await parseDocx(file, "教材")).toEqual({
      title: "查表课",
      sections: [
        { title: "前言", body: "请先读图。", startLine: 2 },
        { title: "练习", body: "从左向右\n读。", startLine: 3 },
        { title: "练习", body: "第二组", startLine: 6 },
      ],
    });
  });

  it("普通段落没有标题时保留首段、表格单元格与末段，排除删除的文字", async () => {
    const file = await docx(
      `<w:p><w:r><w:t>前缀表</w:t></w:r></w:p>
       <w:tbl><w:tr>
         <w:tc><w:p><w:r><w:t>默认</w:t></w:r></w:p></w:tc>
         <w:tc><w:p><w:r><w:t>/0</w:t></w:r></w:p></w:tc>
       </w:tr><w:tr>
         <w:tc><w:p><w:r><w:t>192.168.1.0</w:t></w:r></w:p></w:tc>
         <w:tc><w:p><w:r><w:t>/24</w:t></w:r></w:p></w:tc>
       </w:tr></w:tbl>
       <w:p><w:del><w:r><w:t>旧</w:t></w:r></w:del><w:r><w:t>表尾</w:t></w:r></w:p>`,
    );
    expect(await parseDocx(file, "笔记")).toEqual({
      title: "笔记",
      sections: [{ title: "正文", body: "前缀表\n默认\t/0\n192.168.1.0\t/24\n表尾", startLine: 1 }],
    });
  });

  it("没有标题样式时也能识别与 TXT 一致的小节编号", async () => {
    const file = await docx(
      "<w:p><w:r><w:t>1.2 最长前缀匹配</w:t></w:r></w:p><w:p><w:r><w:t>正文</w:t></w:r></w:p>",
    );
    expect((await parseDocx(file, "教材")).sections).toEqual([
      { title: "1.2 最长前缀匹配", body: "正文", startLine: 1 },
    ]);
  });

  it("区分损坏的压缩包、结构错误的 XML 和空正文", async () => {
    await expect(parseDocx(new ArrayBuffer(4), "教材")).rejects.toThrow(/DOCX.*损坏/);
    await expect(parseDocx(await docx("<w:p>"), "教材")).rejects.toThrow(/DOCX.*无法解析/);
    await expect(parseDocx(await docx("<w:p/>"), "教材")).rejects.toThrow(/DOCX.*正文/);
  });
});
