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
