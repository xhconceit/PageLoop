// @ts-check
import { ESLint } from "eslint";
import { dependencyRule, mergeMessages } from "./eslint-diagnostics.js";

const stylish = await new ESLint().loadFormatter("stylish");

/** @param {ESLint.LintResult} result */
function displayResult(result) {
  if (result.messages.length < 2) {
    return result;
  }
  const messages = mergeMessages(
    result.messages,
    result.output ?? result.source ?? "",
    (detail, error) => ({
      ...detail,
      severity: error.severity,
      ruleId: `${error.ruleId} + ${dependencyRule}`,
    }),
  );
  const errors = messages.filter((m) => m.severity === 2);
  const warningsLeft = messages.filter((m) => m.severity === 1);
  return {
    ...result,
    messages,
    errorCount: errors.length,
    warningCount: warningsLeft.length,
    fixableErrorCount: errors.filter((m) => m.fix).length,
    fixableWarningCount: warningsLeft.filter((m) => m.fix).length,
  };
}

// 只调整终端展示。ESLint 仍使用原始结果判断退出码和 --max-warnings。
/** @param {ESLint.LintResult[]} results @param {ESLint.ResultsMeta} options */
export default function format(results, options = {}) {
  return stylish.format(results.map(displayResult), { color: options.color });
}
