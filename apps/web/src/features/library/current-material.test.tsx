import { parseBookFile } from "@pageloop/reader";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { assert, expect, it, vi } from "vitest";
import { browserEntry } from "../../data/persistence/lazy-material";
import { createPersistence } from "../../data/persistence/persistence";
import { useStudyStore } from "../../data/state/study-store";
import { readQuiz } from "../../shared/materials/read-quiz";
import { type CatalogEntry, selectCatalog } from "./catalog-entries";
import { CurrentMaterial } from "./current-material";

async function importMaterial() {
  useStudyStore.setState(useStudyStore.getInitialState());
  const book = await parseBookFile(new File(["1.1 路由\n第一段"], "网络.txt"));
  const quiz = await readQuiz(
    {
      name: "网络.json",
      source: JSON.stringify({
        questions: [{ section: "1.1 路由", prompt: "预览问题", referenceAnswer: "答案" }],
      }),
    },
    book,
  );
  return useStudyStore.getState().replaceBook(book, { fileName: "网络.txt", quiz });
}

function card(row: CatalogEntry) {
  return (
    <MemoryRouter>
      <CurrentMaterial
        material={row.material}
        info={row.book}
        label={row.label}
        summary={row.progress}
        target={undefined}
        recent
        multiple={false}
        ref={null}
        openLink={null}
        onUnavailable={vi.fn()}
      />
    </MemoryRouter>
  );
}

it("预览期间保存完成并释放教材，保留已显示的题目，关闭后再打开才重新读取", async () => {
  await importMaterial();
  const state = useStudyStore.getState();
  const item = state.materials[0];
  const row = selectCatalog(state)[0];
  assert(item?.book && row);
  const entry = browserEntry(item);
  assert(!entry.book);
  const read = vi.spyOn(entry, "preview");
  render(card(row));
  fireEvent.click(screen.getByRole("button", { name: /网络.json/ }));
  const table = screen.getByRole("table");
  act(() => useStudyStore.setState({ materials: [entry] }));
  expect(read).not.toHaveBeenCalled();
  expect(screen.getByRole("table")).toBe(table);
  expect(screen.getByText("预览问题")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  fireEvent.click(screen.getByRole("button", { name: /网络.json/ }));
  expect(await screen.findByText("预览问题")).toBeVisible();
  expect(read).toHaveBeenCalledTimes(1);
});

it("预览中完成题库更换，文件名和题目在下次打开时一起更新", async () => {
  await importMaterial();
  const state = useStudyStore.getState();
  const item = state.materials[0];
  const row = selectCatalog(state)[0];
  assert(item?.book && row);
  const next = await readQuiz(
    {
      name: "修订.json",
      source: JSON.stringify({
        questions: [{ section: "1.1 路由", prompt: "修订问题", referenceAnswer: "答案" }],
      }),
    },
    item.book,
  );
  const { rerender } = render(card(row));
  fireEvent.click(screen.getByRole("button", { name: /网络.json/ }));
  act(() => state.replaceQuiz(next, item.id));
  const changed = selectCatalog(useStudyStore.getState())[0];
  assert(changed);
  rerender(card(changed));
  expect(screen.getByRole("dialog")).toHaveTextContent("网络.json");
  expect(screen.getByText("预览问题")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  fireEvent.click(screen.getByRole("button", { name: /修订.json/ }));
  expect(screen.getByRole("dialog")).toHaveTextContent("修订.json");
  expect(screen.getByText("修订问题")).toBeVisible();
});

it("只读预览在弹窗内加载和释放，不替换清单条目或重算列表", async ({ onTestFinished }) => {
  const session = createPersistence(null, useStudyStore);
  onTestFinished(session.start());
  session.keepMaterial(await importMaterial());
  session.keepMaterial(null);
  const state = useStudyStore.getState();
  const item = state.materials[0];
  const rows = selectCatalog(state);
  const row = rows[0];
  assert(item && !item.book && row);
  const changed = vi.fn();
  onTestFinished(useStudyStore.subscribe(changed));
  render(card(row));
  fireEvent.click(screen.getByRole("button", { name: /网络.json/ }));
  expect(await screen.findByText("预览问题")).toBeVisible();
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(screen.queryByText("预览问题")).not.toBeInTheDocument();
  expect(item.loaded()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
  expect(selectCatalog(useStudyStore.getState())).toBe(rows);
});
