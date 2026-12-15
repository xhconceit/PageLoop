// @ts-check
import { dependencyRule, mergeMessages } from "./eslint-diagnostics.js";

/** @typedef {import("eslint").Linter.LintMessage} Message */

/** @param {Message} detail @param {Message} error @param {Message[]} warnings */
function editorMessage(detail, error, warnings) {
  // 编辑器用 ruleId 查找规则文档。相同的修改只提供一次，修改内容不同的建议全部保留。
  /** @type {Map<string, NonNullable<Message["suggestions"]>[number]>} */
  const suggestions = new Map();
  for (const issue of [error, ...warnings]) {
    for (const suggestion of issue.suggestions ?? []) {
      const { range, text } = suggestion.fix;
      suggestions.set(JSON.stringify([range, text]), suggestion);
    }
  }
  return {
    ...detail,
    severity: error.severity,
    ruleId: error.ruleId,
    message: `${detail.message} [${dependencyRule}]`,
    ...(suggestions.size && { suggestions: [...suggestions.values()] }),
  };
}

// ESLint 同步处理单份文本。使用编辑器传入的缓冲区，未保存的改动也能定位到正确的表达式。
/** @type {Map<string, string>} */
const buffers = new Map();

/** @type {import("eslint").Linter.Processor<string>} */
export const editorProcessor = {
  meta: { name: "pageloop/react-diagnostics", version: "1.0.0" },
  supportsAutofix: true,
  preprocess(text, filename) {
    buffers.set(filename, text.replace(/^\uFEFF/, ""));
    return [text];
  },
  postprocess(blocks, filename) {
    const source = buffers.get(filename);
    buffers.delete(filename);
    const messages = blocks.flat();
    return source === undefined ? messages : mergeMessages(messages, source, editorMessage);
  },
};
