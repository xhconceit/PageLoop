import { createIcon } from "../icons.js";
import { materialLabels } from "../library-data.js";

function button(className, ...children) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.append(...children);
  return node;
}

function createGroup(kind, title) {
  const section = document.createElement("section");
  const heading = document.createElement("h3");
  heading.id = `import-library-${kind}`;
  heading.textContent = title;
  section.setAttribute("aria-labelledby", heading.id);
  const list = document.createElement("div");
  list.className = "import-library__list";
  list.dataset.kind = kind;
  const empty = document.createElement("p");
  empty.textContent = kind === "book" ? "暂无教材" : "暂无题库";
  section.append(heading, list, empty);

  function syncRow(row, item, name, current) {
    const file = kind === "book" ? item.fileName : item.quizFileName || "配套题库.json";
    row.value = item.id;
    row.title = `${name} · ${file}`;
    const [label, filename, check] = row.children;
    if (label.textContent !== name) {
      label.textContent = name;
    }
    if (filename.textContent !== file) {
      filename.textContent = file;
    }
    check.hidden = !current;
    row.setAttribute("aria-current", String(current));
  }

  function sync(items, labels, selected) {
    empty.hidden = items.length > 0;
    list.hidden = !items.length;
    while (list.childElementCount > items.length) {
      list.lastElementChild.remove();
    }
    for (const [i, item] of items.entries()) {
      let row = list.children[i];
      if (!row) {
        row = button(
          "btn btn--tool import-library__item",
          document.createElement("span"),
          document.createElement("small"),
          createIcon("check"),
        );
        list.append(row);
      }
      syncRow(row, item, labels.get(item.id), item.id === selected?.id);
    }
  }
  return { section, sync };
}

export function createImportLibrary(onSelect) {
  const trigger = button(
    "btn btn--xs btn--tool import-library-trigger",
    createIcon("library"),
    "从资料库选",
  );
  const panel = document.createElement("section");
  panel.id = "import-library";
  panel.className = "popover-panel import-library";
  panel.popover = "auto";
  panel.tabIndex = -1;
  panel.setAttribute("aria-label", "从资料库选");
  trigger.setAttribute("popovertarget", panel.id);
  trigger.setAttribute("aria-controls", panel.id);
  trigger.hidden = true;
  const books = createGroup("book", "已有教材");
  const quizzes = createGroup("quiz", "已有题库");
  panel.append(books.section, quizzes.section);

  let materials = [];
  function close() {
    if (panel.matches(":popover-open")) {
      panel.hidePopover();
    }
  }
  function sync(items, selectedBook, selectedQuiz) {
    materials = items;
    trigger.hidden = !items.length;
    if (trigger.hidden) {
      close();
    }
    const labels = materialLabels(items);
    books.sync(items, labels, selectedBook);
    quizzes.sync(
      items.filter((item) => item.questions.length),
      labels,
      selectedQuiz,
    );
  }
  // Tab 离开列表时收起浮层，避免下一项表单控件被遮挡。点回入口交给原生切换。
  panel.addEventListener("focusout", ({ relatedTarget }) => {
    if (relatedTarget && relatedTarget !== trigger && !panel.contains(relatedTarget)) {
      close();
    }
  });
  panel.addEventListener("click", (event) => {
    const row = event.target.closest("button");
    if (!row || !panel.matches(":popover-open")) {
      return;
    }
    const item = materials.find((material) => material.id === row.value);
    if (!item) {
      return;
    }
    close();
    onSelect(row.parentElement.dataset.kind, item);
    trigger.focus({ preventScroll: true });
  });
  return { trigger, panel, sync, close };
}
