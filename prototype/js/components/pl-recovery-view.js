import { InvalidBackupArchive } from "../backup-zip.js";
import {
  afterDialogExit,
  bindDialogFocusRestore,
  openModalDialog,
  renderSnapshotDetails,
  requestCloseDialog,
} from "../dialog.js";
import { createIcon } from "../icons.js";
import { validateLibrary } from "../library-data.js";
import { navigateTo } from "../router.js";
import {
  checkRecoverySpace,
  commitRecoverySwitch,
  getState,
  isSessionOnly,
  readBackupFile,
  retryPersist,
  subscribe,
  verifyRecovery,
} from "../store.js";

function renderPointDetails(point) {
  const wrap = document.createElement("div");
  wrap.className = "recovery-point-meta";
  const description = document.createElement("p");
  description.append(
    "版本 ",
    String(point.revision),
    " · ",
    String(point.materialCount),
    " 份资料 · 下一编号 ",
    String(point.nextMaterialId),
  );
  const generation = document.createElement("p");
  generation.className = "t-caption";
  generation.append("库代号 ", point.generation);
  wrap.append(description, generation);
  return wrap;
}

function errorBanner(message) {
  const banner = document.createElement("div");
  banner.className = "status-error-banner";
  banner.setAttribute("role", "alert");
  banner.append(
    createIcon("close"),
    Object.assign(document.createElement("div"), { textContent: message }),
  );
  return banner;
}

function currentLibrary(state) {
  if (state.simulatedError) {
    return errorBanner(
      isSessionOnly(state)
        ? "当前库无法完整读取。可以从备份恢复到当前窗口。"
        : "当前库无法完整读取。将原样保留现有数据，验证新库后再切换。",
    );
  }
  return renderPointDetails({
    revision: state.revision,
    materialCount: state.materials.length,
    nextMaterialId: state.nextMaterialId,
    generation: state.generation,
  });
}

