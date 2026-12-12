import type { Textbook } from "@pageloop/reader";
import { beforeEach, describe, expect, it } from "vitest";
import type { ImportedQuiz } from "../import/prepare-import";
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
    useReaderStore.setState(useReaderStore.getInitialState());
  });

  it("空资料库忽略打开、切换小节和替换题库的请求", () => {
    const { openMaterial, selectSection, replaceQuiz } = useReaderStore.getState();
    openMaterial(1);
    selectSection(1);
    replaceQuiz(routingQuiz);
    expect(useReaderStore.getState().materials).toEqual([]);
  });

  it("一次更新资料名称、文件和配套题库，保留教材原标题", () => {
    const updates: string[] = [];
    const unsubscribe = useReaderStore.subscribe((state) => {
      updates.push(state.materials[0]?.materialName ?? "");
    });
    useReaderStore.getState().replaceBook(routingBook, {
      fileName: "网络.txt",
      name: " 网络复习 ",
      quiz: routingQuiz,
    });
    unsubscribe();

    expect(updates).toEqual(["网络复习"]);
    expect(useReaderStore.getState().materials).toEqual([
      {
        id: 1,
        materialName: "网络复习",
        book: routingBook,
        bookFileName: "网络.txt",
        quiz: routingQuiz,
        selectedSectionIndex: 0,
      },
    ]);
  });

  it("新教材从第一节开始，再次打开旧教材恢复它的小节和题库", () => {
    const { replaceBook, selectSection, replaceQuiz, openMaterial } = useReaderStore.getState();
    replaceBook(routingBook);
    selectSection(1);
    replaceQuiz(routingQuiz);
    replaceBook(switchingBook, { fileName: "交换.txt" });

    expect(useReaderStore.getState().materials[0]).toMatchObject({
      id: 2,
      book: switchingBook,
      materialName: "交换基础",
      quiz: null,
      selectedSectionIndex: 0,
    });

    openMaterial(1);
    expect(useReaderStore.getState().materials[0]).toMatchObject({
      book: routingBook,
      quiz: routingQuiz,
      selectedSectionIndex: 1,
    });
    replaceBook(switchingBook);
    openMaterial(2);
    expect(useReaderStore.getState().materials.map((item) => item.id)).toEqual([2, 3, 1]);
  });

  it("重复导入同名文件时，切换小节和更换题库仅影响当前一份", () => {
    const { replaceBook, selectSection, replaceQuiz, openMaterial } = useReaderStore.getState();
    const options = { fileName: "网络.txt", name: "网络复习" };
    replaceBook(routingBook, options);
    replaceBook(routingBook, options);
    openMaterial(1);
    selectSection(1);
    replaceQuiz(routingQuiz);
    openMaterial(2);

    expect(useReaderStore.getState().materials).toMatchObject([
      { id: 2, selectedSectionIndex: 0, quiz: null },
      { id: 1, selectedSectionIndex: 1, quiz: routingQuiz },
    ]);
  });

  it("无效资料编号和越界小节不会改变当前阅读位置", () => {
    const { replaceBook, selectSection, openMaterial } = useReaderStore.getState();
    replaceBook(routingBook);
    selectSection(1);
    openMaterial(999);
    selectSection(-1);
    selectSection(0.5);
    selectSection(2);
    expect(useReaderStore.getState().materials).toMatchObject([{ id: 1, selectedSectionIndex: 1 }]);
  });
});
