import { appendProps, buildExample, observeExamples } from "../component-examples.js";
import { setRouteLink } from "../router.js";
import { createThemeButton } from "../theme.js";
import { createButton, createIcon } from "../ui/index.js";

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
  #navToggle = null;
  #navLinks = null;
  #activeId = ENTRIES[0].id;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    if (!this.#initialized) {
      this.#buildShell();
      this.#initialized = true;
    }

    observeExamples(this.#root, signal);
    const observer = new ResizeObserver(() => this.#syncNavMode());
    observer.observe(this.#root);
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
    this.#navLinks.addEventListener("toggle", () => {
      const open = this.#navLinks.matches(":popover-open");
      this.#navToggle.ariaExpanded = String(open);
      if (open && !this.#navLinks.contains(document.activeElement)) {
        this.#navLinks.querySelector('[aria-current="location"]')?.focus();
      }
    }, { signal });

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
    if (this.#navLinks.matches(":popover-open")) {
      this.#navLinks.hidePopover();
    }
    if (visible) {
      this.#syncNavMode();
      for (const link of this.#navLinks.querySelectorAll("a")) {
        setRouteLink(link, `/components/${link.dataset.target.replace(/-title$/, "")}`);
      }
      if (shouldFocusHeading && this.#heading) {
        this.#heading.focus({ preventScroll: true });
      }
    }
  }

  showExample(name, shouldFocus) {
    const entry = ENTRIES.find((item) => item.id === `${name}-title`);
    const heading = entry ? this.#root.querySelector(`#${entry.id}`) : this.#heading;
    if (shouldFocus) {
      heading.focus({ preventScroll: true });
    }
    requestAnimationFrame(() => {
      if (!this.#root.hidden) {
        heading.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
  }

  #syncNavMode() {
    if (this.#root.hidden) {
      return;
    }
    // 沿用 CSS 容器断点，窄屏交给浏览器托管顶层、轻关闭和焦点归还。
    const compact = this.#navToggle.checkVisibility();
    if (compact === this.#navLinks.hasAttribute("popover")) {
      return;
    }
    const focusedLink = this.#navLinks.contains(document.activeElement);
    if (compact) {
      this.#navLinks.popover = "auto";
      if (focusedLink) {
        this.#navToggle.focus({ preventScroll: true });
      }
    } else {
      if (this.#navLinks.matches(":popover-open")) {
        this.#navLinks.hidePopover();
      }
      this.#navLinks.removeAttribute("popover");
      if (focusedLink) {
        this.#navLinks.querySelector('[aria-current="location"]')?.focus({ preventScroll: true });
      }
    }
    this.#navLinks.classList.toggle("popover-panel", compact);
    this.#navToggle.ariaExpanded = "false";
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
    headerActions.append(createThemeButton());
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

    this.#navToggle = createButton(
      { size: "sm", className: "components-nav__toggle" },
      "组件目录",
      createIcon("chevron-down"),
    );
    this.#navToggle.setAttribute("aria-expanded", "false");
    nav.append(this.#navToggle);

    this.#navLinks = document.createElement("div");
    this.#navLinks.className = "components-nav__links";
    this.#navLinks.id = "component-examples-links";
    this.#navToggle.setAttribute("aria-controls", this.#navLinks.id);
    this.#navToggle.setAttribute("popovertarget", this.#navLinks.id);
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
      buildExample(section, key);
      appendProps(section, key);
      content.append(section);
    }

    body.append(nav, content);
    wrap.append(header, body);
    this.#root.append(wrap);
    this.replaceChildren(this.#root);
  }
}

export function registerComponentsView() {
  if (!customElements.get("pl-components-view")) {
    customElements.define("pl-components-view", PlComponentsView);
  }
}
