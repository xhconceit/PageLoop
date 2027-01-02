import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { AiPromptDialog } from "./ai-prompt-dialog";

it("打开后才生成正文，复制不重复生成，重新打开使用最新内容", async () => {
  const user = userEvent.setup();
  const getContent = vi.fn(() => "第一次作答");
  const prompt = { title: "答题提示", description: "核对作答后复制。", getContent };
  render(<AiPromptDialog prompt={prompt} />);
  const trigger = screen.getByRole("button", { name: prompt.title });
  expect(getContent).not.toHaveBeenCalled();

  await user.click(trigger);
  expect(screen.getByRole("textbox")).toHaveValue("第一次作答");
  const generated = getContent.mock.calls.length;
  await user.click(screen.getByRole("button", { name: "复制提示词" }));
  expect(screen.getByRole("status")).toHaveTextContent("已复制");
  expect(await navigator.clipboard.readText()).toBe("第一次作答");
  expect(getContent).toHaveBeenCalledTimes(generated);

  await user.keyboard("{Escape}");
  getContent.mockReturnValue("修改后的作答");
  await user.click(trigger);
  expect(screen.getByRole("textbox")).toHaveValue("修改后的作答");
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
