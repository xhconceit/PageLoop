const SVG_NS = "http://www.w3.org/2000/svg";

// 与 packages/ui 的 Lucide 图标共用几何数据，许可见 assets/icons/LICENSE。
const ICON_PATHS = {
  "message-square": [
    "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
  ],
  upload: ["M12 3v12", "m17 8-5-5-5 5", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"],
  download: ["M12 3v12", "m7 10 5 5 5-5", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"],
  "circle-question": [
    ["circle", { cx: "12", cy: "12", r: "10" }],
    "M9 9.5a3 2.5 0 016 0c0 2-2 2-3 3.5",
    "M12 17h.01",
  ],
  library: ["M4 4v16", "M8 4v16", "M12 4v16", "m16 4 4 16"],
  "circle-check": [["circle", { cx: "12", cy: "12", r: "10" }], "m9 12 2 2 4-4"],
  "import-files": [
    [
      "rect",
      {
        x: "6",
        y: "11",
        width: "31",
        height: "38",
        rx: "5",
        transform: "rotate(-10 6 11)",
        class: "import-illustration__back",
      },
    ],
    [
      "path",
      {
        d: "M21 6h16l10 10v27a5 5 0 0 1-5 5H21a5 5 0 0 1-5-5V11a5 5 0 0 1 5-5Z",
        class: "import-illustration__sheet",
      },
    ],
    "M37 6v7a3 3 0 0 0 3 3h7M23 22h16M23 28h13M23 34h8",
    [
      "circle",
      { cx: "43", cy: "42", r: "12", class: "import-illustration__badge", "stroke-width": "2.5" },
    ],
    ["path", { d: "M43 36v12m-6-6h12", class: "import-illustration__plus", "stroke-width": "2" }],
  ],
  "book-open": [
    "M2 4.5A2.5 2.5 0 0 1 4.5 2H10a2 2 0 0 1 2 2v14.5a1.5 1.5 0 0 0-1.5-1.5H4.5A2.5 2.5 0 0 0 2 19.5z",
    "M22 4.5A2.5 2.5 0 0 0 19.5 2H14a2 2 0 0 0-2 2v14.5a1.5 1.5 0 0 1 1.5-1.5h6a2.5 2.5 0 0 1 2.5 2.5z",
  ],
  "square-check": [
    "M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344",
    "m9 11 3 3L22 4",
  ],
  "notebook-pen": [
    "M4 4.5A2.5 2.5 0 0 1 6.5 2H17a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6.5A2.5 2.5 0 0 1 4 19.5z",
    "M8 6h6",
    "M8 10h6",
    "M8 14h4",
  ],
  plus: ["M5 12h14", "M12 5v14"],
  search: ["m21 21-4.34-4.34", ["circle", { cx: "11", cy: "11", r: "8" }]],
  sun: [
    ["circle", { cx: "12", cy: "12", r: "4" }],
    "M12 2v2",
    "M12 20v2",
    "m4.93 4.93 1.41 1.41",
    "m17.66 17.66 1.41 1.41",
    "M2 12h2",
    "M20 12h2",
    "m6.34 17.66-1.41 1.41",
    "m19.07 4.93-1.41 1.41",
  ],
  moon: [
    "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401",
  ],
  "chevron-left": ["m15 18-6-6 6-6"],
  "chevron-right": ["m9 18 6-6-6-6"],
  list: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  close: ["M18 6 6 18", "m6 6 12 12"],
  copy: [
    ["rect", { x: "8", y: "8", width: "13", height: "13", rx: "2" }],
    "M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2",
  ],
  check: ["M20 6 9 17l-5-5"],
  "alert-circle": ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "M12 8v4", "M12 16h.01"],
  trash: [
    "M10 11v6",
    "M14 11v6",
    "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",
    "M3 6h18",
    "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
  ],
  type: ["M4 7V4h16v3M12 4v16m-4 0h8"],
  "scan-text": ["M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9h8M8 12h8M8 15h5"],
  highlighter: [
    "m6 13 9.4-9.4a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 18z",
    "m7 14-3 3v3h3l3-3M3 21h10",
  ],
  "pen-tool": [
    "m12 5 7 7-2 6-14 3 3-14z",
    "M3 21l7-7",
    ["circle", { cx: "12", cy: "12", r: "2.5" }],
    "m12 5 3-3 7 7-3 3",
  ],
  eraser: [
    "m12 4-9 9a2 2 0 0 0 0 3l5 5h4L22 11a2 2 0 0 0 0-3l-5-5a3 3 0 0 0-5 1Z",
    "m7 9 9 8M12 21h10",
  ],
  "undo-2": ["M9 14 4 9l5-5", "M4 9h10a6 6 0 0 1 0 12h-3"],
  "redo-2": ["m15 14 5-5-5-5", "M20 9H10a6 6 0 0 0 0 12h3"],
  "ink-figures": [
    "M14 9V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h4",
    ["circle", { cx: "15", cy: "15", r: "6" }],
  ],
  ellipsis: [["path", { d: "M5 12h.01M12 12h.01M19 12h.01", "stroke-width": "3" }]],
  shapes: [
    "M12 2 6 11h12Z",
    ["rect", { x: "3", y: "14", width: "7", height: "7", rx: "1" }],
    ["circle", { cx: "17.5", cy: "17.5", r: "3.5" }],
  ],
  minus: ["M5 12h14"],
  "move-up-right": ["M7 7h10v10", "M17 7 5 19"],
  square: [["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }]],
  circle: [["circle", { cx: "12", cy: "12", r: "9" }]],
  move: ["M12 2v20M2 12h20", "m9 5 3-3 3 3M9 19l3 3 3-3", "m5 9-3 3 3 3M19 9l3 3-3 3"],
  "sliders-horizontal": ["M3 5h4m4 0h10M3 12h10m4 0h4M3 19h6m4 0h8", "M7 3v4M17 10v4M9 17v4"],
  eye: ["M2 12q10-15 20 0-10 15-20 0Z", ["circle", { cx: "12", cy: "12", r: "3" }]],
  "eye-off": [
    "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
    "M14.084 14.158a3 3 0 0 1-4.242-4.242",
    "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
    "m2 2 20 20",
  ],
  contrast: [["circle", { cx: "12", cy: "12", r: "10" }], "M12 18a6 6 0 0 0 0-12v12z"],
  underline: ["M6 4v6a6 6 0 0 0 12 0V4", "M4 20h16"],
  locate: [
    ["circle", { cx: "12", cy: "12", r: "7" }],
    ["circle", { cx: "12", cy: "12", r: "2" }],
    "M12 2v3M2 12h3M12 19v3M19 12h3",
  ],
  "arrow-left": ["m12 19-7-7 7-7", "M19 12H5"],
  file: [
    "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z",
    "M14 2v5a1 1 0 0 0 1 1h5",
  ],
  "file-text": [
    "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z",
    "M14 2v5a1 1 0 0 0 1 1h5",
  ],
  sliders: [
    "M4 21v-7",
    "M4 10V3",
    "M12 21v-9",
    "M12 8V3",
    "M20 21v-5",
    "M20 12V3",
    "M1 14h6",
    "M9 8h6",
    "M17 16h6",
  ],
  "rotate-ccw": ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"],
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"],
  "external-link": [
    "M15 3h6v6",
    "M10 14 21 3",
    "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  ],
  maximize: [
    "M8 3H5a2 2 0 0 0-2 2v3",
    "M21 8V5a2 2 0 0 0-2-2h-3",
    "M3 16v3a2 2 0 0 0 2 2h3",
    "M16 21h3a2 2 0 0 0 2-2v-3",
  ],
  monitor: [
    "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    "M8 21h8",
    "M12 17v4",
  ],
  tablet: ["M4 3a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z", "M12 18h.01"],
  smartphone: [
    "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z",
    "M12 18h.01",
  ],
  wifi: ["M5 12.55a11 11 0 0 1 14.08 0", "M8.53 16.11a6 6 0 0 1 6.95 0", "M12 20h.01"],
  signal: ["M2 20h.01", "M7 20v-4", "M12 20v-8", "M17 20V8", "M22 20V4"],
  battery: ["M2 8a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z", "M22 10v4"],
  "panel-left": [["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }], "M9 3v18"],
  info: [["circle", { cx: "12", cy: "12", r: "10" }], "M12 16v-4", "M12 8h.01"],
  "chevron-down": ["m6 9 6 6 6-6"],
  "square-menu": [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
    "M7 8h10",
    "M7 12h10",
    "M7 16h10",
  ],
  "pencil-line": [
    "M13 21h8",
    "m15 5 4 4",
    "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
  ],
  book: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"],
  "arrow-up": ["m12 19V5", "m5 12 7-7 7 7"],
  "arrow-down": ["M12 5v14", "m19 12-7 7-7-7"],
  "arrow-up-down": ["m7 15 5 5 5-5", "m7 9 5-5 5 5"],
  "box-select": [
    "M5 3a2 2 0 0 0-2 2",
    "M19 3a2 2 0 0 1 2 2",
    "M21 19a2 2 0 0 1-2 2",
    "M5 21a2 2 0 0 1-2-2",
    "M9 3h1",
    "M9 21h1",
    "M14 3h1",
    "M14 21h1",
    "M3 9v1",
    "M21 9v1",
    "M3 14v1",
    "M21 14v1",
  ],
  loader: [
    ["circle", { cx: "12", cy: "12", r: "9", class: "icon-loader__track", "stroke-width": "2.4" }],
    ["path", { d: "M12 3a9 9 0 0 1 9 9", "stroke-width": "2.4" }],
  ],
  "x-circle": ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "m15 9-6 6", "m9 9 6 6"],
};

/**
 * 创建统一描边粗细的内联 SVG 图标容器（采用原生 DOM API 构建，无 Emoji）
 */
export function createIcon(name, options = {}) {
  const { size = "sm", tone = "", className = "", label } = options;
  const wrapper = document.createElement("span");
  wrapper.className = ["icon", size ? `icon--${size}` : "", tone ? `icon--${tone}` : "", className]
    .filter(Boolean)
    .join(" ");
  if (label) {
    wrapper.setAttribute("role", "img");
    wrapper.setAttribute("aria-label", label);
  } else {
    wrapper.setAttribute("aria-hidden", "true");
  }

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", name === "import-files" ? "0 0 58 58" : "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  const iconName = name === "x" ? "close" : name === "file" ? "file-text" : name;
  const paths = ICON_PATHS[iconName] || ICON_PATHS["file-text"];
  for (const shape of paths) {
    const [tag, attributes] = typeof shape === "string" ? ["path", { d: shape }] : shape;
    const element = document.createElementNS(SVG_NS, tag);
    for (const [attribute, value] of Object.entries(attributes)) {
      element.setAttribute(attribute, value);
    }
    svg.append(element);
  }

  wrapper.append(svg);
  return wrapper;
}
