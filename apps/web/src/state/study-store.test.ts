import { practiceSummary } from "@pageloop/quiz/practice";
import type { Textbook } from "@pageloop/reader";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportedQuiz } from "./material";
import { activeQuestion } from "./selectors";
import { useStudyStore } from "./study-store";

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

describe("useStudyStore", () => {
  beforeEach(() => {
    useStudyStore.setState(useStudyStore.getInitialState());
  });

  it("独立练习不改变教材位置，教材翻节不打断作答，同号的两种章节各记题序", () => {
    const store = useStudyStore.getState();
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
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      selectedSectionIndex: 1,
      practice: {
        pages: { 3: 1 },
        independent: { activeGroup: 3, pages: { 3: 2 } },
        answers: { 4: { draft: "草稿" } },
      },
    });
    store.selectSection(0);
    const current = useStudyStore.getState().materials[0];
    expect(current?.book && activeQuestion(current)?.number).toBe(4);
    store.submitAnswer(4);
    store.assessAnswer(4, "incorrect");
    store.jumpToQuestion(2);
    store.updateDraft(4, "过期操作");
    const linked = useStudyStore.getState().materials[0];
    expect(linked?.book && activeQuestion(linked)?.number).toBe(2);
    expect(linked?.selectedSectionIndex).toBe(1);
    expect(linked?.practice.answers[4]).toMatchObject({
      submitted: "草稿",
      result: "incorrect",
      draft: "",
    });
  });

  it("按原题号跳转到交错排列的题目，恢复小节内页码且不清空其他小节草稿", () => {
    const { replaceBook, jumpToQuestion, updateDraft } = useStudyStore.getState();
    replaceBook(routingBook, { fileName: "路由.txt", quiz: routingQuiz });
    jumpToQuestion(2);
    updateDraft(2, "选 /16");
    jumpToQuestion(3);
    const material = useStudyStore.getState().materials[0];
    expect(material?.selectedSectionIndex).toBe(0);
    expect(material?.book && activeQuestion(material)).toEqual(routingQuiz.questions[2]);
    expect(material?.practice.pages).toEqual({ 3: 2, 7: 1 });
    expect(material?.practice.answers[2]?.draft).toBe("选 /16");
    jumpToQuestion(9);
    expect(useStudyStore.getState().materials[0]).toBe(material);
  });

  it("空资料库忽略打开、切换小节和替换题库的请求", () => {
    const { openMaterial, selectSection, replaceQuiz } = useStudyStore.getState();
    openMaterial(1);
    selectSection(1);
    replaceQuiz(routingQuiz);
    expect(useStudyStore.getState().materials).toEqual([]);
  });

  it("从历史记录恢复阅读目标，按 ID 更新作答、正文和笔记，保留最近打开顺序", () => {
    const store = useStudyStore.getState();
    store.replaceBook(routingBook);
    store.replaceBook(routingBook, { fileName: "副本.txt", quiz: routingQuiz });
    const recent = useStudyStore.getState().materials[0];
    store.openMaterial(1, "history");
    expect(useStudyStore.getState().materials[0]).toBe(recent);
    expect(useStudyStore.getState().currentMaterialId).toBe(1);
    store.replaceQuiz(routingQuiz);
    store.selectQuestion(2);
    store.updateDraft(3, "甲的草稿");
    store.jumpToQuestion(2);
    store.selectSection(0);
    store.rememberPosition(1, 0, { top: 100, left: 0 });
    store.rememberPosition(2, 0, { top: 500, left: 0 });
    store.toggleTextMark("highlight", { start: 0, end: 2 });
    store.setNoteDraft(1, 0, null, "笔记草稿");
    store.setNoteDraft(2, 0, null, "已过期");
    store.saveNote(null, "甲的笔记");
    expect(useStudyStore.getState().noteDrafts).toEqual({
      1: [{ content: "笔记草稿", sectionIndex: 0, range: null }],
    });
    const [other, current] = useStudyStore.getState().materials;
    expect(other).toBe(recent);
    expect(current).toMatchObject({
      id: 1,
      quiz: routingQuiz,
      selectedSectionIndex: 0,
      practice: { answers: { 3: { draft: "甲的草稿" } }, pages: { 3: 2, 7: 1 } },
      readingPosition: { top: 100, left: 0 },
      marks: { 0: { highlight: [{ start: 0, end: 2 }] } },
      notes: [{ content: "甲的笔记" }],
    });
    store.openMaterial(1);
    expect(useStudyStore.getState().materials).toEqual([current, recent]);
    store.openMaterial(2, "history");
    store.openMaterial(1);
    expect(useStudyStore.getState().currentMaterialId).toBe(1);
  });

  it("移除当前教材不会将延迟到达的操作转给其他教材", () => {
    const store = useStudyStore.getState();
    store.replaceBook(routingBook);
    store.replaceBook(routingBook);
    const remaining = useStudyStore.getState().materials[1];
    store.removeMaterial(2);
    store.selectSection(1);
    store.saveNote(null, "已过期");
    expect(useStudyStore.getState().materials[0]).toBe(remaining);
    expect(useStudyStore.getState().currentMaterialId).toBeNull();
  });

  it("一次更新资料名称、文件和配套题库，保留教材原标题", () => {
    const updates: string[] = [];
    const unsubscribe = useStudyStore.subscribe((state) => {
      updates.push(state.materials[0]?.materialName ?? "");
    });
    useStudyStore.getState().replaceBook(routingBook, {
      fileName: "网络.txt",
      name: " 网络复习 ",
      quiz: routingQuiz,
    });
    unsubscribe();

    expect(updates).toEqual(["网络复习"]);
    expect(useStudyStore.getState().materials).toEqual([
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
    const { replaceBook, selectSection, replaceQuiz, openMaterial } = useStudyStore.getState();
    replaceBook(routingBook);
    selectSection(1);
    replaceQuiz(routingQuiz);
    replaceBook(switchingBook, { fileName: "交换.txt" });

    expect(useStudyStore.getState().materials[0]).toMatchObject({
      id: 2,
      book: switchingBook,
      materialName: "交换基础",
      quiz: null,
      selectedSectionIndex: 0,
    });

    openMaterial(1);
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      book: routingBook,
      quiz: routingQuiz,
      selectedSectionIndex: 1,
    });
    replaceBook(switchingBook);
    openMaterial(2);
    expect(useStudyStore.getState().materials.map((item) => item.id)).toEqual([2, 3, 1]);
  });

  it("重复导入同名文件时，切换小节和更换题库仅影响当前一份", () => {
    const { replaceBook, selectSection, replaceQuiz, openMaterial } = useStudyStore.getState();
    const options = { fileName: "网络.txt", name: "网络复习" };
    replaceBook(routingBook, options);
    replaceBook(routingBook, options);
    openMaterial(1);
    selectSection(1);
    replaceQuiz(routingQuiz);
    openMaterial(2);

    expect(useStudyStore.getState().materials).toMatchObject([
      { id: 2, selectedSectionIndex: 0, quiz: null },
      { id: 1, selectedSectionIndex: 1, quiz: routingQuiz },
    ]);
  });

  it("只移除指定的同名教材，保留其余教材的最近打开顺序和学习记录", () => {
    const store = useStudyStore.getState();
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

    expect(useStudyStore.getState().materials).toMatchObject([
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
    const store = useStudyStore.getState();
    store.replaceBook(routingBook);
    store.replaceBook(switchingBook);
    store.removeMaterial(1);
    store.replaceBook(routingBook);
    expect(useStudyStore.getState().materials.map((item) => item.id)).toEqual([3, 2]);

    store.removeMaterial(3);
    store.removeMaterial(2);
    expect(useStudyStore.getState().materials).toEqual([]);
    store.replaceBook(routingBook);
    store.replaceQuiz(routingQuiz, 1);
    store.removeMaterial(1);
    expect(useStudyStore.getState().materials).toMatchObject([{ id: 4, quiz: null }]);
  });

  it("给选中资料换题库不会改变最近打开顺序或清空另一本书的练习", () => {
    const { replaceBook, replaceQuiz, updateDraft } = useStudyStore.getState();
    replaceBook(routingBook);
    replaceBook(routingBook, { fileName: "副本.txt", quiz: routingQuiz });
    updateDraft(1, "保留草稿");
    replaceQuiz({ ...routingQuiz, fileName: "其他.json" }, 1);
    expect(useStudyStore.getState().materials).toMatchObject([
      {
        id: 2,
        quiz: { fileName: "路由选择入门.json" },
        practice: { answers: { 1: { draft: "保留草稿" } } },
      },
      { id: 1, quiz: { fileName: "其他.json" } },
    ]);
  });

  it("无效资料编号和越界小节不会改变当前阅读位置", () => {
    const { replaceBook, selectSection, openMaterial } = useStudyStore.getState();
    replaceBook(routingBook);
    selectSection(1);
    openMaterial(999);
    selectSection(-1);
    selectSection(0.5);
    selectSection(2);
    expect(useStudyStore.getState().materials).toMatchObject([{ id: 1, selectedSectionIndex: 1 }]);
  });

  it("标注和笔记按资料与小节隔离，更换题库后保留原有内容", () => {
    const { replaceBook, selectSection, replaceQuiz, openMaterial, toggleTextMark, saveNote } =
      useStudyStore.getState();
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
    expect(useStudyStore.getState().materials[0]).toMatchObject({ marks: {}, notes: [] });
    openMaterial(1);
    const material = useStudyStore.getState().materials[0];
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
    useStudyStore.setState(useStudyStore.getInitialState());
    useStudyStore.getState().replaceBook(book, options);
  });

  function addSectionNote(index: number, content: string) {
    const store = useStudyStore.getState();
    store.selectSection(index);
    store.saveNote(null, content);
    const note = useStudyStore.getState().materials[0]?.notes[0];
    if (!note) {
      throw new Error("未保存整节笔记");
    }
    return note;
  }

  it("从列表编辑其他节的笔记时，保持阅读位置和笔记顺序，并忽略空白和过期编辑", () => {
    const store = useStudyStore.getState();
    const first = addSectionNote(0, "原笔记");
    store.saveNote({ start: 0, end: 4 }, "摘录");
    const second = addSectionNote(1, "另一节");
    store.editNote(first, " \n ");
    expect(useStudyStore.getState().materials[0]?.notes[2]?.content).toBe("原笔记");
    store.editNote(first, "  修订笔记  ");
    store.editNote(first, "过期内容");
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      selectedSectionIndex: 1,
      notes: [
        second,
        { sectionIndex: 0, range: { start: 0, end: 4 }, content: "摘录" },
        { sectionIndex: 0, range: null, content: "修订笔记" },
      ],
    });
  });

  it("另一份教材中内容和位置完全相同的笔记也不能被误编辑或跳转", () => {
    const store = useStudyStore.getState();
    const old = addSectionNote(1, "同名笔记");
    store.replaceBook(book, options);
    addSectionNote(1, "同名笔记");
    store.selectSection(0);
    store.visitNote(old);
    store.editNote(old, "误写");
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      selectedSectionIndex: 0,
      notes: [{ sectionIndex: 1, content: "同名笔记" }],
    });
  });

  it("连续定位多条笔记后，切回练习仍是起初的小节、题号和草稿", () => {
    const store = useStudyStore.getState();
    const other = addSectionNote(1, "匹配规则");
    const summary = addSectionNote(2, "小结");
    store.selectSection(0);
    store.selectQuestion(2);
    store.updateDraft(3, "未完的草稿");
    const position = { top: 316000, left: 0 };
    store.rememberPosition(1, 0, position);
    expect(useStudyStore.getState().materials[0]?.readingPosition).toEqual(position);
    store.visitNote(other);
    expect(useStudyStore.getState().materials[0]?.selectedSectionIndex).toBe(1);
    store.rememberPosition(1, 1, { top: 721000, left: 0 });
    store.visitNote(summary);
    expect(useStudyStore.getState().materials[0]?.selectedSectionIndex).toBe(2);
    store.resumePractice();
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      selectedSectionIndex: 0,
      readingPosition: position,
      practice: { pages: { 3: 2 }, answers: { 3: { draft: "未完的草稿" } } },
    });
    expect(useStudyStore.getState().practiceReturn).toBeNull();
  });

  it("从无题小节跳转，切回练习时留在笔记所在节", () => {
    const store = useStudyStore.getState();
    const note = addSectionNote(1, "匹配规则");
    store.selectSection(2);
    store.visitNote(note);
    store.resumePractice();
    expect(useStudyStore.getState().materials[0]?.selectedSectionIndex).toBe(1);
  });

  it("移除其他教材保留练习返回位置，移除当前教材后不把返回位置带到下一本", () => {
    const store = useStudyStore.getState();
    store.selectSection(1);
    store.replaceBook(switchingBook);
    store.replaceBook(book, options);
    const note = addSectionNote(1, "匹配规则");
    store.selectSection(0);
    store.visitNote(note);

    store.removeMaterial(2);
    expect(useStudyStore.getState().practiceReturn).toEqual({
      selectedSectionIndex: 0,
      readingPosition: undefined,
    });
    store.removeMaterial(3);
    expect(useStudyStore.getState().practiceReturn).toBeNull();
    store.resumePractice();
    expect(useStudyStore.getState().materials).toMatchObject([{ id: 1, selectedSectionIndex: 1 }]);
  });

  it("移除当前教材时一次性通知清单、阅读目标、草稿和练习返回位置的变化", () => {
    const store = useStudyStore.getState();
    const note = addSectionNote(1, "匹配规则");
    store.selectSection(0);
    store.visitNote(note);
    store.setNoteDraft(1, 1, null, "尚未保存");
    const listener = vi.fn();
    const stop = useStudyStore.subscribe(listener);
    store.removeMaterial(1);
    stop();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        materials: [],
        lastRemovedId: 1,
        currentMaterialId: null,
        practiceReturn: null,
        noteDrafts: {},
      }),
      expect.objectContaining({
        currentMaterialId: 1,
        practiceReturn: expect.objectContaining({ selectedSectionIndex: 0 }),
        noteDrafts: { 1: [expect.objectContaining({ content: "尚未保存" })] },
      }),
    );
  });

  it("切换教材会清除临时返回位置，再次打开时保留笔记所在的阅读小节", () => {
    const store = useStudyStore.getState();
    const note = addSectionNote(1, "匹配规则");
    store.selectSection(0);
    store.visitNote(note);
    store.replaceBook(book, options);
    expect(useStudyStore.getState().practiceReturn).toBeNull();
    const other = addSectionNote(1, "另一份笔记");
    store.selectSection(0);
    store.visitNote(other);
    store.openMaterial(1);
    store.resumePractice();
    expect(useStudyStore.getState().materials[0]).toMatchObject({
      id: 1,
      selectedSectionIndex: 1,
    });
  });

  it("手动换节、选题或更换题库后不再跳回之前的练习", () => {
    const store = useStudyStore.getState();
    const note = addSectionNote(0, "默认路由");
    store.selectSection(1);
    store.visitNote(note);
    store.selectSection(2);
    store.resumePractice();
    expect(useStudyStore.getState().materials[0]?.selectedSectionIndex).toBe(2);
    store.selectSection(1);
    store.visitNote(note);
    store.selectQuestion(2);
    store.resumePractice();
    expect(useStudyStore.getState().materials[0]?.selectedSectionIndex).toBe(0);
    store.selectSection(1);
    store.visitNote(note);
    store.replaceQuiz({ ...routingQuiz, fileName: "新题库.json" });
    store.resumePractice();
    expect(useStudyStore.getState().materials[0]?.selectedSectionIndex).toBe(0);
  });
});

