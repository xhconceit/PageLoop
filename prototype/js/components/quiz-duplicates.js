import { quizLabels } from "../library-data.js";
import { getMaterialQuizzes, getQuizSummary, planQuizAdditions } from "../store.js";
import {
  afterOverlayExit,
  createButton,
  createDialog,
  openModalDialog,
  requestCloseDialog,
} from "../ui/index.js";

function element(tag, className, ...content) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...content);
  return node;
}

// 资料库、阅读器和首次导入共用选择逻辑。只返回处理方式，由发起者重新核对目标后一次提交。
export async function chooseQuizAdditions(items, { material, trigger, signal }) {
  if (signal.aborted) {
    return null;
  }
  const { unique, duplicates } = planQuizAdditions(material, items);
  if (!duplicates.length) {
    return { items };
  }

  const labels = quizLabels(material ? getMaterialQuizzes(material) : []);
  const first = duplicates[0].original;
  const single = !unique.length && duplicates.every(({ original }) => original === first);
  const title = single ? "该题库已添加" : `发现 ${duplicates.length} 份重复题库`;
  const body = element("div", "dialog__body");
  if (single) {
    const incoming = duplicates[0].item.quizFileName;
    if (duplicates.length === 1 && incoming !== first.fileName) {
      body.append(element("p", "dialog-description", `「${incoming}」与以下题库内容相同。`));
    }
    const { mastered, total, hasDraft } = getQuizSummary(first);
    const info = `已掌握 ${mastered} / ${total} 题${hasDraft ? " · 有作答草稿" : ""}`;
    body.append(
      element("div", "dialog-summary-box", element("strong", "", labels.get(first.id)), info),
    );
  } else {
    const list = element("ul", "dialog-summary-box");
    for (const { item, original } of duplicates) {
      const name = original.id ? labels.get(original.id) : original.quizFileName;
      const text = item.quizFileName === name ? name : `${item.quizFileName} 与「${name}」内容相同`;
      list.append(element("li", "", text));
    }
    body.append(list);
  }
  const count = unique.length ? `跳过重复项将添加 ${unique.length} 套题库。` : "";
  const note = material ? "独立副本将从零开始记录进度，原有作答会保留。" : "每份副本将单独记录进度。";
  body.append(element("p", "dialog-description", count + note));

  const close = () => requestCloseDialog(dialog);
  const cancel = createButton({ onClick: close }, "取消");
  const copy = createButton({ onClick: () => dialog.close("copy") }, "保留独立副本");
  const actions = [cancel, copy];
  if (single || unique.length) {
    const label = single ? "打开已有题库" : "跳过重复项";
    actions.push(createButton({ variant: "primary", onClick: () => dialog.close("reuse") }, label));
  }
  const { dialog } = createDialog({
    title,
    size: "sm",
    closedBy: "closerequest",
    content: [body],
    actions,
  });
  document.body.append(dialog);
  signal.addEventListener("abort", close, { once: true });
  const result = new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
  });
  openModalDialog(dialog, { trigger, initialFocus: cancel });
  const choice = await result;
  signal.removeEventListener("abort", close);
  void afterOverlayExit(dialog, () => dialog.remove());
  if (signal.aborted || !choice) {
    return null;
  }
  if (choice === "copy") {
    return { items };
  }
  return single ? { openQuiz: first } : { items: unique };
}
