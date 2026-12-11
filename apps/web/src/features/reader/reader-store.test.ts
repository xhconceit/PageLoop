import type { Textbook } from "@pageloop/reader";
import { beforeEach, describe, expect, it } from "vitest";
import type { ImportedQuiz } from "./quiz-import-summary";
import { useReaderStore } from "./reader-store";

const routingBook: Textbook = {
  title: "路由选择入门",
  sections: [
    { title: "1.1 默认路由", body: "默认路由正文。", startLine: 3 },
    { title: "1.2 最长前缀匹配", body: "最长前缀匹配正文。", startLine: 7 },
  ],
};

const switchingBook: Textbook = {
  title: "交换基础",
  sections: [{ title: "1.1 地址学习", body: "交换机学习源地址。", startLine: 3 }],
};

const routingQuiz: ImportedQuiz = {
  fileName: "路由选择入门.json",
  questions: [
    {
      number: 1,
      section: "1.1 默认路由",
      prompt: "什么时候会用到默认路由？",
      referenceAnswer: "没有更具体的路由匹配目的地址时。",
      sectionStartLine: 3,
    },
  ],
};

describe("useReaderStore", () => {
  beforeEach(() => {
    useReaderStore.setState({ book: null, quiz: null, selectedSectionIndex: 0 });
  });

  it("初始状态为空教材、空题库并选中第一节", () => {
    const state = useReaderStore.getState();
    expect(state.book).toBeNull();
    expect(state.quiz).toBeNull();
    expect(state.selectedSectionIndex).toBe(0);
  });

  it("导入教材、题库并切换小节后更新对应状态", () => {
    useReaderStore.getState().replaceBook(routingBook);
    useReaderStore.getState().replaceQuiz(routingQuiz);
    useReaderStore.getState().selectSection(1);

    const state = useReaderStore.getState();
    expect(state.book).toEqual(routingBook);
    expect(state.quiz).toEqual(routingQuiz);
    expect(state.selectedSectionIndex).toBe(1);
  });

  it("更换教材时清空旧题库并重置到第一节", () => {
    useReaderStore.getState().replaceBook(routingBook);
    useReaderStore.getState().replaceQuiz(routingQuiz);
    useReaderStore.getState().selectSection(1);

    useReaderStore.getState().replaceBook(switchingBook);

    const state = useReaderStore.getState();
    expect(state.book).toEqual(switchingBook);
    expect(state.quiz).toBeNull();
    expect(state.selectedSectionIndex).toBe(0);
  });
});
