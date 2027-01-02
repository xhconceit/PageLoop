import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ErrorBoundary } from "./error-boundary";

function Preview({ failed }: { failed: boolean }) {
  if (failed) {
    throw new Error("内部错误详情");
  }
  return <p>预览内容</p>;
}

function Editor({ failed }: { failed: boolean }) {
  return (
    <>
      <input aria-label="笔记" />
      <ErrorBoundary
        fallback={({ retry, retryRef }) => (
          <button ref={retryRef} type="button" onClick={retry}>
            重新预览
          </button>
        )}
      >
        <Preview failed={failed} />
      </ErrorBoundary>
    </>
  );
}

it("局部错误使用调用方的提示，重试只恢复边界内的内容", async () => {
  const user = userEvent.setup();
  const caught = vi.fn();
  const { rerender } = render(<Editor failed={false} />, { onCaughtError: caught });
  await user.type(screen.getByRole("textbox"), "未完成的笔记");
  await act(async () => rerender(<Editor failed />));
  expect(caught).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "重新预览" })).toHaveFocus();
  expect(screen.queryByText("内部错误详情")).toBeNull();
  expect(screen.queryByText("预览内容")).toBeNull();

  rerender(<Editor failed={false} />);
  await user.keyboard("{Enter}");
  expect(screen.getByText("预览内容")).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("未完成的笔记");
});
