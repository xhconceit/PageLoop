import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { parseDocx } from "./docx";
import { parseEpub } from "./epub";
import { openImages } from "./illustrations";
import { illustrationLoader } from "./index";

function illustratedEpub(chapters: string[]) {
  const zip = new JSZip()
    .file("META-INF/container.xml", '<container><rootfile full-path="book.opf"/></container>')
    .file("图.png", "local image")
    .file(
      "book.opf",
      `<package><manifest>${chapters
        .map((_, i) => `<item id="c${i}" href="text/${i}.xhtml"/>`)
        .join(
          "",
        )}</manifest><spine>${chapters.map((_, i) => `<itemref idref="c${i}"/>`).join("")}</spine></package>`,
    );
  for (const [index, chapter] of chapters.entries()) {
    zip.file(`text/${index}.xhtml`, `<html><body>${chapter}</body></html>`);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

const drawing = '<drawing><docPr descr="拓扑图"/><blip embed="rId1"/></drawing>';

function illustratedDocx(body: string) {
  return new JSZip()
    .file("word/document.xml", `<document><body>${body}</body></document>`)
    .file(
      "word/_rels/document.xml.rels",
      `<Relationships>
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/map.png"/>
      <Relationship Id="rId2" TargetMode="External" Target="https://example.invalid/map.png"/>
    </Relationships>`,
    )
    .file("word/media/map.png", "local image")
    .generateAsync({ type: "arraybuffer" });
}

describe("教材插图", () => {
  it("DOCX 读取段中与独立段的插图，保持手动换行、小节起点和 UTF-16 偏移", async () => {
    const data = await illustratedDocx(`
      <p><t>1.1 路由</t></p>
      <p><t>  先🌱</t>${drawing}<t>后</t><br/><t>换行</t></p>
      <p>${drawing}</p>
      <p><del>${drawing}</del><t>尾</t><drawing><blip embed="rId2"/></drawing></p>
      <p><t>1.2 对比</t></p><p><t>结束</t></p>`);
    expect((await parseDocx(data, "教材")).sections).toEqual([
      {
        title: "1.1 路由",
        startLine: 1,
        body: "先🌱后\n换行\n尾",
        images: [
          { offset: 3, source: "word/media/map.png", alt: "拓扑图", inline: true },
          { offset: 7, source: "word/media/map.png", alt: "拓扑图", inline: false },
        ],
      },
      { title: "1.2 对比", startLine: 5, body: "结束" },
    ]);
  });

  it("DOCX 仅显示一次带旧版回退的插图，保留文本框和表格中的原有文字位置", async () => {
    const file = await illustratedDocx(`
      <p><AlternateContent><Choice>${drawing}</Choice><Fallback><pict><imagedata id="rId1"/><t>框中文字</t></pict></Fallback></AlternateContent></p>
      <tbl><tr><tc><p><t>甲</t></p></tc><tc><p><pict><imagedata id="rId1"/></pict><t>乙</t></p></tc></tr></tbl>
    `);
    expect((await parseDocx(file, "教材")).sections).toMatchObject([
      { body: "框中文字\n甲\t乙", images: [{ offset: 0 }, { offset: 7 }] },
    ]);
  });

  it("EPUB 章节内图片跟随折叠空白后的正文位置，封面不挤占旧章节，忽略外链和隐藏图片", async () => {
    const data = await illustratedEpub([
      '<svg xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="../图.png"/></svg>',
      `<h2>开头</h2><p>  读    <img src="../%E5%9B%BE.png" alt="图一"/>   图</p>
       <img src="//example.invalid/图.png"/><img style="display:none" src="../图.png"/>
       <img src="data:image/png;base64,AAA"/><img src="missing.png"/><p>题目</p>`,
      "<h2>结果</h2><p>答案</p>",
    ]);
    expect((await parseEpub(data, "教材")).sections).toEqual([
      {
        title: "开头",
        startLine: 1,
        body: "读 图\n题目",
        images: [
          { offset: 0, source: "图.png", alt: "", inline: false },
          { offset: 2, source: "图.png", alt: "图一", inline: true },
        ],
      },
      { title: "结果", startLine: 4, body: "答案" },
    ]);
  });

  it("EPUB 内嵌 SVG 只展示静态形状，不保留脚本、事件、外链和 foreignObject", async () => {
    const file = await illustratedEpub([
      `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90" onload="run()">
      <script>run()</script>
      <foreignObject><iframe src="https://example.invalid/"/></foreignObject>
      <path d="M 1 1" fill="url(https://example.invalid/fill)" onclick="run()"/>
      <rect width="100" height="50"/>
    </svg>`,
    ]);
    const image = (await parseEpub(file, "教材")).sections[0]?.images?.[0];
    if (!image) {
      throw new Error("缺少矢量图");
    }
    const loaded = await illustrationLoader(new Blob([file]))(image, new AbortController().signal);
    expect(loaded.type).toBe("image/svg+xml");
    const xml = await loaded.text();
    expect(xml).toContain('<rect width="100"');
    expect(xml).not.toMatch(/run\(|script|foreignObject|example.invalid|onclick|onload/);
  });

  it("独立 SVG 封面可以引用包内位图，不能跳到外部或循环展开", async () => {
    const cover = (href: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg"><image href="${href}"/></svg>`;
    const zip = new JSZip()
      .file("图.png", "本地")
      .file("book/cover.svg", cover("../图.png"))
      .file("remote.svg", cover("https://example.invalid/图.png"))
      .file("self.svg", cover("self.svg"));
    const load = await openImages(await zip.generateAsync({ type: "arraybuffer" }));
    const signal = new AbortController().signal;
    expect(await (await load("book/cover.svg", signal)).text()).toBe("本地");
    await expect(load("remote.svg", signal)).rejects.toThrow("矢量图");
    await expect(load("self.svg", signal)).rejects.toThrow("矢量图");
  });

  it("单张插图展开超过 16 MiB 或取消后不阻塞后续正常插图", async () => {
    const zip = new JSZip()
      .file("large.png", new Uint8Array(16 * 1024 * 1024 + 1))
      .file("small.png", "本地");
    const load = await openImages(
      await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" }),
    );
    const active = new AbortController();
    const cancelled = new AbortController();
    const large = load("large.png", active.signal);
    const next = load("small.png", cancelled.signal);
    cancelled.abort();
    await expect(large).rejects.toThrow("插图");
    await expect(next).rejects.toBe(cancelled.signal.reason);
    const file = await load("small.png", active.signal);
    expect(file.type).toBe("image/png");
    expect(await file.text()).toBe("本地");
  });

  it("保留没有文字的 DOCX 和多页图片式 EPUB", async () => {
    const word = await illustratedDocx(`<p>${drawing}</p>`);
    const page = '<img src="../图.png"/>';
    const epub = await illustratedEpub([page, page]);
    expect((await parseDocx(word, "教材")).sections).toMatchObject([
      { body: "", images: [{ source: "word/media/map.png" }] },
    ]);
    expect((await parseEpub(epub, "教材")).sections).toMatchObject([
      { body: "", startLine: 1, images: [{ source: "图.png" }] },
      { body: "", startLine: 2, images: [{ source: "图.png" }] },
    ]);
  });
});
