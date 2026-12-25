import { bindDialogFocusRestore, openModalDialog, requestCloseDialog } from "../dialog.js";
import { createIcon } from "../icons.js";
import { navigateTo } from "../router.js";
import { buildSnapshotSummary, commitRecoverySwitch, getState, subscribe } from "../store.js";

function renderPointDetails(point) {
  const wrap = document.createElement("div");
  wrap.className = "recovery-point-meta";
  wrap.append(
    Object.assign(document.createElement("p"), {
      textContent: `版本 ${point.revision} · ${point.materialCount} 份资料 · 下一编号 ${point.nextMaterialId}`,
    }),
    Object.assign(document.createElement("p"), {
      className: "t-caption",
      textContent: `库代号 ${point.generation}`,
    }),
  );
  return wrap;
}

class PlRecoveryView extends HTMLElement {
  #initialized = false;
  #abort = null;
  #unsubscribe = null;
  #root = null;
  #scroll = null;
  #heading = null;
  #currentSlot = null;
  #previousSlot = null;
  #receiptSlot = null;
  #fileInput = null;
  #dialog = null;
  #dialogTitle = null;
  #dialogBody = null;
  #dialogFooter = null;
  #pendingTimer = null;
  #reviewTarget = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildShell();
      this.#initialized = true;
    }

    bindDialogFocusRestore(this.#dialog, signal);

    this.#fileInput.addEventListener(
      "change",
      async () => {
        const file = this.#fileInput.files?.[0];
        this.#fileInput.value = "";
        if (!file) {
          return;
        }
        try {
          const parsed = JSON.parse(await file.text());
          if (!parsed || !Array.isArray(parsed.materials)) {
            throw new Error("备份文件缺少有效的 materials 数组。");
          }
          const summary = buildSnapshotSummary(parsed.materials, parsed.revision ?? 1);
          this.#startPreflight(
            {
              kind: "restore",
              sourceGeneration: `backup:${file.name}`,
              fileName: file.name,
              revision: parsed.revision ?? 1,
              nextMaterialId: parsed.nextMaterialId ?? parsed.materials.length + 1,
              materialCount: parsed.materials.length,
              objectCount: summary.objectCount,
              totalBytes: summary.totalBytes,
              createdAt: parsed.exportedAt || summary.createdAt,
              materials: parsed.materials,
            },
            this.#root.querySelector('[data-role="choose-backup-btn"]'),
          );
        } catch (err) {
          window.dispatchEvent(
            new CustomEvent("pl:toast", {
              detail: {
                message: err instanceof Error ? err.message : "无法读取备份文件。",
                tone: "error",
              },
            }),
          );
        }
      },
      { signal },
    );

    this.#unsubscribe = subscribe((_s, meta = {}) => {
      if (!this.#root.hidden && (meta.reason === "recovery" || meta.reason === "reset" || meta.reason === "state")) {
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
    if (this.#pendingTimer) {
      window.clearTimeout(this.#pendingTimer);
      this.#pendingTimer = null;
    }
  }

  getScrollContainer() {
    return this.#scroll;
  }

  setVisible(visible, shouldFocusHeading = false) {
    if (!this.#root) {
      return;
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
    curSec.append(Object.assign(document.createElement("h2"), { className: "t-h3", textContent: "当前资料库" }));
    this.#currentSlot = document.createElement("div");
    this.#currentSlot.className = "card-stack";
    curSec.append(this.#currentSlot);

    // 从备份恢复区
    const zipSec = document.createElement("section");
    zipSec.className = "recovery-section";
    zipSec.append(
      Object.assign(document.createElement("h2"), { className: "t-h3", textContent: "从 ZIP 备份恢复" }),
      Object.assign(document.createElement("p"), {
        className: "t-caption",
        textContent: "请仅使用来源可信的备份。预检会在本机建立明文副本，确认切换前不会更改当前资料库。",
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
    prevSec.append(
      Object.assign(document.createElement("h2"), { className: "t-h3", textContent: "回退到保留的旧库" }),
      Object.assign(document.createElement("p"), {
        className: "t-caption",
        textContent: "只列出可以预检的旧库，最近保留的排在前面。回退前会复制并试读，当前库也会保留。",
      }),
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
      this.#sync();
      window.dispatchEvent(
        new CustomEvent("pl:toast", { detail: { message: "已重新检查当前资料库状态", tone: "neutral" } }),
      );
    });
    const reopenBtn = document.createElement("button");
    reopenBtn.type = "button";
    reopenBtn.className = "btn btn--secondary";
    reopenBtn.textContent = "重新打开当前库";
    reopenBtn.addEventListener("click", () => navigateTo("/library"));
    footer.append(refreshBtn, reopenBtn);

    main.append(this.#heading, this.#receiptSlot, curSec, zipSec, prevSec, footer);
    this.#scroll.append(main);

    // 预检与整库替换确认弹窗
    this.#dialog = document.createElement("dialog");
    this.#dialog.className = "dialog dialog--sm";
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
    this.#receiptSlot.hidden = true;
    this.#currentSlot.replaceChildren(
      renderPointDetails({
        revision: state.revision,
        materialCount: state.materials.length,
        nextMaterialId: state.nextMaterialId,
        generation: state.generation,
      }),
      Object.assign(document.createElement("p"), {
        className: "t-caption t-num",
        textContent: `可用空间 ${state.availableBytes.toLocaleString("zh-CN")} 字节`,
      }),
    );

    if (!state.previousGenerations.length) {
      this.#previousSlot.replaceChildren(
        Object.assign(document.createElement("p"), { className: "t-body", textContent: "暂无可预检的旧库。" }),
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
      btn.className = "btn btn--secondary btn--sm";
      btn.setAttribute("aria-label", `预检旧库 ${prev.generation}`);
      btn.textContent = "预检旧库";
      btn.addEventListener("click", () => {
        this.#startPreflight(
          {
            kind: "rollback",
            sourceGeneration: prev.generation,
            revision: prev.revision,
            nextMaterialId: prev.nextMaterialId,
            materialCount: prev.materialCount,
            objectCount: prev.objectCount,
            totalBytes: prev.totalBytes,
            createdAt: prev.createdAt,
            materials: prev.materials,
          },
          btn,
        );
      });
      li.append(renderPointDetails(prev), btn);
      ul.append(li);
    }
    this.#previousSlot.replaceChildren(ul);
  }

  #startPreflight(target, trigger) {
    if (this.#pendingTimer) {
      window.clearTimeout(this.#pendingTimer);
    }
    this.#reviewTarget = target;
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
    cancelBtn.addEventListener("click", () => {
      if (this.#pendingTimer) {
        window.clearTimeout(this.#pendingTimer);
        this.#pendingTimer = null;
      }
      requestCloseDialog(this.#dialog);
    });
    this.#dialogFooter.replaceChildren(cancelBtn);

    openModalDialog(this.#dialog, { trigger, initialFocus: cancelBtn });

    this.#pendingTimer = window.setTimeout(() => {
      this.#pendingTimer = null;
      this.#showReviewModal(target);
    }, 450);
  }

  #showReviewModal(target) {
    const state = getState();
    const isRollback = target.kind === "rollback";
    const isEmpty = target.materialCount === 0;

    this.#dialogTitle.textContent = "确认整库替换";
    const bodyFrag = document.createDocumentFragment();

    const targetBox = document.createElement("section");
    targetBox.className = "dialog-summary-box";
    targetBox.append(
      Object.assign(document.createElement("strong"), {
        textContent: isRollback ? "选定的旧库" : "选定的备份",
      }),
      Object.assign(document.createElement("span"), {
        className: "t-num",
        textContent: `快照时间 ${new Date(target.createdAt).toLocaleString("zh-CN")} · 来源版本 ${target.revision} · ${target.materialCount} 份资料 · 数据共 ${target.totalBytes.toLocaleString("zh-CN")} 字节`,
      }),
      Object.assign(document.createElement("span"), {
        textContent: `来源代号 ${target.sourceGeneration}`,
      }),
    );

    const curBox = document.createElement("section");
    curBox.className = "dialog-summary-box";
    curBox.append(
      Object.assign(document.createElement("strong"), { textContent: "当前资料库" }),
      Object.assign(document.createElement("span"), {
        className: "t-num",
        textContent: `版本 ${state.revision} · ${state.materials.length} 份资料 · 下一编号 ${state.nextMaterialId}`,
      }),
    );

    const tip = Object.assign(document.createElement("p"), {
      className: "t-body",
      textContent: "本次将整库替换，不合并学习记录。当前库会原样保留，其中较新的草稿、笔记和答题记录不会带入新库。",
    });

    bodyFrag.append(targetBox, curBox, tip);

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "btn btn--danger";
    confirmBtn.textContent = isRollback ? "确认整库回退" : "确认整库恢复";

    if (isEmpty) {
      confirmBtn.disabled = true;
      const lbl = document.createElement("label");
      lbl.className = "check-field";
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.addEventListener("change", () => {
        confirmBtn.disabled = !chk.checked;
      });
      lbl.append(chk, "我确认将切换到空库，打开后看不到任何资料和学习记录。");
      bodyFrag.append(lbl);
    }

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--secondary";
    cancelBtn.textContent = "取消";
    cancelBtn.addEventListener("click", () => requestCloseDialog(this.#dialog));

    confirmBtn.addEventListener("click", () => {
      commitRecoverySwitch({
        kind: target.kind,
        materials: target.materials,
        revision: target.revision,
        nextMaterialId: target.nextMaterialId,
      });
      this.#dialog.close();
      this.#receiptSlot.hidden = false;
      const banner = document.createElement("div");
      banner.className = "banner banner--success";
      banner.setAttribute("role", "status");
      banner.append(
        createIcon("check", { size: "sm", tone: "success" }),
        `${isRollback ? "回退" : "恢复"}切换已提交。请重新启动 PageLoop 验证全部学习记录。`,
      );
      const launchBtn = document.createElement("button");
      launchBtn.type = "button";
      launchBtn.className = "btn btn--primary btn--sm";
      launchBtn.textContent = "重新启动并验证";
      launchBtn.addEventListener("click", () => navigateTo("/library"));
      const wrap = document.createElement("div");
      wrap.className = "card-stack";
      wrap.append(banner, launchBtn);
      this.#receiptSlot.replaceChildren(wrap);
      launchBtn.focus({ preventScroll: true });
    });

    this.#dialogBody.replaceChildren(bodyFrag);
    this.#dialogFooter.replaceChildren(cancelBtn, confirmBtn);
    cancelBtn.focus({ preventScroll: true });
  }
}

export function registerRecoveryView() {
  if (!customElements.get("pl-recovery-view")) {
    customElements.define("pl-recovery-view", PlRecoveryView);
  }
}
