import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useEnvironment } from "./use-environment";

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  { platform: "Macintosh", flag: undefined, isTauri: false, isMacOSDesktop: false },
  { platform: "Macintosh", flag: "true", isTauri: false, isMacOSDesktop: false },
  { platform: "Macintosh", flag: true, isTauri: true, isMacOSDesktop: true },
  { platform: "Windows NT", flag: true, isTauri: true, isMacOSDesktop: false },
])("$platform 中标记 $flag 对应 isTauri=$isTauri", ({ platform, flag, ...expected }) => {
  vi.stubGlobal("isTauri", flag);
  vi.stubGlobal("navigator", { userAgent: `Mozilla/5.0 (${platform})` });

  const { result } = renderHook(useEnvironment);
  expect(result.current).toEqual(expected);
});
