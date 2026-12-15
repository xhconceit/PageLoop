import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { openArchive } from "./book-archive";
import { parseBookFile } from "./index";

const fileLimit = 16 * 1024 * 1024;
const backup = { purpose: "backup" } as const;

function paddedXml(size: number) {
  const bytes = new Uint8Array(size).fill(32);
  bytes.set(new TextEncoder().encode("<document><body><p><t>中文</t></p></body></document>"));
  return bytes;
}

describe("教材内部 XML 读取和备份试读限额", () => {
  it("取消时停止正在读取的章节，也不再读取后续章节", async () => {
    const data = await new JSZip()
      .file("chapter", "<p>正文</p>")
      .generateAsync({ type: "arraybuffer" });
    const controller = new AbortController();
    const archive = await openArchive(data, "EPUB", { ...backup, signal: controller.signal });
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

  it("DOCX 实际展开超过 16 MiB 一个字节时备份试读停止，普通导入仍能读到正文", async () => {
    const data = await new JSZip()
      .file("word/document.xml", paddedXml(fileLimit + 1), { createFolders: false })
      .generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
    const file = new File([data], "教材.docx");
    await expect(parseBookFile(file, undefined, backup)).rejects.toThrow(/DOCX.*16 MiB/);
    const book = await parseBookFile(file, new AbortController().signal);
    expect(book.sections[0]?.body).toBe("中文");
    // 同一份数据把本地头和中央目录里的展开长度都改为 1，仍须由流量限制先拦截。
    const view = new DataView(data);
    const directory = view.getUint32(data.byteLength - 22 + 16, true);
    view.setUint32(22, 1, true);
    view.setUint32(directory + 24, 1, true);
    await expect(parseBookFile(new File([data], "教材.docx"), undefined, backup)).rejects.toThrow(
      /DOCX.*16 MiB/,
    );
  });

  it("EPUB 单篇恰好 16 MiB 且重复读取合计 64 MiB 可用，再读取则拒绝", async () => {
    const data = await new JSZip()
      .file("part.xhtml", paddedXml(fileLimit))
      .file("extra.xhtml", "<p/>")
      .generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
    const archive = await openArchive(data, "EPUB", backup);
    await archive.xml("part.xhtml");
    await archive.xml("part.xhtml");
    await archive.xml("part.xhtml");
    const last = await archive.xml("part.xhtml");
    expect(last.documentElement.textContent).toBe("中文");
    await expect(archive.xml("extra.xhtml")).rejects.toThrow(/EPUB.*64 MiB/);
  });

  it("目录最多允许 4096 项，未展开的文件也计入", async () => {
    const zip = new JSZip();
    for (let i = 0; i < 4096; i++) {
      zip.file(String(i), "");
    }
    const data = await zip.generateAsync({ type: "arraybuffer" });
    const archive = await openArchive(data, "DOCX", backup);
    expect(archive.has("4095")).toBe(true);
    const extra = await zip.file("extra", "").generateAsync({ type: "arraybuffer" });
    await expect(openArchive(extra, "DOCX", backup)).rejects.toThrow(/DOCX.*4096/);
    expect((await openArchive(extra, "DOCX")).has("extra")).toBe(true);
  });

  it("目录少报条目数时拒绝加载", async () => {
    const data = await new JSZip()
      .file("a", "")
      .file("b", "")
      .generateAsync({ type: "arraybuffer" });
    const end = new DataView(data, data.byteLength - 22);
    end.setUint16(8, 1, true);
    end.setUint16(10, 1, true);
    await expect(openArchive(data, "DOCX", backup)).rejects.toThrow(/DOCX.*损坏/);
  });

  it("拒绝多卷或声明需要 ZIP64 目录的教材，提示另存为普通文档", async () => {
    const data = await new JSZip().file("a", "").generateAsync({ type: "arraybuffer" });
    const end = new DataView(data, data.byteLength - 22);
    end.setUint16(4, 1, true);
    await expect(openArchive(data, "EPUB", backup)).rejects.toThrow(/EPUB.*分卷/);
    end.setUint16(4, 0, true);
    end.setUint16(10, 0xffff, true);
    await expect(openArchive(data, "EPUB", backup)).rejects.toThrow(/EPUB.*ZIP64/);
  });

  it("EPUB 重复索引同个章节仍逐次计数，含容器和目录最多读 4096 次", async () => {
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
    const book = await parseBookFile(
      new File([await chapters(4094)], "教材.epub"),
      undefined,
      backup,
    );
    expect(book.sections).toHaveLength(4094);
    const file = new File([await chapters(4095)], "教材.epub");
    await expect(parseBookFile(file, undefined, backup)).rejects.toThrow(/EPUB.*4096/);
    expect((await parseBookFile(file)).sections).toHaveLength(4095);
  });
});
