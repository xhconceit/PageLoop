import { createPracticeSession } from "@pageloop/quiz/practice";
import { parseTextbook } from "@pageloop/reader";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { LibraryMaterial } from "../data/state/material";
import { MaterialLoader } from "./material-loader";

const material: LibraryMaterial = {
  id: 1,
  materialName: "教材",
  bookFileName: "教材.txt",
  book: parseTextbook("1.1 默认路由\n正文", "教材"),
  quiz: null,
  selectedSectionIndex: 0,
  practice: createPracticeSession(),
  marks: {},
  notes: [],
};

it("读取失败后换资料会自动加载，切回原资料也能重新读取", async () => {
  const first = vi
    .fn()
    .mockRejectedValueOnce(new Error("原件不可用"))
    .mockResolvedValueOnce(material);
  const second = vi.fn().mockResolvedValue({ ...material, id: 2 });
  const loaded = vi.fn();
  const { rerender } = render(<MaterialLoader load={first} onLoaded={loaded} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("原件不可用");

  await act(async () => rerender(<MaterialLoader load={second} onLoaded={loaded} />));
  expect(second).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(loaded).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2 }));

  await act(async () => rerender(<MaterialLoader load={first} onLoaded={loaded} />));
  expect(first).toHaveBeenCalledTimes(2);
  expect(loaded).toHaveBeenLastCalledWith(material);
});

it("切换资料后，旧请求的错误不能覆盖新结果", async () => {
  let fail: (cause: Error) => void = () => {};
  const pending = new Promise<LibraryMaterial>((_, reject) => {
    fail = reject;
  });
  const first = vi.fn((_signal: AbortSignal) => pending);
  const loaded = vi.fn();
  const { rerender } = render(<MaterialLoader load={first} onLoaded={loaded} />);
  await act(async () => rerender(<MaterialLoader load={async () => material} onLoaded={loaded} />));
  expect(first.mock.calls[0]?.[0].aborted).toBe(true);
  await act(async () => fail(new Error("旧资料读取失败")));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(loaded).toHaveBeenCalledExactlyOnceWith(material);
});

it("更新接收结果的回调不会重新读取，关闭后忽略迟到的结果", async () => {
  let finish: (result: LibraryMaterial) => void = () => {};
  const pending = new Promise<LibraryMaterial>((resolve) => {
    finish = resolve;
  });
  const load = vi.fn((_signal: AbortSignal) => pending);
  const first = vi.fn();
  const latest = vi.fn();
  const { rerender, unmount } = render(<MaterialLoader load={load} onLoaded={first} />);
  rerender(<MaterialLoader load={load} onLoaded={latest} />);
  expect(load).toHaveBeenCalledTimes(1);
  unmount();
  expect(load.mock.calls[0]?.[0].aborted).toBe(true);
  await act(async () => finish(material));
  expect(first).not.toHaveBeenCalled();
  expect(latest).not.toHaveBeenCalled();
});

it("读取失败后用键盘重试，成功结果只交给当前调用方一次", async () => {
  const user = userEvent.setup();
  const load = vi.fn().mockRejectedValueOnce(new Error("读取失败")).mockResolvedValueOnce(material);
  const loaded = vi.fn();
  render(<MaterialLoader load={load} onLoaded={loaded} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("读取失败");
  expect(loaded).not.toHaveBeenCalled();
  await user.tab();
  expect(screen.getByRole("button", { name: "重新读取" })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(load).toHaveBeenCalledTimes(2);
  expect(loaded).toHaveBeenCalledExactlyOnceWith(material);
});
