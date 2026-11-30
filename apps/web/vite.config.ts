import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath } from "vite";

/** 指向 workspace 包的源码目录，开发与构建直接消费 TypeScript 源码。 */
function packageSource(name: string) {
  return normalizePath(fileURLToPath(new URL("../../packages/" + name + "/src", import.meta.url)));
}

const internalPackages = ["ui", "reader", "quiz", "storage"];

function packageAliases() {
  return internalPackages.flatMap((name) => {
    const source = packageSource(name);
    return [
      { find: new RegExp("^@pageloop/" + name + "/(.*)$"), replacement: source + "/$1" },
      { find: "@pageloop/" + name, replacement: source + "/index.ts" },
    ];
  });
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: "@pageloop/ui/styles.css", replacement: packageSource("ui") + "/styles/theme.css" },
      ...packageAliases(),
    ],
  },
});
