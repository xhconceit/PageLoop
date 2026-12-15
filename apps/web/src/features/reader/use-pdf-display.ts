import { useState } from "react";

export type PdfMode = "original" | "fit" | "text";
const modeKey = "pageloop-pdf-mode";
const nightKey = "pageloop-pdf-night";

function getPreference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setPreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 禁止本地存储时，选择仍在当前阅读期间生效。
  }
}

function initialMode(): PdfMode {
  const value = getPreference(modeKey);
  return value === "fit" || value === "text" ? value : "original";
}

export function usePdfDisplay() {
  const [mode, setMode] = useState(initialMode);
  const [night, setNight] = useState(() => getPreference(nightKey) === "true");

  return {
    mode,
    night,
    changeMode(value: PdfMode) {
      setMode(value);
      setPreference(modeKey, value);
    },
    changeNight(value: boolean) {
      setNight(value);
      setPreference(nightKey, String(value));
    },
    revealArea() {
      // 返回图片出处时切到原版，不改用户下次打开 PDF 时的偏好。
      if (mode === "text") {
        setMode("original");
      }
    },
  };
}

export type PdfDisplay = ReturnType<typeof usePdfDisplay>;
