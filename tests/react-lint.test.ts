import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ESLint } from "eslint";
import { expect, it } from "vitest";

// 在临时目录复用仓库配置和真实的路径匹配，避免把违规样例放进开发服务器监听的源码目录。
const biome = createRequire(import.meta.url).resolve("@biomejs/biome/bin/biome");
const eslint = new ESLint({ overrideConfigFile: "./eslint.raw.config.js" });

it.each([
  {
    name: "try 中调用 Hook",
    file: "apps/web/src/use-size.ts",
    code: `import { useState } from "react";
      export function useSize() { try { return useState(0); } catch { return null; } }`,
    rule: "useHookAtTopLevel",
  },
  {
    name: "useInsertionEffect 缺少依赖",
    file: "packages/ui/src/hooks/use-title.test.tsx",
    code: `import { useInsertionEffect } from "react";
      export function useTitle(title: string) {
        useInsertionEffect(() => { document.title = title; }, []);
      }`,
    rule: "useExhaustiveDependencies",
  },
  {
    name: "返回空内容的组件直接修改 props",
    file: "packages/ui/src/components/label.tsx",
    code: 'export function Label(props: { title: string }) { props.title = "x"; return null; }',
    rule: "noReactPropAssignments",
  },
  {
    name: "工厂函数返回组件",
    file: "apps/web/src/label.tsx",
    code: "export function makeLabel() { return function Label() { return <span />; }; }",
    rule: "noComponentHookFactories",
  },
])("Biome 拦截 $name", ({ file, code, rule }) => {
  const cwd = mkdtempSync(join(tmpdir(), "pageloop-biome-"));
  try {
    for (const source of [
      "biome.json",
      ".gitignore",
      "apps/web/package.json",
      "packages/ui/package.json",
    ]) {
      mkdirSync(join(cwd, dirname(source)), { recursive: true });
      copyFileSync(source, join(cwd, source));
    }
    mkdirSync(join(cwd, dirname(file)), { recursive: true });
    writeFileSync(join(cwd, file), code);
    const result = spawnSync(process.execPath, [biome, "lint", "--colors=off", file], {
      cwd,
      encoding: "utf8",
    });
    expect(result.stderr).toContain(`lint/correctness/${rule}`);
    expect(result.status).toBe(1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it.each([
  {
    name: "异步函数中调用 Hook",
    filePath: "apps/web/src/use-size.ts",
    code: 'import { useState } from "react"; export async function useSize() { return useState(0); }',
    rule: "rules-of-hooks",
  },
  {
    name: "异步 Effect 回调",
    filePath: "packages/ui/src/hooks/use-title.test.tsx",
    code: `import { useEffect } from "react";
      export function useTitle() { useEffect(async () => { document.title = "x"; }, []); }`,
    rule: "exhaustive-deps",
  },
  {
    name: "重命名的 Effect 中存在多余依赖",
    filePath: "packages/ui/src/hooks/use-title.ts",
    code: `import { useEffect as useSync } from "react";
      export function useTitle(title: string) { useSync(() => {}, [title]); }`,
    rule: "exhaustive-effect-dependencies",
  },
  {
    name: "通过别名修改 props",
    filePath: "apps/web/src/label.tsx",
    code: `export function Label(props: { title: string }) {
      const alias = props;
      alias.title = "x";
      return <span>{props.title}</span>;
    }`,
    rule: "immutability",
  },
  {
    name: "渲染期间调用工厂创建子组件",
    filePath: "apps/web/src/view.tsx",
    code: `declare function makeWidget(): () => null;
      export function View() { const Child = makeWidget(); return <Child />; }`,
    rule: "static-components",
  },
  {
    name: "异步 useMemo 回调",
    filePath: "packages/ui/src/hooks/use-label.ts",
    code: `import { useMemo } from "react";
      export function useLabel() { return useMemo(async () => "label", []); }`,
    rule: "use-memo",
  },
  {
    name: "丢弃 useMemo 的返回值",
    filePath: "packages/ui/src/hooks/use-label.ts",
    code: `import { useMemo } from "react";
      export function useLabel() { useMemo(() => "label", []); return null; }`,
    rule: "void-use-memo",
  },
])("ESLint 拦截 $name", async ({ filePath, code, rule }) => {
  const [result] = await eslint.lintText(code, { filePath });
  expect(result?.messages.map((message) => message.ruleId)).toContain(`react-hooks/${rule}`);
});
