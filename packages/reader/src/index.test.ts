import { describe, expect, it } from "vitest";
import routingTextbook from "../../../examples/路由选择入门.txt?raw";
import { parseTextbook } from "./index";

describe("parseTextbook", () => {
  it("从样例教材读取书名和两个小节，保留标题、顺序及各自的原文", () => {
    expect(parseTextbook(routingTextbook, "样例")).toEqual({
      title: "路由选择入门",
      sections: [
        {
          title: "1.1 默认路由",
          body: "当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。",
          startLine: 3,
        },
        {
          title: "1.2 最长前缀匹配",
          body: "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。",
          startLine: 7,
        },
      ],
    });
  });

  it("直接从编号小节开始时使用备用书名，兼容 BOM 和 Windows 换行", () => {
    const text = "\uFEFF  12.3.1  路由表\r\n\r\n  查表  规则\r\n\r\n参见 1.2 最长前缀匹配。\r\n";
    expect(parseTextbook(text, "网络笔记")).toEqual({
      title: "网络笔记",
      sections: [
        { title: "12.3.1  路由表", body: "  查表  规则\n\n参见 1.2 最长前缀匹配。", startLine: 1 },
      ],
    });
  });

  it("把书名至首个编号小节之间的文字保留为可阅读的前言", () => {
    const text = "\uFEFF路由课\r\r  写给读者\r\r如何使用本书\r\r1.1 起点\r正文";
    expect(parseTextbook(text, "样例")).toEqual({
      title: "路由课",
      sections: [
        { title: "前言", body: "  写给读者\n\n如何使用本书", startLine: 3 },
        { title: "1.1 起点", body: "正文", startLine: 7 },
      ],
    });
  });

  it("同名小节按各自的原始行号保留，正文互不覆盖", () => {
    const { sections } = parseTextbook("1.1 练习\n第一组\n\n1.1 练习\n第二组", "教材");
    expect(sections).toEqual([
      { title: "1.1 练习", body: "第一组", startLine: 1 },
      { title: "1.1 练习", body: "第二组", startLine: 4 },
    ]);
  });

  it("区分空文件和缺少编号小节的教材，并在格式错误时给出标题示例", () => {
    expect(() => parseTextbook("\uFEFF \n", "教材")).toThrow(/为空/);
    expect(() => parseTextbook("路由课\n请阅读 1.1 默认路由。\n1.2", "教材")).toThrow(
      /小节标题.*1\.1 默认路由/,
    );
  });
});
