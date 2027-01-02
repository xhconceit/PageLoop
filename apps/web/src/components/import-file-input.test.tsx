import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { expect, expectTypeOf, it, vi } from "vitest";
import { ImportFileInput } from "./import-file-input";

it("单选和多选分别接收文件和文件数组", () => {
  type Props = ComponentProps<typeof ImportFileInput>;
  type Single = { ref: null; label: string; accept: string; onPick: (file: File) => void };
  type Batch = { ref: null; label: string; accept: string; onPick: (files: File[]) => void };
  expectTypeOf<Single>().toExtend<Props>();
  expectTypeOf<Batch & { multiple: true }>().toExtend<Props>();
  expectTypeOf<Single & { multiple: true }>().not.toExtend<Props>();
  expectTypeOf<Batch>().not.toExtend<Props>();
});

it("只接受调用方指定的文件类型，允许连续两次选择同一文件", async () => {
  const user = userEvent.setup();
  const pick = vi.fn();
  render(<ImportFileInput ref={null} label="选择文本" accept=".txt" onPick={pick} />);
  const input = screen.getByLabelText("选择文本");
  await user.upload(input, new File(["{}"], "题库.json"));
  expect(pick).not.toHaveBeenCalled();
  const file = new File(["正文"], "教材.txt");
  await user.upload(input, file);
  await user.upload(input, file);
  expect(pick).toHaveBeenCalledTimes(2);
  expect(pick).toHaveBeenLastCalledWith(file);
});

it("多选一次返回所有文件，保持选择顺序", async () => {
  const user = userEvent.setup();
  const pick = vi.fn();
  const files = [new File(["教材"], "教材.txt"), new File(["{}"], "题库.json")];
  render(
    <ImportFileInput ref={null} multiple label="选择资料" accept=".txt,.json" onPick={pick} />,
  );
  await user.upload(screen.getByLabelText("选择资料"), files);
  expect(pick).toHaveBeenCalledExactlyOnceWith(files);
});
