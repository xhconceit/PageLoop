import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath } from "vite";

function packageSource(name: string) {
  return normalizePath(fileURLToPath(new URL(`../../packages/${name}/src`, import.meta.url)));
}

const internalPackages = ["ui", "reader", "quiz", "storage"];

function packageAliases() {
  return internalPackages.flatMap((name) => {
    const source = packageSource(name);
    return [
      { find: new RegExp(`^@pageloop/${name}/(.*)$`), replacement: `${source}/$1` },
      { find: `@pageloop/${name}`, replacement: `${source}/index.ts` },
    ];
  });
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        // 首页导入快捷键需要同步挂载。将各页共用的 React 运行时单独缓存。
        codeSplitting: {
          groups: [
            { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  resolve: {
    alias: [
      {
        find: "@pageloop/ui/styles.css",
        replacement: `${packageSource("ui")}/styles/theme.css`,
      },
      ...packageAliases(),
    ],
  },
});
