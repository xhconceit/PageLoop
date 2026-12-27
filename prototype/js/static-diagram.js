// 只把教材中的静态图形交给图片解码器。脚本、事件、样式、外链和嵌入页面均不复制。
const svgNS = "http://www.w3.org/2000/svg";
const shapes = new Set(
  "svg g path polygon polyline rect circle ellipse line text tspan".split(" "),
);
const attributes = new Set(
  (
    "width height viewBox preserveAspectRatio transform points d x y x1 y1 x2 y2 cx cy r rx ry " +
    "fill fill-opacity fill-rule opacity stroke stroke-width stroke-linejoin stroke-linecap " +
    "stroke-dasharray stroke-opacity font-size font-weight text-anchor dx dy"
  ).split(" "),
);

function cloneShape(source, doc, depth) {
  if (depth > 128 || source.namespaceURI !== svgNS || !shapes.has(source.localName)) {
    return null;
  }
  const target = doc.createElementNS(svgNS, source.localName);
  for (const attribute of source.attributes) {
    if (attributes.has(attribute.name) && !/url|\\|\/\*/i.test(attribute.value)) {
      target.setAttribute(attribute.name, attribute.value);
    }
  }
  for (const child of source.childNodes) {
    if (child instanceof Element) {
      const shape = cloneShape(child, doc, depth + 1);
      if (shape) {
        target.append(shape);
      }
    } else if (child instanceof Text && ["text", "tspan"].includes(source.localName)) {
      target.append(child.data);
    }
  }
  return target;
}

export async function diagramBlob(source) {
  const doc = document.implementation.createDocument(svgNS, "");
  const svg = cloneShape(source, doc, 0);
  if (svg?.localName !== "svg" || !svg.childElementCount) {
    throw new Error("无法显示这张插图。");
  }
  const xml = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // 在本机生成有尺寸上限的静态副本，缩放、文字识别和备份共用同一张图。
    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(4, 3072 / Math.max(width, height));
    const canvas = new OffscreenCanvas(Math.ceil(width * scale), Math.ceil(height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return { blob: await canvas.convertToBlob(), width };
  } finally {
    URL.revokeObjectURL(url);
  }
}
