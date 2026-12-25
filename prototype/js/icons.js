const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS = {
  "book-open": [
    "M2 4.5A2.5 2.5 0 0 1 4.5 2H10a2 2 0 0 1 2 2v14.5a1.5 1.5 0 0 0-1.5-1.5H4.5A2.5 2.5 0 0 0 2 19.5z",
    "M22 4.5A2.5 2.5 0 0 0 19.5 2H14a2 2 0 0 0-2 2v14.5a1.5 1.5 0 0 1 1.5-1.5h6a2.5 2.5 0 0 1 2.5 2.5z",
  ],
  "square-check": [
    "M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z",
    "m9 12 2 2 4-4",
  ],
  "notebook-pen": [
    "M4 4.5A2.5 2.5 0 0 1 6.5 2H17a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6.5A2.5 2.5 0 0 1 4 19.5z",
    "M8 6h6",
    "M8 10h6",
    "M8 14h4",
  ],
  "plus": ["M12 5v14", "M5 12h14"],
  "search": ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z", "m20 20-3.5-3.5"],
  "sun": [
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
    "M12 2v2",
    "M12 20v2",
    "m4.93 4.93 1.41 1.41",
    "m17.66 17.66 1.41 1.41",
    "M2 12h2",
    "M20 12h2",
    "m6.34 17.66-1.41 1.41",
    "m19.07 4.93-1.41 1.41",
  ],
  "moon": ["M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.5 6.5 0 0 0 11 11z"],
  "chevron-left": ["m15 18-6-6 6-6"],
  "chevron-right": ["m9 18 6-6-6-6"],
  "list": ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  "close": ["M18 6 6 18", "m6 6 12 12"],
  "check": ["m20 6-11 11-5-5"],
  "alert-circle": [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M12 8v4",
    "M12 16h.01",
  ],
  "trash": [
    "M3 6h18",
    "M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2",
    "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
  ],
  "highlighter": ["m9 11-6 6v3h3l6-6", "m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"],
  "underline": ["M6 4v6a6 6 0 0 0 12 0V4", "M4 20h16"],
  "arrow-left": ["m12 19-7-7 7-7", "M19 12H5"],
  "file-text": [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "M8 13h8",
    "M8 17h6",
  ],
  "sliders": ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M1 14h6", "M9 8h6", "M17 16h6"],
  "rotate-ccw": ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"],
  "edit": ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"],
  "external-link": ["M15 3h6v6", "M10 14 21 3", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"],
  "maximize": ["M8 3H5a2 2 0 0 0-2 2v3", "M21 8V5a2 2 0 0 0-2-2h-3", "M3 16v3a2 2 0 0 0 2 2h3", "M16 21h3a2 2 0 0 0 2-2v-3"],
  "monitor": ["M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M8 21h8", "M12 17v4"],
  "tablet": ["M4 3a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z", "M12 18h.01"],
  "smartphone": ["M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z", "M12 18h.01"],
  "wifi": ["M5 12.55a11 11 0 0 1 14.08 0", "M8.53 16.11a6 6 0 0 1 6.95 0", "M12 20h.01"],
  "signal": ["M2 20h.01", "M7 20v-4", "M12 20v-8", "M17 20V8", "M22 20V4"],
  "battery": ["M2 8a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z", "M22 10v4"],
  "panel-left": [
    "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
    "M9 3v18",
  ],
  "info": [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M12 16v-4",
    "M12 8h.01",
  ],
  "chevron-down": ["m6 9 6 6 6-6"],
  "square-menu": [
    "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
    "M7 8h10",
    "M7 12h10",
    "M7 16h10",
  ],
  "pencil-line": [
    "M12 20h9",
    "M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z",
    "m15 5 3 3",
  ],
  "book": [
    "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20",
  ],
  "arrow-up": ["m12 19V5", "m5 12 7-7 7 7"],
  "arrow-down": ["M12 5v14", "m19 12-7 7-7-7"],
  "arrow-up-down": ["m7 15 5 5 5-5", "m7 9 5-5 5 5"],
  "x-circle": [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "m15 9-6 6",
    "m9 9 6 6",
  ],
};

/**
 * 创建统一描边粗细的内联 SVG 图标容器（采用原生 DOM API 构建，无 Emoji）
 */
export function createIcon(name, options = {}) {
  const { size = "sm", tone = "", className = "" } = options;
  const wrapper = document.createElement("span");
  wrapper.className = ["icon", size ? `icon--${size}` : "", tone ? `icon--${tone}` : "", className]
    .filter(Boolean)
    .join(" ");
  wrapper.setAttribute("aria-hidden", "true");

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  const paths = ICON_PATHS[name] || ICON_PATHS["file-text"];
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }

  wrapper.append(svg);
  return wrapper;
}