describe("简答题练习", () => {
  const options = { fileName: "路由.txt", quiz: routingQuiz };

  beforeEach(() => {
    useStudyStore.setState(useStudyStore.getInitialState());
    useStudyStore.getState().replaceBook(routingBook, options);
  });

  function currentPractice() {
    const current = useStudyStore.getState().materials[0];
    if (!current) {
      throw new Error("缺少当前教材");
    }
    return current.practice;
  }

  function currentSummary() {
    return practiceSummary(currentPractice(), routingQuiz.questions.length);
  }

  it("只接受本节有效页码和题号，空白草稿不能提交或自评", () => {
    const { selectQuestion, updateDraft, submitAnswer, assessAnswer } = useStudyStore.getState();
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
    expect(currentSummary()).toEqual({
      completed: 0,
      mastered: 0,
      mistakes: 0,
      hasDraft: false,
      finished: false,
    });
  });

  it("切换小节和教材后，按小节找回页码，按原题号找回作答、自评和草稿", () => {
    const store = useStudyStore.getState();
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
    expect(currentSummary()).toEqual({
      completed: 2,
      mastered: 1,
      mistakes: 1,
      hasDraft: true,
      finished: false,
    });
  });

  it("重答以原文为草稿，取消时保留原作答、自评和进度，再次提交才清空自评", () => {
    const store = useStudyStore.getState();
    store.updateDraft(1, "首次作答");
    store.submitAnswer(1);
    expect(currentSummary()).toEqual({
      completed: 1,
      mastered: 0,
      mistakes: 0,
      hasDraft: false,
      finished: false,
    });
    store.assessAnswer(1, "correct");
    store.retryAnswer(1);
    expect(currentPractice().answers[1]).toMatchObject({ draft: "首次作答", retrying: true });
    store.updateDraft(1, "这次不提交");
    expect(currentSummary()).toEqual({
      completed: 1,
      mastered: 1,
      mistakes: 0,
      hasDraft: true,
      finished: false,
    });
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
    expect(currentSummary()).toEqual({
      completed: 1,
      mastered: 0,
      mistakes: 0,
      hasDraft: false,
      finished: false,
    });
  });

  it("更换题库时只清空当前资料的练习记录", () => {
    const store = useStudyStore.getState();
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

  it("原题库已变时拒绝旧确认，保留新题库和当前作答", () => {
    const store = useStudyStore.getState();
    const next = { ...routingQuiz, fileName: "待确认.json" };
    const newer = { ...routingQuiz, fileName: "已更换.json" };
    store.replaceQuiz(newer);
    store.updateDraft(1, "新的作答");
    store.replaceQuiz({ previous: routingQuiz, next });
    expect(useStudyStore.getState().materials[0]?.quiz).toBe(newer);
    expect(currentPractice().answers[1]?.draft).toBe("新的作答");
  });

  it("重新选择原题库保留练习记录，同名文件修改参考答案后重新开始", () => {
    const store = useStudyStore.getState();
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
    useStudyStore.setState(useStudyStore.getInitialState());
    useStudyStore.getState().replaceBook(routingBook, { fileName: "路由.txt", quiz });
  });

  it("单选未作答不能提交，自动判分不接受手动改评，重答后更新掌握进度", () => {
    const store = useStudyStore.getState();
    store.updateDraft(1, []);
    store.submitAnswer(1);
    expect(useStudyStore.getState().materials[0]?.practice.answers[1]?.submitted).toBeNull();
    store.updateDraft(1, ["B"]);
    store.submitAnswer(1);
    store.assessAnswer(1, "correct");
    expect(useStudyStore.getState().materials[0]?.practice.answers[1]).toMatchObject({
      submitted: ["B"],
      result: "incorrect",
    });
    store.retryAnswer(1);
    store.updateDraft(1, ["A"]);
    store.submitAnswer(1);
    const current = useStudyStore.getState().materials[0];
    expect(current?.practice.answers[1]).toMatchObject({ submitted: ["A"], result: "correct" });
    expect(current && practiceSummary(current.practice, quiz.questions.length)).toEqual({
      completed: 1,
      mastered: 1,
      mistakes: 0,
      hasDraft: false,
      finished: true,
    });
  });

  it("重新导入同名题库时保留相同题目的练习，修改正确选项后清空旧记录", () => {
    const store = useStudyStore.getState();
    store.updateDraft(1, ["A"]);
    store.replaceQuiz(structuredClone(quiz));
    expect(useStudyStore.getState().materials[0]?.practice.answers[1]?.draft).toEqual(["A"]);
    store.replaceQuiz({ ...quiz, questions: [{ ...choice, answer: "B" }] });
    expect(useStudyStore.getState().materials[0]?.practice.answers).toEqual({});
  });
});
