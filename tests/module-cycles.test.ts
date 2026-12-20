import { readFileSync } from "node:fs";
import { relative } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import appConfig from "../tsconfig.app.json";

function moduleSpecifier(node: ts.Node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return node.moduleSpecifier;
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    return node.argument.literal;
  }
  if (ts.isExternalModuleReference(node)) {
    return node.expression;
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    if (
      callee.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(callee) && callee.text === "require")
    ) {
      return node.arguments[0];
    }
  }
  // Vite 通过 new Worker(new URL("./worker.ts", import.meta.url)) 加载独立脚本。
  if (
    ts.isNewExpression(node) &&
    node.expression.getText() === "URL" &&
    node.arguments?.[1]?.getText() === "import.meta.url"
  ) {
    return node.arguments[0];
  }
}

it("生产模块在计入类型引用、动态导入和 Worker 后仍无循环依赖", () => {
  const { options, fileNames, errors } = ts.parseJsonConfigFileContent(
    appConfig,
    ts.sys,
    process.cwd(),
  );
  expect(errors.map((error) => error.messageText)).toEqual([]);
  const files = new Set(fileNames);
  const visited = new Set<string>();
  const stack = new Set<string>();
  const cycles = new Set<string>();

  function visit(file: string) {
    if (stack.has(file)) {
      const chain = [...stack, file];
      const cycle = chain.slice(chain.indexOf(file)).map((path) => relative(process.cwd(), path));
      cycles.add(cycle.join(" → "));
      return;
    }
    if (visited.has(file)) {
      return;
    }
    stack.add(file);
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    function inspect(node: ts.Node) {
      const specifier = moduleSpecifier(node);
      if (specifier && ts.isStringLiteralLike(specifier)) {
        const target = ts.resolveModuleName(specifier.text, file, options, ts.sys).resolvedModule;
        if (target && files.has(target.resolvedFileName)) {
          visit(target.resolvedFileName);
        }
      }
      ts.forEachChild(node, inspect);
    }
    inspect(source);
    stack.delete(file);
    visited.add(file);
  }

  for (const file of files) {
    visit(file);
  }
  expect([...cycles]).toEqual([]);
});
