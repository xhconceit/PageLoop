import { createCn } from "cn/config";

// 与 theme.css 中自定义的 --text-*、--ease-*、--transition-duration-* 名称保持一致。
export const cn = createCn({
  extend: {
    theme: {
      text: ["xxs"],
      ease: ["standard", "layout", "spring"],
    },
    classGroups: {
      duration: [{ duration: ["fast", "normal", "spring"] }],
    },
  },
});
