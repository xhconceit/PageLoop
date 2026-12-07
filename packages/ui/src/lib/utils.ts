import { createCn } from "cn/config";

// 与 theme.css 中自定义的 --radius-*、--text-* 名称保持一致。
export const cn = createCn({
  extend: {
    theme: {
      radius: ["pill", "circle"],
      text: ["xxs"],
    },
  },
});
