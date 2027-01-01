import { useState } from "react";
import { getPreference, setPreference } from "../reading-preferences";

const fontSizes = ["小", "标准", "大", "特大"];
const zoomLevels = ["75%", "100%", "150%", "200%"];

function useSizePreference(key: string, options: readonly string[], fallback: string) {
  const [value, setValue] = useState(() => {
    const stored = getPreference(key);
    return stored && options.includes(stored) ? stored : fallback;
  });

  function change(next: string) {
    if (!options.includes(next)) {
      return;
    }
    setValue(next);
    setPreference(key, next);
  }

  return { value, options, change };
}

export function useReadingSize(isZoom: boolean) {
  // PDF 原版与文字重排各自保留选择，切换模式时无需重新读取本地存储。
  const font = useSizePreference("pageloop-reading-size", fontSizes, "标准");
  const zoom = useSizePreference("pageloop-pdf-zoom", zoomLevels, "100%");
  return { isZoom, ...(isZoom ? zoom : font) };
}

export type ReadingSize = ReturnType<typeof useReadingSize>;