class PlRecoveryView extends HTMLElement {
  #initialized = false;
  #abort = null;
  #unsubscribe = null;
  #root = null;
  #scroll = null;
  #heading = null;
  #currentSlot = null;
  #reopenBtn = null;
  #preflightError = null;
  #previousHint = null;
  #previousSlot = null;
  #receiptSlot = null;
  #receipt = null;
  #fileInput = null;
  #dialog = null;
  #dialogTitle = null;
  #dialogBody = null;
  #dialogFooter = null;
  #preflightId = 0;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildShell();
      this.#initialized = true;
    }

    bindDialogFocusRestore(this.#dialog, signal);

    this.#dialog.addEventListener(
      "close",
      () => {
        if (!this.#dialog.open) {
          this.#preflightId++;
          this.#dialogBody.removeAttribute("aria-busy");
          void afterDialogExit(this.#dialog, () => {
            this.#dialogBody.replaceChildren();
            this.#dialogFooter.replaceChildren();
          });
        }
      },
      { signal },
    );
    this.#fileInput.addEventListener(
      "change",
      () => {
        const file = this.#fileInput.files?.[0];
        this.#fileInput.value = "";
        if (!file) {
          return;
        }
        const trigger = this.#root.querySelector('[data-role="choose-backup-btn"]');
        void this.#startPreflight(async (isCurrent) => {
          const snapshot = await readBackupFile(file, isCurrent);
          return {
            ...snapshot,
            kind: "restore",
            sourceGeneration: snapshot.sourceGeneration || `backup:${file.name}`,
          };
        }, trigger);
      },
      { signal },
    );

    this.#unsubscribe = subscribe((_s, meta = {}) => {
      if (
        !this.#root.hidden &&
        (meta.reason === "recovery" || meta.reason === "reset" || meta.reason === "state")
      ) {
        this.#sync();
      }
    });

    this.#sync();
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#preflightId++;
  }

  getScrollContainer() {
    return this.#scroll;
  }

  setVisible(visible, shouldFocusHeading = false) {
    if (!this.#root) {
      return;
    }
    if (!visible && this.#dialog.open) {
      this.#preflightId++;
      this.#dialog.close();
    }
    this.#root.hidden = !visible;
    if (visible) {
      this.#sync();
      if (shouldFocusHeading && this.#heading) {
        this.#heading.focus({ preventScroll: true });
      }
    }
  }

  #buildShell() {
    this.#root = document.createElement("div");
    this.#root.className = "view-recovery";
    this.#root.hidden = true;

    const header = document.createElement("header");
    header.className = "recovery-header";
    header.textContent = "PageLoop · 恢复维护";

    this.#scroll = document.createElement("div");
    this.#scroll.className = "recovery-scroll";

    const main = document.createElement("div");
    main.className = "recovery-main";

    this.#heading = document.createElement("h1");
    this.#heading.className = "t-page-h1";
    this.#heading.tabIndex = -1;
    this.#heading.textContent = "恢复资料库";

    this.#receiptSlot = document.createElement("div");
    this.#receiptSlot.hidden = true;

    // 当前资料库区
    const curSec = document.createElement("section");
    curSec.className = "recovery-section";
    curSec.append(
      Object.assign(document.createElement("h2"), { className: "t-h3", textContent: "当前资料库" }),
    );
    this.#currentSlot = document.createElement("div");
    this.#currentSlot.className = "card-stack";
    curSec.append(this.#currentSlot);

    // 从备份恢复区
    const zipSec = document.createElement("section");
    zipSec.className = "recovery-section";
    zipSec.append(
      Object.assign(document.createElement("h2"), {
        className: "t-h3",
        textContent: "从 ZIP 备份恢复",
      }),
      Object.assign(document.createElement("p"), {
        className: "t-caption",
        textContent:
          "请仅使用来源可信的备份。预检会在本机建立明文副本，中断后可能保留。确认切换前不会更改当前资料库。",
      }),
    );
    this.#fileInput = document.createElement("input");
    this.#fileInput.type = "file";
    this.#fileInput.accept = ".json,.zip,application/json,application/zip";
    this.#fileInput.hidden = true;
    const chooseBtn = document.createElement("button");
    chooseBtn.type = "button";
    chooseBtn.className = "btn btn--primary";
    chooseBtn.dataset.role = "choose-backup-btn";
    chooseBtn.textContent = "选择备份并预检";
    chooseBtn.addEventListener("click", () => this.#fileInput.click());
    const chooseRow = document.createElement("div");
    chooseRow.append(chooseBtn, this.#fileInput);
    zipSec.append(chooseRow);

    // 回退到保留的旧库区
    const prevSec = document.createElement("section");
    prevSec.className = "recovery-section";
    this.#previousHint = document.createElement("p");
    this.#previousHint.className = "t-caption";
    this.#previousHint.textContent =
      "最近保留的旧库排在前面。回退前会复制并试读，当前库也会保留。";
    prevSec.append(
      Object.assign(document.createElement("h2"), {
        className: "t-h3",
        textContent: "回退到保留的旧库",
      }),
      this.#previousHint,
    );
    this.#previousSlot = document.createElement("div");
    prevSec.append(this.#previousSlot);

    // 底部操作栏
    const footer = document.createElement("footer");
    footer.className = "recovery-footer";
    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "btn btn--secondary";
    refreshBtn.textContent = "重新检查";
    refreshBtn.addEventListener("click", () => {
      if (getState().loadError) {
        retryPersist();
      } else {
        this.#sync();
      }
    });
    const reopenBtn = document.createElement("button");
    this.#reopenBtn = reopenBtn;
    reopenBtn.type = "button";
    reopenBtn.className = "btn btn--secondary";
    reopenBtn.textContent = "重新打开当前库";
    reopenBtn.addEventListener("click", () => navigateTo("/library"));
    footer.append(refreshBtn, reopenBtn);

    main.append(this.#heading, this.#receiptSlot, curSec, zipSec, prevSec, footer);
    this.#scroll.append(main);

    // 预检与整库替换确认弹窗
    this.#dialog = document.createElement("dialog");
    this.#dialog.className = "dialog";
    this.#dialog.setAttribute("closedby", "closerequest");
    this.#dialog.setAttribute("aria-labelledby", "recovery-dialog-title");
    const dHead = document.createElement("div");
    dHead.className = "dialog__header";
    const dHeadText = document.createElement("div");
    dHeadText.className = "dialog__heading";
    this.#dialogTitle = document.createElement("h2");
    this.#dialogTitle.id = "recovery-dialog-title";
    this.#dialogTitle.className = "dialog__title";
    dHeadText.append(
      this.#dialogTitle,
      Object.assign(document.createElement("p"), {
        className: "t-caption",
        textContent: "请在本次操作结束后再关闭或刷新窗口。",
      }),
    );
    dHead.append(dHeadText);
    this.#dialogBody = document.createElement("div");
    this.#dialogBody.className = "dialog__body";
    this.#dialogFooter = document.createElement("div");
    this.#dialogFooter.className = "dialog__footer";
    this.#dialog.append(dHead, this.#dialogBody, this.#dialogFooter);

    this.#root.append(header, this.#scroll, this.#dialog);
    this.replaceChildren(this.#root);
  }

  #sync() {
    const state = getState();
    const pending = state.pendingRecovery;
    const onlyReceipt = pending && !state.recoveryFailed;
    for (const sibling of this.#receiptSlot.parentElement.children) {
      if (sibling !== this.#heading && sibling !== this.#receiptSlot) {
        sibling.hidden = Boolean(onlyReceipt) || (Boolean(pending) && sibling.tagName === "FOOTER");
      }
    }
    this.#receiptSlot.hidden = !pending;
    if (state.checkingRecovery) {
      this.#receiptSlot.replaceChildren(
        Object.assign(document.createElement("p"), {
          role: "status",
          textContent: "正在检查待验证的资料库…",
        }),
      );
      return;
    }
    if (this.#receipt !== pending) {
      this.#receipt = pending;
      if (pending) {
        this.#showReceipt(pending, state.recoveryFailed);
      }
    }
    if (onlyReceipt) {
      return;
    }
    this.#reopenBtn.hidden = state.simulatedError;
    this.#currentSlot.replaceChildren(
      currentLibrary(state),
      Object.assign(document.createElement("p"), {
        className: "t-caption t-num",
        textContent: isSessionOnly(state)
          ? "切换结果仅在当前窗口保留，刷新后清空。"
          : "预检会核对保留新旧资料库所需的空间。",
      }),
    );

    this.#previousHint.hidden = !state.previousGenerations.length;
    if (!state.previousGenerations.length) {
      this.#previousSlot.replaceChildren(
        Object.assign(document.createElement("p"), {
          className: "t-body",
          textContent: "暂无可预检的旧库。",
        }),
      );
      return;
    }

    const ul = document.createElement("ul");
    ul.className = "card-stack";
    for (const prev of state.previousGenerations) {
      const li = document.createElement("li");
      li.className = "recovery-point-card";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn--secondary";
      btn.setAttribute("aria-label", `预检旧库 ${prev.generation}`);
      btn.textContent = "预检旧库";
      btn.addEventListener("click", () => {
        void this.#startPreflight(() => {
          validateLibrary(prev);
          return { ...prev, kind: "rollback", sourceGeneration: prev.generation };
        }, btn);
      });
      li.append(renderPointDetails(prev), btn);
      ul.append(li);
    }
    this.#previousSlot.replaceChildren(ul);
  }

  async #startPreflight(readTarget, trigger) {
    const id = ++this.#preflightId;
    this.#preflightError?.remove();
    const expected = getState();
    this.#dialogTitle.textContent = "核对资料库";
    this.#dialogBody.replaceChildren(
      Object.assign(document.createElement("p"), {
        className: "t-body",
        textContent: "正在逐本试读教材、题库和学习记录…",
      }),
    );
    this.#dialogBody.firstChild.setAttribute("role", "status");

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.textContent = "取消";
    cancelBtn.addEventListener("click", () => requestCloseDialog(this.#dialog));
    this.#dialogFooter.replaceChildren(cancelBtn);
    openModalDialog(this.#dialog, { trigger, initialFocus: cancelBtn });
    this.#dialogBody.setAttribute("aria-busy", "true");
    this.#dialogBody.firstChild.setAttribute("aria-live", "polite");
    try {
      const isCurrent = () => this.#preflightId === id && this.#dialog.open && this.isConnected;
      const target = await readTarget(isCurrent);
      if (this.#preflightId !== id || !this.#dialog.open || !this.isConnected) {
        return;
      }
      await checkRecoverySpace(target, expected);
      if (!isCurrent()) {
        return;
      }
      this.#showReviewModal(target, expected, isCurrent);
    } catch (err) {
      if (this.#preflightId !== id || !this.#dialog.open || !this.isConnected) {
        return;
      }
      const message =
        err instanceof InvalidBackupArchive
          ? "无法验证全部资料、原件和学习记录，请检查来源是否完整。"
          : `预检未通过。${err.message}当前资料库未更改。`;
      this.#preflightError = errorBanner(message);
      this.#currentSlot.append(this.#preflightError);
      this.#dialog.close();
    } finally {
      if (this.#preflightId === id) {
        this.#dialogBody.removeAttribute("aria-busy");
      }
    }
  }

  #showError(message) {
    const error = document.createElement("p");
    error.className = "banner banner--error";
    error.setAttribute("role", "alert");
    error.textContent = message;
    this.#dialogBody.replaceChildren(error);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "btn btn--secondary";
    close.textContent = "关闭";
    close.addEventListener("click", () => requestCloseDialog(this.#dialog));
    this.#dialogFooter.replaceChildren(close);
    close.focus({ preventScroll: true });
  }

  #showReviewModal(target, state, isCurrent) {
    const isRollback = target.kind === "rollback";
    const isEmpty = target.materialCount === 0;

    this.#dialogTitle.textContent = "确认整库替换";
    const bodyFrag = document.createDocumentFragment();

    const targetBox = document.createElement("section");
    targetBox.className = "recovery-review";
    const source = document.createElement("p");
    source.className = "recovery-source";
    source.append("来源代号 ", target.sourceGeneration);
    targetBox.append(
      Object.assign(document.createElement("h3"), {
        textContent: isRollback ? "选定的旧库" : "选定的备份",
      }),
      renderSnapshotDetails({ ...target, sourceRevision: target.revision, fileName: null }),
      source,
    );

    const preview = document.createElement("p");
    preview.className = "t-num";
    preview.append(
      "新库版本 ",
      "0",
      "，下一编号 ",
      String(Math.max(target.nextMaterialId, state.nextMaterialId)),
      "。",
    );
    if (!isSessionOnly(state)) {
      preview.append("已核对教材图片及保存新旧资料库所需的空间。");
    }

    const curBox = document.createElement("section");
    curBox.className = "recovery-review";
    curBox.append(
      Object.assign(document.createElement("h3"), { textContent: "当前资料库" }),
      currentLibrary(state),
      preview,
    );

    const tip = Object.assign(document.createElement("p"), {
      className: "t-body",
      textContent:
        "本次将整库替换，不合并学习记录。当前库会原样保留，其中较新的草稿、笔记和答题记录不会带入新库。",
    });

    bodyFrag.append(targetBox, curBox, tip);

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "btn btn--danger";
    confirmBtn.textContent = isRollback ? "确认整库回退" : "确认整库恢复";

    let confirmEmpty = false;
    if (isEmpty) {
      confirmBtn.disabled = true;
      const lbl = document.createElement("label");
      lbl.className = "recovery-empty example-control";
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.addEventListener("change", () => {
        confirmEmpty = chk.checked;
        confirmBtn.disabled = !confirmEmpty;
      });
      lbl.append(chk, "我确认将切换到空库，打开后看不到任何资料和学习记录。");
      bodyFrag.append(lbl);
    }

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.textContent = "取消";
    cancelBtn.addEventListener("click", () => requestCloseDialog(this.#dialog));

    confirmBtn.addEventListener("click", async () => {
      if (!isCurrent() || confirmBtn.disabled) {
        return;
      }
      confirmBtn.disabled = true;
      this.#dialogBody.setAttribute("aria-busy", "true");
      const checkbox = this.#dialogBody.querySelector('input[type="checkbox"]');
      if (checkbox) {
        checkbox.disabled = true;
      }
      try {
        await commitRecoverySwitch(target, state, confirmEmpty, isCurrent);
        if (!isCurrent()) {
          return;
        }
        this.#dialog.close();
        this.#receiptSlot.querySelector("button").focus({ preventScroll: true });
      } catch (err) {
        if (isCurrent()) {
          this.#showError(`切换未完成。${err.message}当前资料库未更改。`);
        }
      } finally {
        if (isCurrent()) {
          this.#dialogBody.removeAttribute("aria-busy");
        }
      }
    });

    this.#dialogBody.replaceChildren(bodyFrag);
    this.#dialogFooter.replaceChildren(cancelBtn, confirmBtn);
    cancelBtn.focus({ preventScroll: true });
  }

  #showReceipt({ kind }, failed) {
    const banner = document.createElement("p");
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    banner.textContent = `${kind === "rollback" ? "回退" : "恢复"}切换已提交。请重新启动 PageLoop 验证全部学习记录。`;
    function showFailure() {
      banner.className = "banner banner--error";
      banner.setAttribute("role", "alert");
      banner.textContent =
        "新库未能重新打开，数据已保留。请重试验证，或在下方重新预检备份、回退到旧库。";
    }
    if (failed) {
      showFailure();
    }
    const launchBtn = document.createElement("button");
    launchBtn.type = "button";
    launchBtn.className = "btn btn--primary";
    launchBtn.textContent = "重新启动并验证";
    launchBtn.addEventListener("click", async () => {
      launchBtn.disabled = true;
      launchBtn.setAttribute("aria-busy", "true");
      for (const section of this.#root.querySelectorAll(".recovery-section")) {
        section.inert = true;
      }
      banner.className = "";
      banner.setAttribute("role", "status");
      banner.textContent = "正在重新启动，请等待资料库完整打开…";
      try {
        await verifyRecovery();
        navigateTo("/library");
      } catch {
        showFailure();
        launchBtn.disabled = false;
        launchBtn.removeAttribute("aria-busy");
        launchBtn.focus({ preventScroll: true });
      } finally {
        for (const section of this.#root.querySelectorAll(".recovery-section")) {
          section.inert = false;
        }
      }
    });
    const wrap = document.createElement("div");
    wrap.className = "recovery-receipt";
    wrap.append(banner, launchBtn);
    this.#receiptSlot.replaceChildren(wrap);
  }
}

export function registerRecoveryView() {
  if (!customElements.get("pl-recovery-view")) {
    customElements.define("pl-recovery-view", PlRecoveryView);
  }
}
