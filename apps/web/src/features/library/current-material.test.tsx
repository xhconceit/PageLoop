import { parseBookFile } from "@pageloop/reader";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { assert, expect, it, vi } from "vitest";
import { readQuiz } from "../../materials/read-quiz";
import { createPersistence } from "../../persistence/persistence";
import { useStudyStore } from "../../state/study-store";
import { selectCatalog } from "./catalog-entries";
import { CurrentMaterial } from "./current-material";

it("只读预览在弹窗内加载和释放，不替换清单条目或重算列表", async ({ onTestFinished }) => {
  const session = createPersistence(null, useStudyStore);
  onTestFinished(session.start());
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
  const id = useStudyStore.getState().replaceBook(book, { fileName: "网络.txt", quiz });
  session.keepMaterial(id);
  session.keepMaterial(null);
  const state = useStudyStore.getState();
  const item = state.materials[0];
  const rows = selectCatalog(state);
  const row = rows[0];
  assert(item && !item.book && row);
  const changed = vi.fn();
  onTestFinished(useStudyStore.subscribe(changed));
  render(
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
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: /网络.json/ }));
  expect(await screen.findByText("预览问题")).toBeVisible();
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(screen.queryByText("预览问题")).not.toBeInTheDocument();
  expect(item.loaded()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
  expect(selectCatalog(useStudyStore.getState())).toBe(rows);
});
