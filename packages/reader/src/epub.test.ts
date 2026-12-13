import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { parseEpub } from "./epub";

function epub(manifest: string, spine: string) {
  return new JSZip()
    .file(
      "META-INF/container.xml",
      '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
    )
    .file(
      "OEBPS/book.opf",
      `<package><manifest>${manifest}</manifest><spine>${spine}</spine></package>`,
    );
}

function oneChapter(body: string) {
  return epub('<item id="one" href="one.xhtml"/>', '<itemref idref="one"/>')
    .file("OEBPS/one.xhtml", `<html><body>${body}</body></html>`)
    .generateAsync({ type: "arraybuffer" });
}

describe("parseEpub", () => {
  it("从样例读取作者和书名，按正文行定位并排除未列入 spine 的导航页", async () => {
    const file = readFileSync(resolve(import.meta.dirname, "../../../examples/路由选择入门.epub"));
    expect(await parseEpub(Uint8Array.from(file).buffer, "教材")).toEqual({
      title: "路由选择入门",
      author: "PageLoop",
      sections: [
        {
          title: "1.1 默认路由",
          body: "当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。",
          startLine: 1,
        },
        {
          title: "1.2 最长前缀匹配",
          body: "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。",
          startLine: 3,
        },
      ],
    });
  });

  it("按 spine 排序，解析相对路径和中文转义，保留无标题章节与段落顺序", async () => {
    const file = await epub(
      `<item id="last" href="last.xhtml" media-type="application/xhtml+xml"/>
       <item id="pic" href="cover.png" media-type="image/png"/>
       <item id="first" href="../%E4%B9%A6.xhtml#page1" media-type="application/xhtml+xml"/>`,
      '<itemref idref="pic"/><itemref idref="first"/><itemref idref="last"/>',
    )
      .file(
        "OEBPS/last.xhtml",
        "<html><head><title>附录</title></head><body>补充说明</body></html>",
      )
      .file(
        "书.xhtml",
        "<html><body><h2>练习</h2><p>第一题<br/>答案</p><p>第二题</p></body></html>",
      )
      .generateAsync({ type: "arraybuffer" });
    expect(await parseEpub(file, "无书名")).toEqual({
      title: "无书名",
      sections: [
        { title: "练习", body: "第一题\n答案\n第二题", startLine: 1 },
        { title: "附录", body: "补充说明", startLine: 5 },
      ],
    });
  });

  it("保留行内文字、表格和同章小节，跳过脚本、外部嵌入和隐藏文字", async () => {
    const file = await oneChapter(
      `<h1>网络<em>基础</em></h1>
       <script>throw new Error('不执行')</script>
       <iframe src="https://example.invalid/">外部页面</iframe>
       <p hidden="">隐藏段落</p><p style="display: none">隐藏文字</p>
       <svg><text>图形</text></svg>
       <p>选择<a href="https://example.invalid/">路由</a>。</p>
       <h2>示例</h2><table><tr><th>默认</th><td>/0</td></tr>
       <tr><td>192.168.1.0</td><td>/24</td></tr></table>`,
    );
    expect((await parseEpub(file, "教材")).sections).toEqual([
      { title: "网络基础", body: "选择路由。", startLine: 1 },
      { title: "示例", body: "默认 /0\n192.168.1.0 /24", startLine: 3 },
    ]);
  });

  it("拒绝指向压缩包外的章节和未定义的章节索引", async () => {
    const external = await epub(
      '<item id="x" href="https://example.invalid/chapter.xhtml"/>',
      '<itemref idref="x"/>',
    ).generateAsync({ type: "arraybuffer" });
    const missing = await epub("", '<itemref idref="unknown"/>').generateAsync({
      type: "arraybuffer",
    });
    await expect(parseEpub(external, "教材")).rejects.toThrow(/必须位于 EPUB/);
    await expect(parseEpub(missing, "教材")).rejects.toThrow(/EPUB.*索引/);
  });

  it("旧版 XHTML 中的命名字符不会让整本书无法导入", async () => {
    const file = await oneChapter("<h1>1.1&nbsp;默认路由</h1><p>路由&mdash;选择 &amp; 转发</p>");
    expect((await parseEpub(file, "教材")).sections).toEqual([
      { title: "1.1 默认路由", body: "路由—选择 & 转发", startLine: 1 },
    ]);
  });

  it("区分损坏的 EPUB、缺少目录的压缩包和无可读正文的章节", async () => {
    const empty = await new JSZip().generateAsync({ type: "arraybuffer" });
    await expect(parseEpub(new ArrayBuffer(4), "教材")).rejects.toThrow(/EPUB.*损坏/);
    await expect(parseEpub(empty, "教材")).rejects.toThrow(/EPUB.*缺少/);
    await expect(parseEpub(await oneChapter("<img/>"), "教材")).rejects.toThrow(/EPUB.*正文/);
  });
});
