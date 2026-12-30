import { materialLabels, quizLabels } from "../library-data.js";
import { getMaterialQuizzes } from "../store.js";
import { createButton, createIcon } from "../ui/index.js";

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

  function syncRow(row, item, name, file, value, current) {
    row.value = value;
    row.dataset.materialId = item.id;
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

  function sync(entries, labels) {
    empty.hidden = entries.length > 0;
    list.hidden = !entries.length;
    while (list.childElementCount > entries.length) {
      list.lastElementChild.remove();
    }
    for (const [i, entry] of entries.entries()) {
      let row = list.children[i];
      if (!row) {
        row = createButton(
          { variant: "tool", className: "import-library__item" },
          document.createElement("span"),
          document.createElement("small"),
          createIcon("check"),
        );
        list.append(row);
      }
      syncRow(
        row,
        entry.material,
        labels.get(entry.material.id),
        entry.fileName,
        entry.key,
        entry.current,
      );
      row.dataset.quizId = entry.quiz?.id ?? "";
    }
  }
  return { section, sync };
}

export function createImportLibrary(onSelect) {
  const trigger = createButton(
    { variant: "tool", size: "xs", className: "import-library-trigger" },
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
  function sync(items, selectedBook, selectedQuizzes = []) {
    materials = items;
    trigger.hidden = !items.length;
    if (trigger.hidden) {
      close();
    }
    const labels = materialLabels(items);
    const chosen = Array.isArray(selectedQuizzes)
      ? selectedQuizzes
      : selectedQuizzes
        ? [selectedQuizzes]
        : [];
    const chosenKeys = new Set(chosen.map((item) => item?.reuseKey).filter(Boolean));
    books.sync(
      items.map((material) => ({
        material,
        quiz: null,
        key: material.id,
        fileName: material.fileName,
        current: material.id === selectedBook?.id,
      })),
      labels,
    );
    const quizEntries = [];
    for (const material of items) {
      const entries = getMaterialQuizzes(material);
      const names = quizLabels(entries);
      for (const quiz of entries) {
        const key = `${material.id}:${quiz.id}`;
        quizEntries.push({
          material,
          quiz,
          key,
          fileName: names.get(quiz.id),
          current: chosenKeys.has(key),
        });
      }
    }
    quizzes.sync(quizEntries, labels);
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
    const item = materials.find((material) => material.id === row.dataset.materialId);
    if (!item) {
      return;
    }
    const kind = row.parentElement.dataset.kind;
    const quiz =
      kind === "quiz"
        ? getMaterialQuizzes(item).find((entry) => entry.id === row.dataset.quizId)
        : null;
    if (kind === "quiz" && !quiz) {
      return;
    }
    close();
    onSelect(kind, item, quiz);
    trigger.focus({ preventScroll: true });
  });
  return { trigger, panel, sync, close };
}
