import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { useReadingSource } from "./use-reading-source";

function Page({ loading, pageKey = "1-page" }: { loading: boolean; pageKey?: string }) {
  const { connectText, passage, locate } = useReadingSource(
    null,
    pageKey,
    "",
    loading ? "pending" : "failed",
    { id: 1, selectedSectionIndex: 0 },
  );
  return (
    <>
      <button type="button" onClick={() => locate({ start: 0, end: 1 })}>
        查看摘录
      </button>
      <section aria-label="原文" ref={connectText} tabIndex={-1}>
        {loading ? <p>加载中</p> : <div ref={passage} />}
      </section>
      <input aria-label="笔记" />
    </>
  );
}

it("换页后复位正文滚动，上一页延迟到达的定位不会改变新页位置", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<Page loading />);
  const scroll = screen.getByRole("region", { name: "原文" });
  await user.click(screen.getByRole("button", { name: "查看摘录" }));
  scroll.scrollTop = 130;
  scroll.scrollLeft = 90;
  rerender(<Page loading pageKey="2-page" />);
  expect(scroll.scrollTop).toBe(0);
  expect(scroll.scrollLeft).toBe(0);
  scroll.scrollTop = 40;
  rerender(<Page loading={false} pageKey="2-page" />);
  expect(scroll.scrollTop).toBe(40);
});

it("PDF 等待文字层时已转去编辑，回退正文定位到页首也不抢走输入焦点", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<Page loading />);
  const scroll = screen.getByRole("region", { name: "原文" });
  scroll.scrollTop = 80;
  await user.click(screen.getByRole("button", { name: "查看摘录" }));
  expect(scroll).toHaveFocus();
  expect(scroll.scrollTop).toBe(80);
  const input = screen.getByRole("textbox", { name: "笔记" });
  await user.tab();
  expect(input).toHaveFocus();

  rerender(<Page loading={false} />);
  expect(scroll.scrollTop).toBe(0);
  expect(input).toHaveFocus();
});
