import { createCn } from "cn/config";

// 与 theme.css 中自定义的 --radius-*、--text-*、--ease-*、--transition-duration-* 名称保持一致。
export const cn = createCn({
  extend: {
    theme: {
      radius: ["pill", "circle"],
      text: ["xxs", "xxl", "section", "feature", "display"],
      ease: ["standard", "layout", "spring"],
    },
    classGroups: {
      duration: [{ duration: ["fast", "normal", "spring"] }],
    },
  },
});
