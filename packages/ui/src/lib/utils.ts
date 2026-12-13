import { createCn } from "cn/config";

// 与 theme.css 中自定义的 --text-* 和 --ease-* 名称保持一致。
export const cn = createCn({
  extend: {
    theme: {
      text: ["xxs", "md"],
      ease: ["standard", "layout", "spring"],
    },
  },
});
