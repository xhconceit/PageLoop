import { createContext } from "react";

// 嵌套的浮层挂到最近的弹窗遮罩，普通页面由 Radix 选择默认挂载点。
export const OverlayContainer = createContext<HTMLElement | null>(null);
