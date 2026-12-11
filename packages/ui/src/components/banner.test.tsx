import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Banner } from "./banner";

describe("Banner", () => {
  it("success 默认使用 status 角色与勾号图标，error 默认使用 alert 角色与叉号图标", () => {
    render(
      <>
        <Banner variant="success">保存成功。</Banner>
        <Banner variant="error">导入失败，请检查题库格式。</Banner>
      </>,
    );

    const success = screen.getByRole("status");
    expect(success).toHaveTextContent("保存成功。");
    expect(success).toHaveAttribute("data-variant", "success");
    expect(success.querySelector('[data-slot="icon"]')).toHaveAttribute("data-name", "check");

    const error = screen.getByRole("alert");
    expect(error).toHaveTextContent("导入失败，请检查题库格式。");
    expect(error).toHaveAttribute("data-variant", "error");
    expect(error.querySelector('[data-slot="icon"]')).toHaveAttribute("data-name", "x");
  });

  it("显式传入 role 时覆盖默认的播报角色", () => {
    render(
      <Banner variant="error" role="status">
        离线模式下暂缓同步。
      </Banner>,
    );

    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("离线模式下暂缓同步。");
    expect(banner).toHaveAttribute("data-variant", "error");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
