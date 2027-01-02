import { ESLint } from "eslint";
import { expect, it } from "vitest";

const editor = new ESLint();
const filePath = "apps/web/src/shared/hooks/use-editor.ts";

async function diagnostics(body: string, path = filePath) {
  const source = `import {useMemo, useCallback, useEffect, useRef} from "react";
export function useDemo(title, deps, other, obj, key) {
  ${body}
}`;
  const [result] = await editor.lintText(source, { filePath: path });
  if (!result) {
    throw new Error("ESLint 未检查编辑器缓冲区");
  }
  return result;
}

it("一个复杂依赖只显示一个错误，位置对应表达式，规则链接仍可用", async () => {
  const result = await diagnostics("return useMemo(() => obj.x, [obj.x, obj[key]]);");
  expect(result.messages).toHaveLength(1);
  const [issue] = result.messages;
  expect(issue).toMatchObject({ severity: 2, ruleId: "react-hooks/use-memo", line: 3 });
  expect(issue?.message).toContain("react-hooks/exhaustive-deps");
  const meta = editor.getRulesMetaForResults([result]);
  expect(meta["react-hooks/use-memo"]?.docs?.url).toBeTruthy();
});

it("同位置的依赖数组格式和缺失依赖仍然分别提示", async () => {
  const result = await diagnostics("return useMemo(() => title, deps);");
  expect(result.errorCount).toBe(1);
  expect(result.warningCount).toBe(1);
  expect(result.messages.map((m) => m.message)).toEqual(
    expect.arrayContaining([
      expect.stringContaining("not an array literal"),
      expect.stringContaining("missing dependency: 'title'"),
    ]),
  );
});

it("合并同一处多余依赖时保留两种不同的快速修复", async () => {
  const result = await diagnostics(
    "useEffect(() => { document.title = title; }, [title, obj.current, other]);",
  );
  expect(result.messages).toHaveLength(1);
  const fixes = result.messages[0]?.suggestions?.map((s) => s.fix);
  expect(fixes?.map((fix) => fix.text).sort()).toEqual(["[title, other]", "[title]"]);
  for (const fix of fixes ?? []) {
    expect(result.source?.slice(...fix.range)).toBe("[title, obj.current, other]");
  }
});

it("两个规则给出相同编辑时只保留一个修复选项", async () => {
  const result = await diagnostics(
    "useEffect(() => { document.title = title; }, [title, obj.current]);",
  );
  expect(result.messages).toHaveLength(1);
  expect(result.messages[0]?.suggestions).toHaveLength(1);
});

it("不合并同一行不同位置的 ref 读取", async () => {
  const result = await diagnostics("const ref = useRef(0); return [ref.current, ref.current];");
  expect(result.messages).toHaveLength(2);
  expect(new Set(result.messages.map((m) => m.column)).size).toBe(2);
});

it("未保存的文本和快速连续修改按各自文件处理，修正后清除诊断", async () => {
  const [first, second] = await Promise.all([
    diagnostics("return useCallback(\r\n    other, []);"),
    diagnostics("return useMemo(() => 1, [\n  ...deps\n]);", "packages/ui/src/hooks/use-editor.ts"),
  ]);
  expect(first.messages).toHaveLength(1);
  expect(second.messages).toHaveLength(1);
  expect(second.messages[0]?.message).toContain("spread element");
  expect((await diagnostics("return useMemo(() => title, [title]);")).messages).toEqual([]);
});

it("单独的警告和解析失败继续显示", async () => {
  expect((await diagnostics("useEffect(async () => {}, []);")).warningCount).toBe(1);
  expect((await diagnostics("return (")).fatalErrorCount).toBe(1);
});
