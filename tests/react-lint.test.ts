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
  ["data/state", "../../features/reader/reading-pane"],
  ["data/persistence", "../../features/reader/reading-pane"],
  ["data/persistence", "../../pages/reader-page"],
  ["data/state", "../../pages/library-page"],
  ["data/state", "../../features/practice/practice-panel"],
  ["data/persistence", "../../features/practice/answer-feedback"],
  ["data/state", "../persistence/save-queue"],
  ["data/state/actions", "../../persistence/save-queue"],
  ["data/state", "@pageloop/storage"],
  ["data/state", "/src/data/persistence/save-queue"],
  ["data/persistence", "/src/../src/features/reader/reading-pane"],
  ["data/persistence", "/src/../src/pages/reader-page"],
  ["data/state", "../../features/library/catalog-entries"],
  ["data/persistence", "../../features/import/prepare-import"],
  ["data/persistence/session", "../../../features/library/material-files"],
  ["shared/materials", "../../features/import/prepare-import"],
  ["shared/documents/ocr", "../../../features/reader/text/illustration"],
  ["shared/documents/pdf", "../../components/pdf-clip"],
  ["shared/study", "../../features/notes/notes-panel"],
  ["shared/study", "../components/ai-prompt-dialog"],
  ["data/state", "../../shared/components/material-loader"],
  ["shared/hooks", "../components/error-boundary"],
  ["shared/hooks", "../../features/reader/use-reading-session"],
  ["shared/components", "../../pages/reader-page"],
  ["shared/components", "../../layouts/app-shell"],
  ["shared/components", "../../features/import/prepare-import"],
  ["features/import", "../library/catalog-entries"],
  ["features/import", "../../pages/library-page"],
  ["features/notes", "../../pages/reader-page"],
  ["features/practice", "../../pages/reader-page"],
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
    "apps/web/src/data/persistence/material-record.ts",
    'import "../../../../../packages/quiz/src/practice-session";',
  ],
  ["apps/web/src/main.tsx", 'import "../node_modules/@pageloop/ui/src/lib/field-styles";'],
  ["packages/ui/src/index.ts", 'export * from "../../quiz/src/index";'],
  ["packages/reader/src/pdf.ts", 'export { parseQuiz } from "../../quiz/src/index";'],
  ["packages/storage/src/index.ts", 'type T = import("../../reader/src/index").Textbook;'],
  ["packages/storage/src/index.ts", 'import Quiz = require("../../quiz/src/index");'],
  ["packages/quiz/src/index.ts", 'void import("../../../apps/web/src/data/state/material");'],
  ["apps/web/src/data/state/study-store.ts", 'void import("@pageloop/storage");'],
  ["apps/web/src/data/state/study-store.ts", 'require("../persistence/save-queue");'],
  [
    "apps/web/src/data/state/material.ts",
    'import type { AppShellContext } from "../../layouts/app-shell";',
  ],
  ["apps/web/src/data/persistence/material-record.ts", "void import(moduleName);"],
  [
    "apps/web/src/data/persistence/material-record.ts",
    'void import("../../features/reader/reading-pane");',
  ],
  ["apps/web/src/data/persistence/material-record.ts", 'void import("../../pages/reader-page");'],
  ["apps/web/src/features/notes/recognize-clip.tsx", "void import(`../reader/text/ocr`);"],
  ["apps/web/src/features/import/file-picker.tsx", 'export * from "../library/catalog-entries";'],
])("阻止 %s 越界导入或转发 %s", async (filePath, code) => {
  const [result] = await eslint.lintText(code, { filePath });
  expect(result?.messages.map((message) => message.ruleId)).toContain("pageloop/import-boundaries");
});

it.each([
  ["apps/web/src/data/persistence/persistence.ts", 'import "../state/study-store";'],
  ["apps/web/src/data/persistence/persistence.ts", 'import "@pageloop/storage";'],
  ["apps/web/src/router/app-routes.tsx", 'import "../pages/library-page";'],
  ["apps/web/src/pages/reader-page.tsx", 'import "../features/reader/workspace/study-workspace";'],
  [
    "apps/web/src/data/persistence/material-record.ts",
    'import { parseBookFile } from "@pageloop/reader";',
  ],
  [
    "apps/web/src/features/notes/recognize-clip.tsx",
    'void import("../../shared/documents/ocr/ocr");',
  ],
  [
    "apps/web/src/features/notes/recognize-clip.tsx",
    'void import("/src/shared/documents/ocr/ocr");',
  ],
  ["apps/web/src/features/notes/notes-panel.tsx", 'import "../../shared/components/pdf-clip";'],
  ["apps/web/src/shared/components/pdf-clip.tsx", 'import "../documents/pdf/pdf-document";'],
  ["apps/web/src/shared/components/ai-prompt-dialog.tsx", 'import "../study/answer-prompt";'],
  ["apps/web/src/shared/components/material-loader.tsx", 'import "./error-boundary";'],
  ["apps/web/src/shared/components/ai-prompt-dialog.tsx", 'import "../hooks/use-list-focus";'],
  ["apps/web/src/layouts/app-shell.tsx", 'import "../shared/hooks/use-reader-id";'],
  [
    "apps/web/src/features/import/prepare-import.ts",
    'import "../../shared/materials/material-label";',
  ],
  ["apps/web/src/pages/reader-page.tsx", 'import "../shared/components/material-loader";'],
  [
    "apps/web/src/layouts/storage/storage-gate.tsx",
    'import "../../shared/components/error-boundary";',
  ],
  ["apps/web/src/shared/documents/pdf/pdf-document.ts", 'void import("@pageloop/reader/pdf");'],
  [
    "apps/web/src/features/import/import-form.tsx",
    'import "../../../../../examples/路由选择入门.json?raw";',
  ],
  [
    "apps/web/src/features/reader/workspace/study-panels.tsx",
    'import "../../practice/practice-panel";',
  ],
  [
    "apps/web/src/shared/documents/ocr/ocr-worker.ts",
    'type Message = import("./ocr-input").OcrInput;',
  ],
  ["packages/ui/src/components/input.tsx", 'import "../lib/field-props";'],
])("允许 %s 使用 %s", async (filePath, code) => {
  const [result] = await eslint.lintText(code, { filePath });
  expect(result?.messages).toEqual([]);
});
