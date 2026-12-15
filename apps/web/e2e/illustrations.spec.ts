import { expect, test } from "@playwright/test";
import JSZip from "jszip";

const image =
  '<svg xmlns="http://www.w3.org/2000/svg" width="840" height="320"><circle cx="150" cy="150" r="120" fill="green"/></svg>';
const word = new JSZip()
  .file("word/media/map.svg", image)
  .file(
    "word/_rels/document.xml.rels",
    '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/map.svg"/></Relationships>',
  )
  .file(
    "word/document.xml",
    `<w:document xmlns:w="urn:w" xmlns:a="urn:a" xmlns:r="urn:r"><w:body>
    <w:p><w:r><w:t>1.1 读图</w:t></w:r></w:p><w:p><w:r><w:t>看图</w:t></w:r></w:p>
    <w:p><w:r><w:drawing><a:docPr descr="拓扑图"/><a:blip r:embed="rId1"/></w:drawing></w:r></w:p>
    <w:p><w:r><w:t>看结果</w:t></w:r></w:p>
    <w:p><w:r><w:t>1.2 下一节</w:t></w:r></w:p><w:p><w:r><w:t>结束</w:t></w:r></w:p>
    </w:body></w:document>`,
  );
const epub = new JSZip()
  .file("META-INF/container.xml", '<container><rootfile full-path="book.opf"/></container>')
  .file(
    "book.opf",
    '<package><manifest><item id="chapter" href="text/1.xhtml"/></manifest><spine><itemref idref="chapter"/></spine></package>',
  )
  .file(
    "text/1.xhtml",
    '<html><body><h2>1.1 读图</h2><p>看图</p><div><img src="../map.svg" alt="拓扑图"/></div><p>看结果</p><h2>1.2 下一节</h2><p>结束</p></body></html>',
  )
  .file("map.svg", image);

for (const [format, book] of [
  ["DOCX", word],
  ["EPUB", epub],
] as const) {
  test(`${format} 插图能放大，关闭回焦，插图后的笔记与原文对齐`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "导入学习资料" }).click();
    await page.getByLabel("教材文件", { exact: true }).setInputFiles({
      name: `教材.${format}`,
      mimeType: "application/octet-stream",
      buffer: await book.generateAsync({ type: "nodebuffer" }),
    });
    await page.getByRole("button", { name: "开始学习" }).click();
    const article = page.getByRole("article");
    const picture = article.getByRole("button", { name: "查看大图 · 拓扑图" });
    await expect(picture).toBeVisible();
    await expect(article.getByRole("img")).toHaveJSProperty("naturalWidth", 840);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.getByRole("button", { name: "深色模式" }).click();
    await expect.poll(() => article.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await picture.press("Enter");
    const dialog = page.getByRole("dialog", { name: "拓扑图" });
    const enlarged = dialog.getByRole("img", { name: "拓扑图" });
    await expect(enlarged).toBeVisible();
    const width = await enlarged.evaluate((el) => el.clientWidth);
    await dialog.getByRole("button", { name: "放大" }).press("Enter");
    await expect.poll(() => enlarged.evaluate((el) => el.clientWidth)).toBeGreaterThan(width);
    await page.keyboard.press("Escape");
    await expect(picture).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 800 });
    await article.getByText("看结果", { exact: true }).selectText();
    await page
      .getByRole("group", { name: "阅读标注" })
      .getByRole("button", { name: "记笔记" })
      .click();
    const editor = page.getByRole("dialog", { name: "添加笔记" });
    await expect(editor.getByRole("blockquote")).toHaveText("看结果");
    await editor.getByRole("textbox").fill("读图方法");
    await editor.getByRole("button", { name: "保存笔记" }).click();
    await expect(editor).toBeHidden();
    await page.getByRole("button", { name: "下一节", exact: true }).click();
    await expect(picture).toBeHidden();
    await page.getByRole("button", { name: "笔记", exact: true }).click();
    await page.getByRole("button", { name: "跳到原文" }).click();
    await expect(picture).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => CSS.highlights.get("note-source")?.values().next().value?.toString()),
      )
      .toBe("看结果");
  });
}

test("纯图片 EPUB 本地识别可全选，重开大图不保留临时结果", async ({ page }) => {
  const remote: string[] = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith("http://127.0.0.1:")) {
      remote.push(request.url());
    }
  });
  await page.goto("/");
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 400;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("无法生成插图样本");
    }
    context.fillStyle = "white";
    context.fillRect(0, 0, 600, 400);
    context.fillStyle = "black";
    context.font = "bold 44px sans-serif";
    context.textAlign = "center";
    context.fillText("SCANNED PAGE", 300, 216);
    return canvas.toDataURL().slice("data:image/png;base64,".length);
  });
  const archive = new JSZip()
    .file("META-INF/container.xml", '<container><rootfile full-path="book.opf"/></container>')
    .file(
      "book.opf",
      '<package><manifest><item id="map" href="map.png" media-type="image/png"/></manifest><spine><itemref idref="map"/></spine></package>',
    )
    .file("map.png", Buffer.from(png, "base64"));
  await page.getByRole("button", { name: "导入学习资料" }).click();
  await page.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "图集.epub",
    mimeType: "application/epub+zip",
    buffer: await archive.generateAsync({ type: "nodebuffer" }),
  });
  await page.getByRole("button", { name: "开始学习" }).click();
  const picture = page.getByRole("button", { name: "查看大图 · 插图 1" });
  await picture.click();
  const dialog = page.getByRole("dialog", { name: "插图 1" });
  const result = dialog.getByRole("textbox", { name: "插图识别结果" });
  await dialog.getByRole("button", { name: "识别文字" }).click();
  await expect(result).toHaveValue(/SCANNED PAGE/i, { timeout: 15000 });
  expect(remote).toEqual([]);
  await dialog.getByRole("button", { name: "全选" }).click();
  await expect(result).toBeFocused();
  expect(
    await result.evaluate(
      (element) =>
        element instanceof HTMLTextAreaElement &&
        element.selectionStart === 0 &&
        element.selectionEnd === element.value.length,
    ),
  ).toBe(true);
  await dialog.getByRole("button", { name: "关闭大图" }).click();
  await expect(picture).toBeFocused();
  await picture.click();
  await expect(dialog).toBeVisible();
  await expect(result).toBeHidden();
});
