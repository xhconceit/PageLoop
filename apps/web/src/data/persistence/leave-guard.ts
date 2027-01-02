import type { LibraryStorage } from "@pageloop/storage";
import type { StudyState } from "../state/study-types";
import type { LibrarySession } from "./library-session";
import { storageError } from "./save-queue";

type NoteDrafts = StudyState["noteDrafts"];
type LeaveAction = "close" | "discard" | "reload";

export function createLeaveGuard(session: LibrarySession) {
  const { storage, useStatus } = session;
  let finishing = false;

  function leaveFailed(action: LeaveAction, cause: unknown) {
    if (session.disposed) {
      return;
    }
    if (action === "reload") {
      // 重新加载失败不改变已经收到的保存回执。写入失败由队列单独显示。
      useStatus.setState({
        closing: "idle",
        reloadError: session.queue?.hasChanges() ? null : storageError(cause),
      });
      return;
    }
    useStatus.setState({ closing: "confirm", closeError: storageError(cause) });
  }

  function hasDrafts() {
    return Object.keys(session.noteDrafts).length > 0;
  }

  function protectDrafts(action: LeaveAction) {
    if (action === "discard" || !hasDrafts()) {
      return false;
    }
    useStatus.setState({ closing: action === "reload" ? "draft-reload" : "draft-close" });
    return true;
  }

  async function finish(
    target: LibraryStorage,
    action: LeaveAction,
    approvedDrafts?: NoteDrafts,
  ): Promise<void> {
    if (action !== "discard") {
      await session.queue?.flush();
    }
    if (session.disposed) {
      return;
    }
    // 回执会通知其他订阅者，通知期间也可能产生新的编辑。最后检查和发出退出命令之间不能让出执行权。
    if (action !== "discard" && session.queue?.hasChanges()) {
      return finish(target, action, approvedDrafts);
    }
    // 草稿不写入资料库。确认只对当时那份草稿有效，且不能跳过其他记录的保存。
    if (approvedDrafts !== session.noteDrafts && protectDrafts(action)) {
      return;
    }
    finishing = true;
    return action === "reload" ? target.reload() : target.close();
  }

  async function leave(action: LeaveAction, approvedDrafts?: NoteDrafts) {
    const state = useStatus.getState();
    if (
      !storage ||
      session.disposed ||
      state.closing === "pending" ||
      (action === "discard" && state.closing !== "confirm")
    ) {
      return;
    }
    useStatus.setState({ closing: "pending", closeError: null, reloadError: null });
    try {
      await finish(storage, action, approvedDrafts);
    } catch (cause) {
      finishing = false;
      leaveFailed(action, cause);
    }
  }

  function requestClose() {
    if (useStatus.getState().closing === "idle") {
      void leave("close");
    }
  }

  function requestReload() {
    if (useStatus.getState().closing === "idle" && session.queue) {
      void leave("reload");
    }
  }

  function preventReload(event: BeforeUnloadEvent) {
    if (!finishing && (hasDrafts() || session.queue?.hasChanges())) {
      event.preventDefault();
    }
  }

  function listen() {
    window.addEventListener("beforeunload", preventReload);
    if (storage) {
      window.addEventListener("pageloop-close", requestClose);
      window.addEventListener("pageloop-reload", requestReload);
    }
    return () => {
      window.removeEventListener("pageloop-close", requestClose);
      window.removeEventListener("pageloop-reload", requestReload);
      window.removeEventListener("beforeunload", preventReload);
    };
  }

  return {
    listen,
    close: (discard: boolean) => leave(discard ? "discard" : "close"),
    requestReload,
    discardDrafts() {
      const { closing } = useStatus.getState();
      if (closing === "draft-close" || closing === "draft-reload") {
        void leave(closing === "draft-close" ? "close" : "reload", session.noteDrafts);
      }
    },
    cancelClose() {
      const { closing } = useStatus.getState();
      if (closing === "confirm" || closing === "draft-close" || closing === "draft-reload") {
        useStatus.setState({ closing: "idle", closeError: null });
      }
    },
  };
}
