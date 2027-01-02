// @ts-check
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

// 按文件实际所在的工作区判断，避免依赖 ../ 层数，也允许共用仓库里的样例和测试数据。
/** @param {string} filename */
function moduleLocation(filename) {
  const parts = relative(root, filename).split(sep);
  const [folder, name, src, directory, subdirectory] = parts;
  const workspace = folder === "apps" || folder === "packages" ? `${folder}/${name}` : null;
  const layer = workspace === "apps/web" && src === "src" ? directory : undefined;
  return {
    workspace,
    installed: parts.includes("node_modules"),
    layer,
    dataModule: layer === "data" ? subdirectory : undefined,
    isDataOrShared: layer === "data" || layer === "shared",
    isSharedComponent: layer === "shared" && subdirectory === "components",
    feature: layer === "features" ? subdirectory : undefined,
  };
}

/** @param {import("eslint").Rule.Node} node */
function moduleName(node) {
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked;
  }
}

/** @param {string} filename @param {string} source */
function localPath(filename, source) {
  if (source.startsWith(".")) {
    return resolve(dirname(filename), source);
  }
  if (source.startsWith("file:")) {
    try {
      return fileURLToPath(source);
    } catch {
      // 编辑器中尚未输入完整的 URL 交给模块解析器诊断。
      return;
    }
  }
  if (source.startsWith("/@fs/")) {
    return resolve(sep, source.slice("/@fs/".length));
  }
  // Vite 的 /src/ 等路径从 Web 应用根目录解析，仓库内的绝对文件路径保持原义。
  if (source.startsWith("/") && !source.startsWith(root)) {
    return resolve(root, "apps/web", `.${source}`);
  }
  if (isAbsolute(source)) {
    return source;
  }
}

/**
 * @param {ReturnType<typeof moduleLocation>} from
 * @param {ReturnType<typeof moduleLocation>} to
 */
function boundaryViolation(from, to) {
  if (to.installed || (to.workspace && from.workspace !== to.workspace)) {
    return "workspace";
  }
  if (from.dataModule === "state" && to.dataModule === "persistence") {
    return "storage";
  }
  if (from.layer === "features" && to.layer === "pages") {
    return "page";
  }
  if (from.isDataOrShared && !from.isSharedComponent && to.isSharedComponent) {
    return "component";
  }
  if (
    from.isDataOrShared &&
    (to.layer === "features" || to.layer === "pages" || to.layer === "layouts")
  ) {
    return "feature";
  }
  return featureViolation(from.feature, to.feature);
}

/**
 * @param {string | undefined} from
 * @param {string | undefined} to
 */
function featureViolation(from, to) {
  if (from === "import" && to === "library") {
    return "library";
  }
  if ((from === "practice" || from === "notes") && to === "reader") {
    return "reader";
  }
}

/** @type {import("eslint").Rule.RuleModule} */
export const importBoundaries = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      workspace: "跨工作区包请使用目标包 package.json 的 exports 公开入口。",
      page: "业务组件不能反向依赖页面入口。请由页面组合功能。",
      component: "共享逻辑不能依赖公共业务组件。请由组件调用共享逻辑。",
      feature: "数据层和共享代码不能依赖页面、功能内部实现或布局。",
      storage: "由持久化层订阅学习状态，学习状态不得调用存储。",
      library: "导入功能不能依赖资料库页面。资料名称和摘要从 shared/materials 引入。",
      reader:
        "练习和笔记不能依赖阅读页内部实现。共享能力从 shared/study 或 shared/documents 引入。",
      dynamic: "请使用字符串字面量指定导入目标，以便检查模块边界。",
    },
  },
  create(context) {
    const from = moduleLocation(context.filename);

    /** @param {import("eslint").Rule.Node} node */
    function check(node) {
      const source = moduleName(node)?.replace(/[?#].*$/, "");
      if (typeof source !== "string") {
        context.report({ node, messageId: "dynamic" });
        return;
      }
      if (from.dataModule === "state" && /^@pageloop\/storage(?:\/|$)/.test(source)) {
        context.report({ node, messageId: "storage" });
        return;
      }
      const target = localPath(context.filename, source);
      if (!target) {
        return;
      }
      const messageId = boundaryViolation(from, moduleLocation(target));
      if (messageId) {
        context.report({ node, messageId });
      }
    }

    return {
      "ImportDeclaration > .source": check,
      "ExportNamedDeclaration > .source": check,
      "ExportAllDeclaration > .source": check,
      "ImportExpression > .source": check,
      "TSImportType > .source": check,
      "TSExternalModuleReference > .expression": check,
      'CallExpression[callee.name="require"] > .arguments': check,
    };
  },
};
