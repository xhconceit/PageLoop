import { Icon, iconNames } from "@pageloop/ui/components/icon";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

describe("Icon component", () => {
  it("默认使用 md（16px）和圆头线性描边，且对读屏隐藏", () => {
    const markup = renderToStaticMarkup(<Icon name="search" />);
    expect(markup).toContain('data-slot="icon"');
    expect(markup).toContain('data-name="search"');
    expect(markup).toContain('data-size="md"');
    expect(markup).toContain("size-4");
    expect(markup).toContain('fill="none"');
    expect(markup).toContain('stroke="currentColor"');
    expect(markup).toContain('stroke-width="1.5"');
    expect(markup).toContain('stroke-linecap="round"');
    expect(markup).toContain('stroke-linejoin="round"');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).not.toContain('role="img"');
  });

  it("按 size 输出对应尺寸类与 data-size", () => {
    for (const [size, cls] of [
      ["sm", "size-3.5"],
      ["md", "size-4"],
      ["lg", "size-5"],
      ["xl", "size-6"],
    ] as const) {
      const markup = renderToStaticMarkup(<Icon name="upload" size={size} />);
      expect(markup).toContain(`data-size="${size}"`);
      expect(markup).toContain(cls);
    }
  });

  it('传入 aria-label 或 aria-labelledby 时切换为 role="img" 并移除 aria-hidden', () => {
    const byLabel = renderToStaticMarkup(<Icon name="upload" aria-label="上传教材" />);
    expect(byLabel).toContain('role="img"');
    expect(byLabel).toContain('aria-label="上传教材"');
    expect(byLabel).not.toContain('aria-hidden="true"');

    const byLabelledBy = renderToStaticMarkup(<Icon name="check" aria-labelledby="done-title" />);
    expect(byLabelledBy).toContain('role="img"');
    expect(byLabelledBy).toContain('aria-labelledby="done-title"');
    expect(byLabelledBy).not.toContain('aria-hidden="true"');
  });

  it("支持自定义描边宽度", () => {
    const markup = renderToStaticMarkup(<Icon name="plus" strokeWidth={1.75} />);
    expect(markup).toContain('stroke-width="1.75"');
  });

  it("所有内置 iconNames 都能正常渲染", () => {
    for (const name of iconNames) {
      const markup = renderToStaticMarkup(<Icon name={name} />);
      expect(markup).toContain(`data-name="${name}"`);
    }
  });
});
