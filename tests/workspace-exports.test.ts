import { resolve } from "node:path";
import ts from "typescript";
import { BuildEnvironment, createIdResolver, resolveConfig } from "vite";
import { expect, it } from "vitest";
import appConfig from "../tsconfig.app.json";

// 用 Web 应用的实际解析环境验证包边界，避免源码别名绕过 package.json 的 exports。
const importer = resolve("apps/web/src/main.tsx");
const publicEntries = [
  "@pageloop/quiz/practice",
  "@pageloop/reader/pdf",
  "@pageloop/storage",
  "@pageloop/ui",
  "@pageloop/ui/components/button",
  "@pageloop/ui/hooks/use-dark-mode",
  "@pageloop/ui/lib/focus-on-hide",
  "@pageloop/ui/lib/utils",
  "@pageloop/ui/pages/component-examples",
];
const privateEntries = [
  "@pageloop/quiz/practice-session",
  "@pageloop/reader/book-archive",
  "@pageloop/reader/textbook",
  "@pageloop/storage/desktop-bridge",
  "@pageloop/storage/library",
  "@pageloop/ui/pages/examples/button",
  "@pageloop/ui/components/internal/action",
  "@pageloop/ui/components/button.test",
  "@pageloop/ui/hooks/use-dark-mode.test",
  "@pageloop/ui/lib/utils.test",
  "@pageloop/ui/lib/field-styles",
  "@pageloop/ui/hooks/use-choice-field",
  "@pageloop/ui/hooks/use-select-field",
];

it("TypeScript 只解析工作区包的公开入口", () => {
  const { options } = ts.parseJsonConfigFileContent(appConfig, ts.sys, process.cwd());
  const find = (name: string) =>
    ts.resolveModuleName(name, importer, options, ts.sys).resolvedModule;
  for (const name of publicEntries) {
    expect(find(name), name).toBeDefined();
  }
  for (const name of privateEntries) {
    expect(find(name), name).toBeUndefined();
  }
});

it("Vite 只解析工作区包的公开入口", async () => {
  const config = await resolveConfig({ root: resolve("apps/web") }, "build");
  const client = new BuildEnvironment("client", config);
  const find = createIdResolver(config);
  for (const name of [...publicEntries, "@pageloop/ui/styles.css"]) {
    await expect(find(client, name, importer), name).resolves.toBeDefined();
  }
  for (const name of privateEntries) {
    await expect(find(client, name, importer), name).rejects.toThrow(/not exported/);
  }
});
