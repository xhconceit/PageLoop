import tsParser from "@typescript-eslint/parser";
import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import { editorProcessor } from "./scripts/eslint-editor.js";

const files = ["apps/web/src/**/*.{js,jsx,ts,tsx}", "packages/ui/src/**/*.{js,jsx,ts,tsx}"];

export const rawConfig = defineConfig({
  files,
  extends: [reactHooks.configs.flat["recommended-latest"]],
  rules: {
    // exhaustive-deps 检查缺失依赖，额外拒绝 Effect 中未使用的依赖。
    "react-hooks/exhaustive-effect-dependencies": [
      "error",
      { environment: { validateExhaustiveEffectDependencies: "extra-only" } },
    ],
  },
  languageOptions: { parser: tsParser },
  linterOptions: { noInlineConfig: true },
});

export default defineConfig(rawConfig, { files, processor: editorProcessor });
