const questionFields = new Set([
  "section",
  "prompt",
  "type",
  "quote",
  "answer",
  "referenceAnswer",
  "labels",
  "explanation",
  "options",
]);

function stringEnd(text: string, start: number) {
  let i = start + 1;
  while (i < text.length && text[i] !== '"') {
    i += text[i] === "\\" ? 2 : 1;
  }
  return i;
}

function fieldIssue(stack: (Set<string> | null)[], question: number, raw: string) {
  const keys = stack.at(-1);
  if (!keys) {
    throw new SyntaxError();
  }
  const key: string = JSON.parse(raw);
  const where = stack.length === 1 ? "题库最外层" : `第 ${question} 题`;
  // JSON.parse 接受单独的代理码，桌面端的对象键必须是完整的 Unicode 字符。
  if (/[\uD800-\uDFFF]/u.test(key)) {
    return `${where}的字段名包含不完整的 Unicode 转义，请修正后重新导入。`;
  }
  if (keys.has(key)) {
    return `${where}的字段「${key}」重复，请只保留一个。`;
  }
  keys.add(key);
  if (
    (stack.length === 1 && key !== "questions") ||
    (stack.length === 3 && !questionFields.has(key))
  ) {
    return `${where}不支持字段「${key}」，请移除后重新导入。`;
  }
}

// JSON.parse 会将同名键合并。只扫描结构及键，字符串转义和完整语法仍交给 JSON.parse。
export function quizSourceIssue(text: string): string | undefined {
  const stack: (Set<string> | null)[] = [];
  let items = 0;
  let question = 1;
  let start = 0;
  let end = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    switch (char) {
      case '"':
        start = i;
        i = stringEnd(text, i);
        end = i + 1;
        break;
      case "{":
        stack.push(new Set());
        items++;
        break;
      case "[":
        stack.push(null);
        items++;
        break;
      case "}":
      case "]":
        stack.pop();
        break;
      case ",":
        items++;
        if (stack.length === 2) {
          question++;
        }
        break;
      case ":": {
        const issue = fieldIssue(stack, question, text.slice(start, end));
        if (issue) {
          return issue;
        }
        break;
      }
    }
    if (stack.length > 32) {
      return "题库 JSON 嵌套超过 32 层，请检查题目结构。";
    }
    if (items > 131_072) {
      return "题库 JSON 结构项超过 131072 个，请拆分后再导入。";
    }
  }
}
