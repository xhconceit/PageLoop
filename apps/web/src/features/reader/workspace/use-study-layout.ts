import type { ExpanderSide } from "@pageloop/ui/components/expander";
import { type KeyboardEvent, useState } from "react";
import { useStudyStore } from "../../../data/state/study-store";
import { type StudyTool, useStudyButtons } from "./study-tools";

type Layout = {
  tool: StudyTool;
  collapsed: ExpanderSide | null;
  beforeNotes: ExpanderSide | null;
};

function toggleTool(view: Layout, tool: StudyTool): Layout {
  const { collapsed } = view;
  if (collapsed !== "right" && tool === view.tool) {
    // 笔记临时覆盖练习，关闭后还原打开笔记前的视图。
    return {
      tool: "practice",
      collapsed: tool === "notes" ? view.beforeNotes : "right",
      beforeNotes: null,
    };
  }
  return {
    tool,
    collapsed: collapsed === "left" ? "left" : null,
    beforeNotes: tool === "notes" ? collapsed : null,
  };
}

export function useStudyLayout(initialTool: StudyTool) {
  const [view, setView] = useState<Layout>({
    tool: initialTool,
    collapsed: null,
    beforeNotes: null,
  });
  const { tool, collapsed } = view;
  const rail = useStudyButtons();
  const resumePractice = useStudyStore((state) => state.resumePractice);

  function showPanel(next: Layout) {
    if (next.tool === "practice" && next.collapsed !== "right") {
      resumePractice();
    }
    setView(next);
  }

  function closePanel() {
    rail[tool].current?.focus();
    showPanel(toggleTool(view, tool));
  }

  function revealReader() {
    if (collapsed === "left") {
      setView({ ...view, collapsed: null });
    }
  }

  function handleEscape(event: KeyboardEvent) {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      collapsed === "right"
    ) {
      return;
    }
    event.preventDefault();
    if (collapsed === "left") {
      revealReader();
      return;
    }
    closePanel();
  }

  return {
    tool,
    collapsed,
    rail,
    closePanel,
    handleEscape,
    revealReader,
    changeCollapsed(side: ExpanderSide | null) {
      showPanel({ ...view, collapsed: side });
    },
    toggleOnRail(next: StudyTool) {
      showPanel(toggleTool(view, next));
    },
    selectInDrawer(next: StudyTool) {
      showPanel({ tool: next, collapsed: null, beforeNotes: null });
    },
    openForRetry() {
      // 重答已经定位到指定题目，不能再按普通切换恢复上一次练习。
      setView({
        tool: "practice",
        collapsed: collapsed === "left" ? "left" : null,
        beforeNotes: null,
      });
    },
  };
}
