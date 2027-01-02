import { ESLint } from "eslint";
import { expect, it } from "vitest";
import pkg from "../package.json";

const eslint = new ESLint({ overrideConfigFile: "./eslint.raw.config.js" });
const format = pkg.scripts["lint:eslint"].match(/--format\s+(\S+)/)?.[1];
const formatter = await eslint.loadFormatter(format);

async function lint(body: string, file = "use-example.ts") {
  const source = `import {useMemo, useCallback, useEffect, useRef, useEffectEvent} from "react";
export function useExample(obj, key, deps, title, other, fn) { ${body} }`;
  const [result] = await eslint.lintText(source, { filePath: `apps/web/src/shared/hooks/${file}` });
  if (!result) {
    throw new Error("ESLint 未检查样例");
  }
  return result;
}

it.each([
  "useMemo(() => obj.x, [obj.x, obj[key]])",
  "useCallback(() => title, [title, fn()])",
  "useMemo(() => 1, [42])",
  "useMemo(() => 1, deps)",
  "useCallback(() => 1, [\n  ...deps\n])",
  "useCallback(fn, [])",
  "useMemo()",
])("同一个问题只显示一次，并保留两条规则及错误级别 %s", async (call) => {
  const result = await lint(`return ${call};`);
  expect(result.messages).toHaveLength(2);
  const original = structuredClone(result);
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("1 problem (1 error, 0 warnings)");
  expect(output).toContain("react-hooks/use-memo");
  expect(output).toContain("react-hooks/exhaustive-deps");
  expect(result).toEqual(original);
});

it("同一个位置的依赖列表格式问题和缺失依赖都保留", async () => {
  const result = await lint("return useMemo(() => title, deps);");
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("2 problems (1 error, 1 warning)");
  expect(output).toContain("not an array literal");
  expect(output).toContain("missing dependency: 'title'");
});

it("同一行不同位置和不同文件的相同问题分别显示", async () => {
  const code = "return useMemo(() => 1, [fn(), fn()]);";
  const first = await lint(code);
  const second = await lint(code, "use-another.ts");
  const output = await formatter.format([first, second], { color: false });
  expect(output).toContain("4 problems (4 errors, 0 warnings)");
  expect(output.match(/has a complex expression/g)).toHaveLength(4);
});

it("同一数组里的两次展开和缺少依赖分别显示", async () => {
  const result = await lint("return useMemo(() => title, [...deps, ...other]);");
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("3 problems");
  expect(output.match(/has a spread element/g)).toHaveLength(2);
  expect(output).toContain("missing dependency: 'title'");
});

it("同一处 ref 读取的完全相同提示只显示一次，保留另一处读取", async () => {
  const result = await lint("const ref = useRef(0); return [ref.current, ref.current];");
  expect(result.messages.length).toBeGreaterThan(2);
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("2 problems (2 errors, 0 warnings)");
  expect(output.match(/react-hooks\/refs/g)).toHaveLength(2);
});

it("两条规则指出同一多余依赖时显示一条错误", async () => {
  const result = await lint("useEffect(() => { document.title = title; }, [title, obj.current]);");
  expect(result.messages).toHaveLength(2);
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("1 problem (1 error, 0 warnings)");
  expect(output).toContain("obj.current");
  expect(output).toContain("react-hooks/exhaustive-effect-dependencies");
  expect(output).toContain("react-hooks/exhaustive-deps");
});

it("同一个 Effect 同时缺少依赖和多写依赖时保留两条提示", async () => {
  const result = await lint("useEffect(() => { document.title = title; }, [obj.current]);");
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("2 problems");
  expect(output).toContain("missing dependency: 'title'");
  expect(output).toContain("Found extra effect dependencies");
});

it("多余依赖的范围不一致时不能丢掉第二个依赖", async () => {
  const result = await lint(
    "useEffect(() => { document.title = title; }, [title, obj.current, other]);",
  );
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("1 problem (1 error, 0 warnings)");
  expect(output).toContain("Unnecessary dependency `obj.current`");
  expect(output).toContain("Unnecessary dependency `other`");
});

it("两条规则各自发现不同的多余依赖时，两份信息都保留", async () => {
  const result = await lint(
    "useEffect(() => { document.title = title; }, [title, obj.current, window, other]);",
  );
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("2 problems");
  expect(output).toContain("'window'");
  expect(output).toContain("Unnecessary dependency `other`");
});

it("编译器展示的源码注释不能被视为诊断", async () => {
  const result = await lint(
    "useEffect(() => { document.title = title; }, [title, obj.current, window, other]); // Unnecessary dependency `window`\n",
  );
  const output = await formatter.format([result], { color: false });
  expect(output).toContain("2 problems");
  expect(output).toContain("'window'");
});

it.each(["[run, other]", "[other, run]"])(
  "合并 useEffectEvent 重复提示时保留其他依赖问题 %s",
  async (deps) => {
    const result = await lint(
      `const run = useEffectEvent(() => title); useEffect(() => run(), ${deps});`,
    );
    const output = await formatter.format([result], { color: false });
    expect(output.match(/Functions returned from `useEffectEvent`/g)).toHaveLength(1);
    expect(output).toContain("Unnecessary dependency `other`");
  },
);

it("一条编译器提示列出多个 Effect 事件时，每个名字只提醒一次", async () => {
  const result = await lint(`
    const run = useEffectEvent(() => title);
    const read = useEffectEvent(() => other);
    useEffect(() => { run(); read(); }, [run, read]);
  `);
  const output = await formatter.format([result], { color: false });
  expect(output.match(/Remove `run`/g)).toHaveLength(1);
  expect(output.match(/Remove `read`/g)).toHaveLength(1);
});

it("单独的警告和语法错误都保留", async () => {
  const warning = await lint("useEffect(async () => {}, []);");
  const syntax = await lint("return (", "use-syntax.ts");
  const output = await formatter.format([warning, syntax], { color: false });
  expect(output).toContain("2 problems (1 error, 1 warning)");
  expect(output).toContain("react-hooks/exhaustive-deps");
  expect(output).toContain("Parsing error");
});
