import type { Textbook } from "@pageloop/reader";
import { beforeEach, describe, expect, it } from "vitest";
import type { ImportedQuiz } from "../import/prepare-import";
import { practiceProgress } from "../practice/practice-session";
import { activeQuestion, useReaderStore } from "./reader-store";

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
    {
      number: 2,
      section: "1.2 最长前缀匹配",
      prompt: "同时匹配 /16 和 /24 时选哪条？",
      referenceAnswer: "选 /24，匹配前缀更长。",
      sectionStartLine: 7,
    },
    {
      number: 3,
      section: "1.1 默认路由",
      prompt: "IPv4 默认路由的前缀是什么？",
      referenceAnswer: "0.0.0.0/0",
      sectionStartLine: 3,
    },
  ],
};

describe("useReaderStore", () => {
  beforeEach(() => {
    useReaderStore.setState(useReaderStore.getInitialState());
  });

  it("独立练习不改变教材位置，教材翻节不打断作答，同号的两种章节各记题序", () => {
    const store = useReaderStore.getState();
    const extra = (number: number) => ({
      section: "课后思考",
      sectionStartLine: null,
      groupNumber: 3,
      number,
      prompt: "理由？",
      referenceAnswer: "答",
    });
    const quiz = {
      fileName: "练习.json",
      questions: [...routingQuiz.questions.slice(0, 2), extra(3), extra(4)],
    };
    store.replaceBook(routingBook, { fileName: "教材.txt", quiz });
    store.jumpToQuestion(1);
    store.selectSection(1);
    store.jumpToQuestion(3);
    store.selectQuestion(2);
    store.updateDraft(4, "草稿");
    expect(useReaderStore.getState().materials[0]).toMatchObject({
      selectedSectionIndex: 1,
      practice: {
        pages: { 3: 1 },
        independent: { activeGroup: 3, pages: { 3: 2 } },
        answers: { 4: { draft: "草稿" } },
      },
    });
    store.selectSection(0);
    const current = useReaderStore.getState().materials[0];
    expect(current && activeQuestion(current)?.number).toBe(4);
    store.submitAnswer(4);
    store.assessAnswer(4, "incorrect");
    store.jumpToQuestion(2);
    store.updateDraft(4, "过期操作");
    const linked = useReaderStore.getState().materials[0];
    expect(linked && activeQuestion(linked)?.number).toBe(2);
    expect(linked?.selectedSectionIndex).toBe(1);
    expect(linked?.practice.answers[4]).toMatchObject({
      submitted: "草稿",
      result: "incorrect",
      draft: "",
    });
  });

  it("按原题号跳转到交错排列的题目，恢复小节内页码且不清空其他小节草稿", () => {
    const { replaceBook, jumpToQuestion, updateDraft } = useReaderStore.getState();
    replaceBook(routingBook, { fileName: "路由.txt", quiz: routingQuiz });
    jumpToQuestion(2);
    updateDraft(2, "选 /16");
    jumpToQuestion(3);
    const material = useReaderStore.getState().materials[0];
    expect(material?.selectedSectionIndex).toBe(0);
    expect(material && activeQuestion(material)).toEqual(routingQuiz.questions[2]);
    expect(material?.practice.pages).toEqual({ 3: 2, 7: 1 });
    expect(material?.practice.answers[2]?.draft).toBe("选 /16");
    jumpToQuestion(9);
    expect(useReaderStore.getState().materials[0]).toBe(material);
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
        practice: { pages: {}, answers: {} },
        marks: {},
        notes: [],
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

  it("只移除指定的同名教材，保留其余教材的最近打开顺序和学习记录", () => {
    const store = useReaderStore.getState();
    const options = { fileName: "路由.txt", quiz: routingQuiz };
    store.replaceBook(routingBook, options);
    store.selectSection(1);
    store.updateDraft(2, "保留草稿");
    store.toggleTextMark("highlight", { start: 0, end: 4 });
    store.saveNote(null, "保留笔记");
    store.replaceBook(routingBook, options);
    store.saveNote(null, "移除这份");
    store.replaceBook(switchingBook);
    store.removeMaterial(2);

    expect(useReaderStore.getState().materials).toMatchObject([
      { id: 3, book: switchingBook },
      {
        id: 1,
        quiz: routingQuiz,
        selectedSectionIndex: 1,
        practice: { answers: { 2: { draft: "保留草稿" } } },
        marks: { 1: { highlight: [{ start: 0, end: 4 }] } },
        notes: [{ content: "保留笔记" }],
      },
    ]);
  });

  it("移除教材后导入不会重用编号，过期的移除和更换题库请求不会影响新教材", () => {
    const store = useReaderStore.getState();
    store.replaceBook(routingBook);
    store.replaceBook(switchingBook);
    store.removeMaterial(1);
    store.replaceBook(routingBook);
    expect(useReaderStore.getState().materials.map((item) => item.id)).toEqual([3, 2]);

    store.removeMaterial(3);
    store.removeMaterial(2);
    expect(useReaderStore.getState().materials).toEqual([]);
    store.replaceBook(routingBook);
    store.replaceQuiz(routingQuiz, 1);
    store.removeMaterial(1);
    expect(useReaderStore.getState().materials).toMatchObject([{ id: 4, quiz: null }]);
  });

  it("给选中资料换题库不会改变最近打开顺序或清空另一本书的练习", () => {
    const { replaceBook, replaceQuiz, updateDraft } = useReaderStore.getState();
    replaceBook(routingBook);
    replaceBook(routingBook, { fileName: "副本.txt", quiz: routingQuiz });
    updateDraft(1, "保留草稿");
    replaceQuiz({ ...routingQuiz, fileName: "其他.json" }, 1);
    expect(useReaderStore.getState().materials).toMatchObject([
      {
        id: 2,
        quiz: { fileName: "路由选择入门.json" },
        practice: { answers: { 1: { draft: "保留草稿" } } },
      },
      { id: 1, quiz: { fileName: "其他.json" } },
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

  it("标注和笔记按资料与小节隔离，更换题库后保留原有内容", () => {
    const { replaceBook, selectSection, replaceQuiz, openMaterial, toggleTextMark, saveNote } =
      useReaderStore.getState();
    const range = { start: 0, end: 4 };
    replaceBook(routingBook);
    toggleTextMark("highlight", range);
    saveNote(range, "默认路由");
    saveNote(null, "整节笔记");
    saveNote(range, "没有更具体的匹配时使用");
    selectSection(1);
    toggleTextMark("underline", range);
    saveNote(range, "优先匹配长前缀");
    replaceQuiz(routingQuiz);
    replaceBook(routingBook);
    expect(useReaderStore.getState().materials[0]).toMatchObject({ marks: {}, notes: [] });
    openMaterial(1);
    const material = useReaderStore.getState().materials[0];
    expect(material?.marks).toEqual({
      0: { highlight: [range], underline: [] },
      1: { highlight: [], underline: [range] },
    });
    expect(material?.notes).toEqual([
      { sectionIndex: 1, range, content: "优先匹配长前缀" },
      { sectionIndex: 0, range, content: "没有更具体的匹配时使用" },
      { sectionIndex: 0, range: null, content: "整节笔记" },
    ]);
  });
});

describe("笔记编辑与练习位置", () => {
  const book = {
    ...routingBook,
    sections: [...routingBook.sections, { title: "1.3 小结", body: "复习要点", startLine: 11 }],
  };
  const options = { fileName: "路由.txt", quiz: routingQuiz };

  beforeEach(() => {
    useReaderStore.setState(useReaderStore.getInitialState());
    useReaderStore.getState().replaceBook(book, options);
  });

  function addSectionNote(index: number, content: string) {
    const store = useReaderStore.getState();
    store.selectSection(index);
    store.saveNote(null, content);
    const note = useReaderStore.getState().materials[0]?.notes[0];
    if (!note) {
      throw new Error("未保存整节笔记");
    }
    return note;
  }

  it("从列表编辑其他节的笔记时，保持阅读位置和笔记顺序，并忽略空白和过期编辑", () => {
    const store = useReaderStore.getState();
    const first = addSectionNote(0, "原笔记");
    store.saveNote({ start: 0, end: 4 }, "摘录");
    const second = addSectionNote(1, "另一节");
    store.editNote(first, " \n ");
    expect(useReaderStore.getState().materials[0]?.notes[2]?.content).toBe("原笔记");
    store.editNote(first, "  修订笔记  ");
    store.editNote(first, "过期内容");
    expect(useReaderStore.getState().materials[0]).toMatchObject({
      selectedSectionIndex: 1,
      notes: [
        second,
        { sectionIndex: 0, range: { start: 0, end: 4 }, content: "摘录" },
        { sectionIndex: 0, range: null, content: "修订笔记" },
      ],
    });
  });

  it("另一份教材中内容和位置完全相同的笔记也不能被误编辑或跳转", () => {
    const store = useReaderStore.getState();
    const old = addSectionNote(1, "同名笔记");
    store.replaceBook(book, options);
    addSectionNote(1, "同名笔记");
    store.selectSection(0);
    store.visitNote(old);
    store.editNote(old, "误写");
    expect(useReaderStore.getState().materials[0]).toMatchObject({
      selectedSectionIndex: 0,
      notes: [{ sectionIndex: 1, content: "同名笔记" }],
    });
  });

  it("连续定位多条笔记后，切回练习仍是起初的小节、题号和草稿", () => {
    const store = useReaderStore.getState();
    const other = addSectionNote(1, "匹配规则");
    const summary = addSectionNote(2, "小结");
    store.selectSection(0);
    store.selectQuestion(2);
    store.updateDraft(3, "未完的草稿");
    store.visitNote(other);
    expect(useReaderStore.getState().materials[0]?.selectedSectionIndex).toBe(1);
    store.visitNote(summary);
    expect(useReaderStore.getState().materials[0]?.selectedSectionIndex).toBe(2);
    store.resumePractice();
    expect(useReaderStore.getState().materials[0]).toMatchObject({
      selectedSectionIndex: 0,
      practice: { pages: { 3: 2 }, answers: { 3: { draft: "未完的草稿" } } },
    });
    expect(useReaderStore.getState().practiceReturnIndex).toBeNull();
  });

  it("从无题小节跳转，切回练习时留在笔记所在节", () => {
    const store = useReaderStore.getState();
    const note = addSectionNote(1, "匹配规则");
    store.selectSection(2);
    store.visitNote(note);
    store.resumePractice();
    expect(useReaderStore.getState().materials[0]?.selectedSectionIndex).toBe(1);
  });

  it("移除其他教材保留练习返回位置，移除当前教材后不把返回位置带到下一本", () => {
    const store = useReaderStore.getState();
    store.selectSection(1);
    store.replaceBook(switchingBook);
    store.replaceBook(book, options);
    const note = addSectionNote(1, "匹配规则");
    store.selectSection(0);
    store.visitNote(note);

    store.removeMaterial(2);
    expect(useReaderStore.getState().practiceReturnIndex).toBe(0);
    store.removeMaterial(3);
    expect(useReaderStore.getState().practiceReturnIndex).toBeNull();
    store.resumePractice();
    expect(useReaderStore.getState().materials).toMatchObject([{ id: 1, selectedSectionIndex: 1 }]);
  });

  it("切换教材会清除临时返回位置，再次打开时保留笔记所在的阅读小节", () => {
    const store = useReaderStore.getState();
    const note = addSectionNote(1, "匹配规则");
    store.selectSection(0);
    store.visitNote(note);
    store.replaceBook(book, options);
    expect(useReaderStore.getState().practiceReturnIndex).toBeNull();
    const other = addSectionNote(1, "另一份笔记");
    store.selectSection(0);
    store.visitNote(other);
    store.openMaterial(1);
    store.resumePractice();
    expect(useReaderStore.getState().materials[0]).toMatchObject({
      id: 1,
      selectedSectionIndex: 1,
    });
  });

  it("手动换节、选题或更换题库后不再跳回之前的练习", () => {
    const store = useReaderStore.getState();
    const note = addSectionNote(0, "默认路由");
    store.selectSection(1);
    store.visitNote(note);
    store.selectSection(2);
    store.resumePractice();
    expect(useReaderStore.getState().materials[0]?.selectedSectionIndex).toBe(2);
    store.selectSection(1);
    store.visitNote(note);
    store.selectQuestion(2);
    store.resumePractice();
    expect(useReaderStore.getState().materials[0]?.selectedSectionIndex).toBe(0);
    store.selectSection(1);
    store.visitNote(note);
    store.replaceQuiz({ ...routingQuiz, fileName: "新题库.json" });
    store.resumePractice();
    expect(useReaderStore.getState().materials[0]?.selectedSectionIndex).toBe(0);
  });
});

describe("简答题练习", () => {
  const options = { fileName: "路由.txt", quiz: routingQuiz };

  beforeEach(() => {
    useReaderStore.setState(useReaderStore.getInitialState());
    useReaderStore.getState().replaceBook(routingBook, options);
  });

  function currentPractice() {
    const current = useReaderStore.getState().materials[0];
    if (!current) {
      throw new Error("缺少当前教材");
    }
    return current.practice;
  }

  it("只接受本节有效页码和题号，空白草稿不能提交或自评", () => {
    const { selectQuestion, updateDraft, submitAnswer, assessAnswer } = useReaderStore.getState();
    selectQuestion(0);
    selectQuestion(1.5);
    selectQuestion(3);
    updateDraft(2, "其他小节的答案");
    updateDraft(99, "不存在的题号");
    updateDraft(1, " \n ");
    submitAnswer(1);
    assessAnswer(1, "correct");
    expect(currentPractice()).toEqual({
      pages: {},
      answers: { 1: { draft: " \n ", submitted: null, result: null, retrying: false } },
    });
    expect(practiceProgress(currentPractice())).toEqual({ completed: 0, mastered: 0 });
  });

  it("切换小节和教材后，按小节找回页码，按原题号找回作答、自评和草稿", () => {
    const store = useReaderStore.getState();
    store.updateDraft(1, "  没有更具体的路由\n匹配目的地址时。 ");
    store.submitAnswer(1);
    store.assessAnswer(1, "correct");
    store.selectQuestion(2);
    store.updateDraft(3, "0.0.0.0");
    store.selectSection(1);
    store.assessAnswer(1, "incorrect");
    store.updateDraft(2, "选 /16");
    store.submitAnswer(2);
    store.assessAnswer(2, "incorrect");
    store.selectSection(0);
    store.replaceBook(routingBook, options);
    expect(currentPractice()).toEqual({ pages: {}, answers: {} });
    store.openMaterial(1);

    expect(currentPractice().pages[3]).toBe(2);
    expect(currentPractice().answers).toMatchObject({
      1: { submitted: "  没有更具体的路由\n匹配目的地址时。 ", result: "correct" },
      2: { submitted: "选 /16", result: "incorrect" },
      3: { draft: "0.0.0.0", submitted: null },
    });
    expect(practiceProgress(currentPractice())).toEqual({ completed: 2, mastered: 1 });
  });

  it("重答以原文为草稿，取消时保留原作答、自评和进度，再次提交才清空自评", () => {
    const store = useReaderStore.getState();
    store.updateDraft(1, "首次作答");
    store.submitAnswer(1);
    expect(practiceProgress(currentPractice())).toEqual({ completed: 1, mastered: 0 });
    store.assessAnswer(1, "correct");
    store.retryAnswer(1);
    expect(currentPractice().answers[1]).toMatchObject({ draft: "首次作答", retrying: true });
    store.updateDraft(1, "这次不提交");
    expect(practiceProgress(currentPractice())).toEqual({ completed: 1, mastered: 1 });
    store.cancelRetry(1);
    expect(currentPractice().answers[1]).toEqual({
      draft: "",
      submitted: "首次作答",
      result: "correct",
      retrying: false,
    });
    store.retryAnswer(1);
    store.updateDraft(1, "补充说明");
    store.submitAnswer(1);
    expect(currentPractice().answers[1]).toMatchObject({
      submitted: "补充说明",
      result: null,
      retrying: false,
    });
    expect(practiceProgress(currentPractice())).toEqual({ completed: 1, mastered: 0 });
  });

  it("更换题库时只清空当前资料的练习记录", () => {
    const store = useReaderStore.getState();
    store.updateDraft(1, "第一份");
    store.replaceBook(routingBook, options);
    store.selectQuestion(2);
    store.updateDraft(3, "第二份");
    store.submitAnswer(3);
    store.replaceQuiz({ ...routingQuiz, fileName: "新题库.json" });
    expect(currentPractice()).toEqual({ pages: {}, answers: {} });
    store.openMaterial(1);
    expect(currentPractice().answers[1]?.draft).toBe("第一份");
  });

  it("重新选择原题库保留练习记录，同名文件修改参考答案后重新开始", () => {
    const store = useReaderStore.getState();
    store.updateDraft(1, "第一次作答");
    store.submitAnswer(1);
    store.assessAnswer(1, "correct");
    store.selectQuestion(2);
    store.updateDraft(3, "尚未提交");
    store.replaceQuiz(structuredClone(routingQuiz));
    expect(currentPractice().pages[3]).toBe(2);
    expect(currentPractice().answers[1]?.result).toBe("correct");
    expect(currentPractice().answers[3]?.draft).toBe("尚未提交");

    store.replaceQuiz({
      ...routingQuiz,
      questions: routingQuiz.questions.map((item) => ({ ...item, referenceAnswer: "修订答案" })),
    });
    expect(currentPractice()).toEqual({ pages: {}, answers: {} });
  });
});

describe("客观题练习", () => {
  const choice = {
    type: "single_choice",
    number: 1,
    section: "1.1 默认路由",
    sectionStartLine: 3,
    prompt: "IPv4 默认路由的前缀是什么？",
    options: { A: "0.0.0.0/0", B: "10.0.0.0/8" },
    answer: "A",
  } as const;
  const quiz = { fileName: "练习.json", questions: [choice] };

  beforeEach(() => {
    useReaderStore.setState(useReaderStore.getInitialState());
    useReaderStore.getState().replaceBook(routingBook, { fileName: "路由.txt", quiz });
  });

  it("单选未作答不能提交，自动判分不接受手动改评，重答后更新掌握进度", () => {
    const store = useReaderStore.getState();
    store.updateDraft(1, []);
    store.submitAnswer(1);
    expect(useReaderStore.getState().materials[0]?.practice.answers[1]?.submitted).toBeNull();
    store.updateDraft(1, ["B"]);
    store.submitAnswer(1);
    store.assessAnswer(1, "correct");
    expect(useReaderStore.getState().materials[0]?.practice.answers[1]).toMatchObject({
      submitted: ["B"],
      result: "incorrect",
    });
    store.retryAnswer(1);
    store.updateDraft(1, ["A"]);
    store.submitAnswer(1);
    const current = useReaderStore.getState().materials[0];
    expect(current?.practice.answers[1]).toMatchObject({ submitted: ["A"], result: "correct" });
    expect(current && practiceProgress(current.practice)).toEqual({ completed: 1, mastered: 1 });
  });

  it("重新导入同名题库时保留相同题目的练习，修改正确选项后清空旧记录", () => {
    const store = useReaderStore.getState();
    store.updateDraft(1, ["A"]);
    store.replaceQuiz(structuredClone(quiz));
    expect(useReaderStore.getState().materials[0]?.practice.answers[1]?.draft).toEqual(["A"]);
    store.replaceQuiz({ ...quiz, questions: [{ ...choice, answer: "B" }] });
    expect(useReaderStore.getState().materials[0]?.practice.answers).toEqual({});
  });
});
