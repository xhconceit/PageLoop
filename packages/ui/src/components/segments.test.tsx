import { Segment, Segments } from "@pageloop/ui/components/segments";
import { Tabs, TabsList, TabsTrigger } from "@pageloop/ui/components/tabs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

describe("Segments size and shape props", () => {
  it("默认使用 solid、md 与 pill", () => {
    const markup = renderToStaticMarkup(
      <Segments defaultValue="日" role="group" aria-label="周期">
        <Segment value="日">日</Segment>
        <Segment value="周">周</Segment>
      </Segments>,
    );
    expect(markup).toContain('data-variant="solid"');
    expect(markup).toContain('data-size="md"');
    expect(markup).toContain('data-shape="pill"');
    expect(markup).toContain("rounded-pill");
    expect(markup).toContain("text-xs");
  });

  it("支持独立组合 variant、size 与 shape", () => {
    const markup = renderToStaticMarkup(
      <Segments
        variant="elevated"
        size="sm"
        shape="rect"
        defaultValue="画笔"
        role="group"
        aria-label="工具"
      >
        <Segment value="画笔">画笔</Segment>
        <Segment value="橡皮">橡皮</Segment>
      </Segments>,
    );
    expect(markup).toContain('data-variant="elevated"');
    expect(markup).toContain('data-size="sm"');
    expect(markup).toContain('data-shape="rect"');
    expect(markup).toContain("rounded-md");
    expect(markup).toContain("rounded-sm");
    expect(markup).toContain("text-xxs");
    expect(markup).not.toContain("rounded-pill");
  });

  it("TabsList 透传 variant、size 与 shape 到 Segments", () => {
    const markup = renderToStaticMarkup(
      <Tabs defaultValue="练习" orientation="vertical">
        <TabsList variant="outline" size="sm" shape="rect" aria-label="侧栏">
          <TabsTrigger value="练习">练习</TabsTrigger>
          <TabsTrigger value="笔记">笔记</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(markup).toContain('data-slot="tabs-list"');
    expect(markup).toContain('data-variant="outline"');
    expect(markup).toContain('data-size="sm"');
    expect(markup).toContain('data-shape="rect"');
    expect(markup).toContain("text-xxs");
    expect(markup).toContain("rounded-sm");
  });
});
