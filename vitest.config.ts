import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // 单元测试随功能逐步补齐：判分、跨行摘录匹配、重复摘录不跳转等规则。
    include: ["packages/*/src/**/*.test.{ts,tsx}", "apps/web/src/**/*.test.{ts,tsx}"],
    environment: "node",
    passWithNoTests: true,
  },
});
