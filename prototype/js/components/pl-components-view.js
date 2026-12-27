import { appendProps, buildExample, observeExamples } from "../component-examples.js";
import { bindDialogFocusRestore, requestCloseDialog } from "../dialog.js";
import { createIcon } from "../icons.js";
import { linkHref } from "../router.js";
import { isDarkTheme, toggleTheme } from "../theme.js";

const CATEGORIES = ["导航", "反馈", "信息展示", "表单", "操作"];

const ENTRIES = [
  { id: "expander-title", name: "Expander", label: "分栏显隐控件", category: "导航" },
  { id: "segments-title", name: "Segments", label: "分段控件", category: "导航" },
  { id: "tabs-title", name: "Tabs", label: "标签页", category: "导航" },
  { id: "pager-title", name: "Pager", label: "页码分页器", category: "导航" },
  { id: "progress-title", name: "Progress", label: "进度条", category: "反馈" },
  { id: "banner-title", name: "Banner", label: "反馈横幅", category: "反馈" },
  { id: "badge-title", name: "Badge", label: "徽标", category: "信息展示" },
  { id: "icon-title", name: "Icon", label: "图标", category: "信息展示" },
  { id: "checkbox-title", name: "Checkbox", label: "多选框", category: "表单" },
  { id: "radio-title", name: "Radio", label: "单选框", category: "表单" },
  { id: "textarea-title", name: "Textarea", label: "多行文本域", category: "表单" },
  { id: "select-title", name: "Select", label: "下拉选择器", category: "表单" },
  { id: "input-title", name: "Input", label: "输入框", category: "表单" },
  { id: "dialog-title", name: "Dialog", label: "弹窗", category: "操作" },
  { id: "button-title", name: "Button", label: "按钮", category: "操作" },
];

