import type { Page } from "@playwright/test";

// 把文字先画进 JPEG，保证纯扫描样本没有隐藏的文字层。
export async function scannedPdf(page: Page, { mixed = false } = {}) {
  const scans = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 400;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("无法创建扫描样本");
    }
    return ["blue", "green"].map((color, index) => {
      context.fillStyle = "white";
      context.fillRect(0, 0, 600, 400);
      context.fillStyle = color;
      context.fillRect(0, 0, 60, 40);
      context.fillStyle = "black";
      context.font = "bold 44px sans-serif";
      context.textAlign = "center";
      context.fillText(`SCANNED PAGE ${index + 1}`, 300, 216);
      return canvas.toDataURL("image/jpeg").slice("data:image/jpeg;base64,".length);
    });
  });

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 2 /Kids [3 0 R 6 0 R] >>",
  ];
  for (const [index, data] of scans.entries()) {
    const image = Buffer.from(data, "base64").toString("latin1");
    const imageId = objects.length + 2;
    let content = "q 600 0 0 400 0 0 cm /Scan Do Q";
    let fonts = "";
    if (mixed && index === 1) {
      fonts = "/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >>";
      content += "\nBT /F1 18 Tf 60 50 Td (1.2 Text layer) Tj ET";
    }
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Resources << /XObject << /Scan ${imageId} 0 R >> ${fonts} >> /Contents ${imageId + 1} 0 R >>`,
      `<< /Type /XObject /Subtype /Image /Width 600 /Height 400 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n${image}\nendstream`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
  }
  let pdf = "%PDF-1.4\n";
  const size = objects.length + 1;
  let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (const [index, content] of objects.entries()) {
    table += `${String(pdf.length).padStart(10, "0")} 00000 n \n`;
    pdf += `${index + 1} 0 obj\n${content}\nendobj\n`;
  }
  return Buffer.from(
    `${pdf}${table}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`,
    "latin1",
  );
}
