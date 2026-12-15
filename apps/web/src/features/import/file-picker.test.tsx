import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import { FilePicker } from "./file-picker";
import type { FileChoice } from "./prepare-import";

function QuizPicker() {
  const [file, setFile] = useState<FileChoice<string> | null>(() => new File([], "练习.json"));
  return <FilePicker kind="quiz" file={file} saved={[]} hint="选填" onSelect={setFile} />;
}

it("键盘移除题库后，焦点留在能重新选择题库的按钮上", async () => {
  const user = userEvent.setup();
  render(<QuizPicker />);

  await user.tab();
  expect(screen.getByRole("button", { name: "移除配套题库" })).toHaveFocus();
  await user.keyboard("{Enter}");

  expect(screen.queryByRole("button", { name: "移除配套题库" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "选择配套题库" })).toHaveFocus();
});

it("题库校验失败时选择文件和复用菜单都关联错误，修正后只保留提示", () => {
  const saved = [{ id: 1, name: "题库.json", source: "{}", materialName: "教材" }];
  const picker = (error?: string) => (
    <FilePicker
      kind="quiz"
      file={null}
      saved={saved}
      hint="选填"
      error={error}
      onSelect={() => {}}
    />
  );
  const { rerender } = render(picker("题目与教材不匹配"));
  const choose = screen.getByRole("button", { name: "选择配套题库" });
  const reuse = screen.getByRole("combobox", { name: "选择已有题库" });
  expect(choose).toHaveAccessibleDescription(/题目与教材不匹配/);
  expect(reuse).toHaveAccessibleDescription(/题目与教材不匹配/);
  expect(reuse).toBeInvalid();
  rerender(picker());
  expect(choose).toHaveAccessibleDescription("选填");
  expect(reuse).toHaveAccessibleDescription("选填");
  expect(reuse).toBeValid();
});
