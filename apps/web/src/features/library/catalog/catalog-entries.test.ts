import { parseBookFile } from "@pageloop/reader";
import { assert, expect, it } from "vitest";
import { createPersistence } from "../../../data/persistence/persistence";
import { useStudyStore } from "../../../data/state/study-store";
import { readQuiz } from "../../../shared/materials/read-quiz";
import { selectCatalog } from "./catalog-entries";

async function importMaterial() {
  useStudyStore.setState(useStudyStore.getInitialState());
  const book = await parseBookFile(new File(["1.1 路由\n第一段"], "网络.txt"));
  const quiz = await readQuiz(
    {
      name: "网络.json",
      source: JSON.stringify({
        questions: [{ section: "1.1 路由", prompt: "问题", referenceAnswer: "答案" }],
      }),
    },
    book,
  );
  const id = useStudyStore.getState().replaceBook(book, { fileName: "网络.txt", quiz });
  return { id, book, quiz };
}

it("浏览器资料列表不持有教材和题目，返回后能从原件恢复作答", async ({ onTestFinished }) => {
  const session = createPersistence(null, useStudyStore);
  onTestFinished(session.start());
  const { id, book, quiz } = await importMaterial();
  session.keepMaterial(id);
  const before = selectCatalog(useStudyStore.getState());
  useStudyStore.getState().updateDraft(1, "保留的作答");
  const state = useStudyStore.getState();
  const rows = selectCatalog(state);
  expect(selectCatalog(state)).toBe(rows);
  expect(before[0]?.progress.hasDraft).toBe(false);
  expect(rows[0]?.progress.hasDraft).toBe(true);
  expect(rows[0]?.material).not.toHaveProperty("book");
  expect(rows[0]?.material.quiz).toEqual({ fileName: "网络.json" });

  session.keepMaterial(null);
  const item = useStudyStore.getState().materials[0];
  assert(item && !item.book);
  const released = selectCatalog(useStudyStore.getState());
  expect(released).toEqual(rows);
  expect(released[0]?.progress).toBe(rows[0]?.progress);
  const reopened = await item.load();
  expect(reopened.book).not.toBe(book);
  expect(reopened.book.sections).toEqual(book.sections);
  expect(reopened.quiz?.questions).not.toBe(quiz.questions);
  expect(reopened.quiz?.questions).toEqual(quiz.questions);
  expect(reopened.practice.answers[1]?.draft).toBe("保留的作答");
});

it("作答相同但题量不同时，按各自的题量判断是否完成", async () => {
  const { quiz } = await importMaterial();
  const { updateDraft, submitAnswer, assessAnswer } = useStudyStore.getState();
  updateDraft(1, "答案");
  submitAnswer(1);
  assessAnswer(1, "correct");
  const state = useStudyStore.getState();
  const item = state.materials[0];
  const question = quiz.questions[0];
  assert(item?.book && question);
  expect(selectCatalog(state)[0]?.progress.finished).toBe(true);
  const longer = { ...quiz, questions: [question, { ...question, number: 2 }] };
  const rows = selectCatalog({ ...state, materials: [{ ...item, quiz: longer }] });
  expect(rows[0]?.progress.finished).toBe(false);
  expect(rows[0]?.ratio).toBe(0.5);
});
