import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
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

it.each([
  ["state", "../features/reader/reading-pane"],
  ["persistence", "../features/reader/reader-page"],
  ["state", "../features/practice/practice-panel"],
  ["persistence", "../features/practice/answer-feedback"],
  ["state", "../persistence/save-queue"],
  ["state", "@pageloop/storage"],
  ["state", "/src/persistence/save-queue"],
  ["persistence", "/src/../src/features/reader/reader-page"],
  ["state", "../features/library/material-label"],
  ["persistence", "../features/import/prepare-import"],
  ["persistence/session", "../../features/library/material-files"],
  ["materials", "../features/import/prepare-import"],
  ["documents/ocr", "../../features/reader/text/illustration"],
  ["study", "../features/notes/notes-panel"],
  ["features/import", "../library/catalog-entries"],
  ["features/notes", "../reader/text/reading-text"],
  ["features/practice", "../reader/workspace/study-panels"],
])("阻止 %s 反向依赖 %s", async (layer, source) => {
  const [result] = await eslint.lintText(`import "${source}";`, {
    filePath: `apps/web/src/${layer}/example.ts`,
  });
  expect(result?.messages.map((message) => message.ruleId)).toContain("pageloop/import-boundaries");
});

const quizFile = resolve("packages/quiz/src/index.ts");

it.each([
  ["apps/web/src/main.tsx", 'import "/src/../../../packages/quiz/src/index.ts";'],
  ["apps/web/src/main.tsx", `import ${JSON.stringify(quizFile)};`],
  ["apps/web/src/main.tsx", `void import("/@fs/${quizFile.replaceAll("\\", "/")}");`],
  ["apps/web/src/main.tsx", `export * from "${pathToFileURL(quizFile).href}";`],
  [
    "apps/web/src/persistence/material-record.ts",
    'import "../../../../packages/quiz/src/practice-session";',
  ],
  ["apps/web/src/main.tsx", 'import "../node_modules/@pageloop/ui/src/lib/field-styles";'],
  ["packages/ui/src/index.ts", 'export * from "../../quiz/src/index";'],
  ["packages/reader/src/pdf.ts", 'export { parseQuiz } from "../../quiz/src/index";'],
  ["packages/storage/src/index.ts", 'type T = import("../../reader/src/index").Textbook;'],
  ["packages/storage/src/index.ts", 'import Quiz = require("../../quiz/src/index");'],
  ["packages/quiz/src/index.ts", 'void import("../../../apps/web/src/state/material");'],
  ["apps/web/src/state/study-store.ts", 'void import("@pageloop/storage");'],
  ["apps/web/src/state/study-store.ts", 'require("../persistence/save-queue");'],
  [
    "apps/web/src/state/material.ts",
    'import type { AppShellContext } from "../layouts/app-shell";',
  ],
  ["apps/web/src/persistence/material-record.ts", "void import(moduleName);"],
  ["apps/web/src/persistence/material-record.ts", 'void import("../features/reader/reader-page");'],
  ["apps/web/src/features/notes/pdf-clip.tsx", "void import(`../reader/text/ocr`);"],
  ["apps/web/src/features/import/file-picker.tsx", 'export * from "../library/catalog-entries";'],
])("阻止 %s 越界导入或转发 %s", async (filePath, code) => {
  const [result] = await eslint.lintText(code, { filePath });
  expect(result?.messages.map((message) => message.ruleId)).toContain("pageloop/import-boundaries");
});

it.each([
  [
    "apps/web/src/persistence/material-record.ts",
    'import { parseBookFile } from "@pageloop/reader";',
  ],
  ["apps/web/src/features/notes/pdf-clip.tsx", 'void import("../../documents/ocr/ocr");'],
  ["apps/web/src/features/notes/pdf-clip.tsx", 'void import("/src/documents/ocr/ocr");'],
  ["apps/web/src/documents/pdf/pdf-document.ts", 'void import("@pageloop/reader/pdf");'],
  [
    "apps/web/src/features/import/import-form.tsx",
    'import "../../../../../examples/路由选择入门.json?raw";',
  ],
  [
    "apps/web/src/features/reader/workspace/study-panels.tsx",
    'import "../../practice/practice-panel";',
  ],
  ["apps/web/src/documents/ocr/ocr-worker.ts", 'type Message = import("./ocr-input").OcrInput;'],
  ["packages/ui/src/components/input.tsx", 'import "../lib/field-props";'],
])("允许 %s 使用 %s", async (filePath, code) => {
  const [result] = await eslint.lintText(code, { filePath });
  expect(result?.messages).toEqual([]);
});
