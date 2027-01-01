import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { openArchive } from "./book-archive";
import { parseBookFile } from "./index";

const fileLimit = 16 * 1024 * 1024;

function paddedXml(size: number) {
  const bytes = new Uint8Array(size).fill(32);
  bytes.set(new TextEncoder().encode("<document><body><p><t>中文</t></p></body></document>"));
  return bytes;
}

describe("教材内部 XML 读取", () => {
  it("取消时停止正在读取的章节，也不再读取后续章节", async () => {
    const data = await new JSZip()
      .file("chapter", "<p>正文</p>")
      .generateAsync({ type: "arraybuffer" });
    const controller = new AbortController();
    const archive = await openArchive(data, "EPUB", { signal: controller.signal });
    const pending = archive.xml("chapter");
    const reason = new Error("取消试读");
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
    await expect(archive.xml("next")).rejects.toBe(reason);
  });

  it("多字节字符横跨流分块时保留原文", async () => {
    const text = `${"a".repeat(16_380)}🌱`;
    const data = await new JSZip()
      .file("chapter", new TextEncoder().encode(`<p>${text}</p>`))
      .generateAsync({ type: "arraybuffer" });
    const archive = await openArchive(data, "EPUB");
    expect((await archive.xml("chapter")).documentElement.textContent).toBe(text);
  });

  it("DOCX 实际展开超过 16 MiB 一个字节时普通导入仍能读到正文", async () => {
    const data = await new JSZip()
      .file("word/document.xml", paddedXml(fileLimit + 1), { createFolders: false })
      .generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
    const file = new File([data], "教材.docx");
    const book = await parseBookFile(file, new AbortController().signal);
    expect(book.sections[0]?.body).toBe("中文");
  });

  it("普通导入能读取超过 4096 项的目录", async () => {
    const zip = new JSZip();
    for (let i = 0; i < 4096; i++) {
      zip.file(String(i), "");
    }

    const extra = await zip.file("extra", "").generateAsync({ type: "arraybuffer" });
    expect((await openArchive(extra, "DOCX")).has("extra")).toBe(true);
  });

  it("EPUB 重复索引同个章节时保留全部章节", async () => {
    const zip = new JSZip()
      .file("META-INF/container.xml", '<container><rootfile full-path="book.opf"/></container>')
      .file("one.xhtml", "<html><body>一节</body></html>");
    function chapters(count: number) {
      return zip
        .file(
          "book.opf",
          `<package><manifest><item id="x" href="one.xhtml"/></manifest>
          <spine>${'<itemref idref="x"/>'.repeat(count)}</spine></package>`,
        )
        .generateAsync({ type: "arraybuffer" });
    }
    const file = new File([await chapters(4095)], "教材.epub");
    expect((await parseBookFile(file)).sections).toHaveLength(4095);
  });
});