class PlComponentsView extends HTMLElement {
  #initialized = false;
  #abort = null;
  #root = null;
  #heading = null;
  #themeBtn = null;
  #navToggle = null;
  #navLinks = null;
  #sampleDialog = null;
  #activeId = ENTRIES[0].id;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildShell();
      this.#initialized = true;
    }

    bindDialogFocusRestore(this.#sampleDialog, signal);
    observeExamples(this.#root, signal);
    this.#root.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && this.#navLinks.dataset.open === "true") {
          this.#navLinks.dataset.open = "false";
          this.#navToggle.setAttribute("aria-expanded", "false");
          this.#navToggle.focus();
        }
      },
      { signal },
    );

    window.addEventListener(
      "pl:theme-change",
      (event) => {
        this.#themeBtn?.setAttribute("aria-pressed", String(Boolean(event.detail?.dark)));
      },
      { signal },
    );

    this.#root.addEventListener(
      "scroll",
      () => {
        const containerTop = this.#root.getBoundingClientRect().top;
        let current = ENTRIES[0].id;
        for (const e of ENTRIES) {
          const el = this.#root.querySelector(`#${e.id}`);
          if (
            el &&
            el.getBoundingClientRect().top - containerTop <=
              parseFloat(getComputedStyle(el).scrollMarginTop) + 1
          ) {
            current = e.id;
          }
        }
        if (current !== this.#activeId) {
          this.#activeId = current;
          this.#syncActiveLink();
        }
      },
      { signal, passive: true },
    );

    this.#themeBtn.setAttribute("aria-pressed", String(isDarkTheme()));
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#abort = null;
  }

  getScrollContainer() {
    return this.#root;
  }

  setVisible(visible, shouldFocusHeading = false) {
    if (!this.#root) {
      return;
    }
    this.#root.hidden = !visible;
    if (visible) {
      for (const link of this.#navLinks.querySelectorAll("a")) {
        link.href = linkHref(`#${link.dataset.target}`, "#/components");
      }
      this.#themeBtn.setAttribute("aria-pressed", String(isDarkTheme()));
      if (shouldFocusHeading && this.#heading) {
        this.#heading.focus({ preventScroll: true });
      }
    }
  }

  #syncActiveLink() {
    for (const a of this.#navLinks.querySelectorAll("a")) {
      if (a.dataset.target === this.#activeId) {
        a.setAttribute("aria-current", "location");
      } else {
        a.removeAttribute("aria-current");
      }
    }
  }

  #buildShell() {
    this.#root = document.createElement("div");
    this.#root.className = "view-components components-scroll";
    this.#root.hidden = true;

    const wrap = document.createElement("div");
    wrap.className = "components-wrap";

    // 页头
    const header = document.createElement("header");
    header.className = "components-header";
    this.#heading = document.createElement("h1");
    this.#heading.className = "t-page-h1";
    this.#heading.tabIndex = -1;
    this.#heading.textContent = "基础组件";

    const headerActions = document.createElement("div");
    headerActions.className = "components-header__actions";
    this.#themeBtn = document.createElement("button");
    this.#themeBtn.type = "button";
    this.#themeBtn.className = "btn btn--theme btn--xs btn--pill";
    this.#themeBtn.setAttribute("aria-pressed", String(isDarkTheme()));
    this.#themeBtn.textContent = "深色模式";
    this.#themeBtn.addEventListener("click", () => {
      const dark = toggleTheme();
      this.#themeBtn.setAttribute("aria-pressed", String(dark));
    });
    headerActions.append(this.#themeBtn);
    header.append(this.#heading, headerActions);

    const body = document.createElement("div");
    body.className = "components-body";

    // 左侧分类目录
    const nav = document.createElement("nav");
    nav.className = "components-nav";
    nav.setAttribute("aria-label", "组件目录");

    nav.append(
      Object.assign(document.createElement("p"), {
        className: "components-nav__title",
        textContent: "组件目录",
      }),
    );

    this.#navToggle = document.createElement("button");
    this.#navToggle.type = "button";
    this.#navToggle.className = "btn btn--secondary btn--sm components-nav__toggle";
    this.#navToggle.setAttribute("aria-expanded", "false");
    this.#navToggle.append("组件目录", createIcon("chevron-down"));
    this.#navToggle.addEventListener("click", () => {
      const open = this.#navLinks.dataset.open !== "true";
      this.#navLinks.dataset.open = String(open);
      this.#navToggle.setAttribute("aria-expanded", String(open));
    });
    nav.append(this.#navToggle);

    this.#navLinks = document.createElement("div");
    this.#navLinks.className = "components-nav__links";
    this.#navLinks.id = "component-examples-links";
    this.#navToggle.setAttribute("aria-controls", this.#navLinks.id);
    for (const cat of CATEGORIES) {
      const group = document.createElement("div");
      group.append(
        Object.assign(document.createElement("h2"), {
          className: "components-nav__cat",
          textContent: cat,
        }),
      );
      const ul = document.createElement("ul");
      for (const e of ENTRIES.filter((x) => x.category === cat)) {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.className = "components-nav__link";
        a.dataset.target = e.id;
        a.append(
          Object.assign(document.createElement("span"), { textContent: e.name }),
          Object.assign(document.createElement("span"), {
            className: "t-caption",
            textContent: e.label,
          }),
        );
        a.addEventListener("click", (event) => {
          event.preventDefault();
          this.#activeId = e.id;
          this.#syncActiveLink();
          this.#navLinks.dataset.open = "false";
          this.#navToggle.setAttribute("aria-expanded", "false");
          const heading = this.#root.querySelector(`#${e.id}`);
          heading.focus({ preventScroll: true });
          heading.scrollIntoView({ block: "start" });
        });
        li.append(a);
        ul.append(li);
      }
      group.append(ul);
      this.#navLinks.append(group);
    }
    this.#syncActiveLink();
    nav.append(this.#navLinks);

    // 示例区
    const content = document.createElement("div");
    content.className = "components-content";

    // 示例弹窗
    this.#sampleDialog = document.createElement("dialog");
    this.#sampleDialog.className = "dialog";
    this.#sampleDialog.setAttribute("closedby", "any");
    this.#sampleDialog.setAttribute("aria-labelledby", "sample-dialog-title");
    const sdHead = document.createElement("div");
    sdHead.className = "dialog__header";
    const sdTitle = Object.assign(document.createElement("h2"), {
      id: "sample-dialog-title",
      className: "dialog__title",
      textContent: "使用提示",
    });
    this.#sampleDialog.setAttribute("aria-describedby", "sample-dialog-hint");
    sdHead.append(
      sdTitle,
      Object.assign(document.createElement("p"), {
        id: "sample-dialog-hint",
        className: "dialog-description",
        textContent: "按 Esc 或点击弹窗外部即可关闭。",
      }),
    );
    const sdFoot = document.createElement("div");
    sdFoot.className = "dialog__footer";
    const sdOk = document.createElement("button");
    sdOk.type = "button";
    sdOk.className = "btn btn--primary";
    sdOk.textContent = "知道了";
    sdOk.addEventListener("click", () => requestCloseDialog(this.#sampleDialog));
    sdFoot.append(sdOk);
    this.#sampleDialog.append(sdHead, sdFoot);

    for (const entry of ENTRIES) {
      const section = document.createElement("section");
      section.className = "example-section";
      section.setAttribute("aria-labelledby", entry.id);
      const heading = document.createElement("h2");
      heading.id = entry.id;
      heading.tabIndex = -1;
      const label = document.createElement("span");
      if (entry.id === "expander-title") {
        label.id = "split-view-controls-title";
      }
      label.append(entry.name, " ", entry.label);
      heading.append(label);
      section.append(heading);
      const key = entry.name.toLowerCase();
      buildExample(section, key, this.#sampleDialog);
      appendProps(section, key);
      content.append(section);
    }

    body.append(nav, content);
    wrap.append(header, body);
    this.#root.append(wrap, this.#sampleDialog);
    this.replaceChildren(this.#root);
  }
}

export function registerComponentsView() {
  if (!customElements.get("pl-components-view")) {
    customElements.define("pl-components-view", PlComponentsView);
  }
}
