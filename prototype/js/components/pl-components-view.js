import { bindDialogFocusRestore, openModalDialog, requestCloseDialog } from "../dialog.js";
import { createIcon } from "../icons.js";
import { navigateTo } from "../router.js";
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
  #scroll = null;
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

    window.addEventListener(
      "pl:theme-change",
      (event) => {
        this.#themeBtn?.setAttribute("aria-pressed", String(Boolean(event.detail?.dark)));
      },
      { signal },
    );

    this.#scroll.addEventListener(
      "scroll",
      () => {
        const containerTop = this.#scroll.getBoundingClientRect().top;
        let current = ENTRIES[0].id;
        for (const e of ENTRIES) {
          const el = this.#root.querySelector(`#${e.id}`);
          if (el && el.getBoundingClientRect().top - containerTop <= 80) {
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
    return this.#scroll;
  }

  setVisible(visible, shouldFocusHeading = false) {
    if (!this.#root) {
      return;
    }
    this.#root.hidden = !visible;
    if (visible) {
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
    this.#root.className = "view-components";
    this.#root.hidden = true;

    this.#scroll = document.createElement("div");
    this.#scroll.className = "components-scroll";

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
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "btn btn--secondary btn--xs";
    backBtn.textContent = "返回资料库";
    backBtn.addEventListener("click", () => navigateTo("/library"));

    this.#themeBtn = document.createElement("button");
    this.#themeBtn.type = "button";
    this.#themeBtn.className = "btn btn--theme btn--xs btn--pill";
    this.#themeBtn.setAttribute("aria-pressed", String(isDarkTheme()));
    this.#themeBtn.append(createIcon("moon", { size: "xs" }), "深色模式");
    this.#themeBtn.addEventListener("click", () => {
      const dark = toggleTheme();
      this.#themeBtn.setAttribute("aria-pressed", String(dark));
    });
    headerActions.append(backBtn, this.#themeBtn);
    header.append(this.#heading, headerActions);

    const body = document.createElement("div");
    body.className = "components-body";

    // 左侧分类目录
    const nav = document.createElement("nav");
    nav.className = "components-nav";
    nav.setAttribute("aria-label", "组件目录");

    nav.append(
      Object.assign(document.createElement("p"), { className: "components-nav__title", textContent: "组件目录" }),
    );

    this.#navToggle = document.createElement("button");
    this.#navToggle.type = "button";
    this.#navToggle.className = "btn btn--secondary btn--sm components-nav__toggle";
    this.#navToggle.setAttribute("aria-expanded", "false");
    this.#navToggle.append("组件目录", createIcon("chevron-down", { size: "xs" }));
    this.#navToggle.addEventListener("click", () => {
      const open = this.#navLinks.dataset.open !== "true";
      this.#navLinks.dataset.open = String(open);
      this.#navToggle.setAttribute("aria-expanded", String(open));
    });
    nav.append(this.#navToggle);

    this.#navLinks = document.createElement("div");
    this.#navLinks.className = "components-nav__links";
    for (const cat of CATEGORIES) {
      const group = document.createElement("div");
      group.append(
        Object.assign(document.createElement("h2"), { className: "components-nav__cat", textContent: cat }),
      );
      const ul = document.createElement("ul");
      for (const e of ENTRIES.filter((x) => x.category === cat)) {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.className = "components-nav__link";
        a.href = `#${e.id}`;
        a.dataset.target = e.id;
        a.append(
          Object.assign(document.createElement("span"), { textContent: e.name }),
          Object.assign(document.createElement("span"), { className: "t-caption", textContent: e.label }),
        );
        a.addEventListener("click", (event) => {
          event.preventDefault();
          this.#activeId = e.id;
          this.#syncActiveLink();
          this.#navLinks.dataset.open = "false";
          this.#navToggle.setAttribute("aria-expanded", "false");
          this.#root.querySelector(`#${e.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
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
    this.#sampleDialog.className = "dialog dialog--sm";
    this.#sampleDialog.setAttribute("closedby", "any");
    this.#sampleDialog.setAttribute("aria-labelledby", "sample-dialog-title");
    const sdHead = document.createElement("div");
    sdHead.className = "dialog__header";
    const sdTitle = Object.assign(document.createElement("h2"), {
      id: "sample-dialog-title",
      className: "dialog__title",
      textContent: "确认示例弹窗",
    });
    const sdClose = document.createElement("button");
    sdClose.type = "button";
    sdClose.className = "btn btn--tool btn--circle";
    sdClose.setAttribute("aria-label", "关闭示例弹窗");
    sdClose.append(createIcon("close", { size: "sm" }));
    sdClose.addEventListener("click", () => requestCloseDialog(this.#sampleDialog));
    sdHead.append(sdTitle, sdClose);
    const sdBody = document.createElement("div");
    sdBody.className = "dialog__body";
    sdBody.append(
      Object.assign(document.createElement("p"), {
        className: "t-body",
        textContent: "原生 <dialog closedby=\"any\"> 弹窗，支持 Esc 与外部点击轻关闭，关闭后焦点自动归还触发按钮。",
      }),
    );
    const sdFoot = document.createElement("div");
    sdFoot.className = "dialog__footer";
    const sdOk = document.createElement("button");
    sdOk.type = "button";
    sdOk.className = "btn btn--primary btn--sm";
    sdOk.textContent = "知道了";
    sdOk.addEventListener("click", () => requestCloseDialog(this.#sampleDialog));
    sdFoot.append(sdOk);
    this.#sampleDialog.append(sdHead, sdBody, sdFoot);

    content.append(
      this.#section("expander-title", "Expander 分栏显隐控件", this.#buildExpanderDemo()),
      this.#section("segments-title", "Segments 分段控件", this.#buildSegmentsDemo()),
      this.#section("tabs-title", "Tabs 标签页", this.#buildTabsDemo()),
      this.#section("pager-title", "Pager 页码分页器", this.#buildPagerDemo()),
      this.#section("progress-title", "Progress 进度条", this.#buildProgressDemo()),
      this.#section("banner-title", "Banner 反馈横幅", this.#buildBannerDemo()),
      this.#section("badge-title", "Badge 徽标", this.#buildBadgeDemo()),
      this.#section("icon-title", "Icon 图标", this.#buildIconDemo()),
      this.#section("checkbox-title", "Checkbox 多选框", this.#buildCheckboxDemo()),
      this.#section("radio-title", "Radio 单选框", this.#buildRadioDemo()),
      this.#section("textarea-title", "Textarea 多行文本域", this.#buildTextareaDemo()),
      this.#section("select-title", "Select 下拉选择器", this.#buildSelectDemo()),
      this.#section("input-title", "Input 输入框", this.#buildInputDemo()),
      this.#section("dialog-title", "Dialog 弹窗", this.#buildDialogDemo()),
      this.#section("button-title", "Button 按钮", this.#buildButtonDemo()),
    );

    body.append(nav, content);
    wrap.append(header, body);
    this.#scroll.append(wrap);
    this.#root.append(this.#scroll, this.#sampleDialog);
    this.replaceChildren(this.#root);
  }

  #section(id, title, node) {
    const sec = document.createElement("section");
    sec.className = "example-section";
    sec.setAttribute("aria-labelledby", id);
    const h2 = Object.assign(document.createElement("h2"), {
      id,
      className: "t-h3",
      textContent: title,
    });
    h2.tabIndex = -1;
    sec.append(h2, node);
    return sec;
  }

  #buildExpanderDemo() {
    const row = document.createElement("div");
    row.className = "example-section__row";
    const status = Object.assign(document.createElement("span"), {
      className: "t-meta",
      textContent: "当前状态：双栏展开",
    });
    const cap = document.createElement("div");
    cap.className = "expander";
    cap.setAttribute("role", "group");
    cap.setAttribute("aria-label", "分栏显隐示例");
    const left = document.createElement("button");
    left.type = "button";
    left.className = "expander__btn";
    left.setAttribute("aria-label", "向左收起");
    left.append(createIcon("chevron-left", { size: "xs" }));
    const right = document.createElement("button");
    right.type = "button";
    right.className = "expander__btn";
    right.setAttribute("aria-label", "向右收起");
    right.append(createIcon("chevron-right", { size: "xs" }));
    left.addEventListener("click", () => {
      status.textContent = "当前状态：左侧收起";
    });
    right.addEventListener("click", () => {
      status.textContent = "当前状态：右侧收起";
    });
    cap.append(left, right);
    row.append(cap, status);
    return row;
  }

  #buildSegmentsDemo() {
    const row = document.createElement("div");
    row.className = "example-section__row";
    const seg = document.createElement("div");
    seg.className = "demo-segment";
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", "翻页效果示例");
    const labels = ["平移", "覆盖", "无动画"];
    labels.forEach((lbl, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "demo-segment__btn";
      b.setAttribute("aria-pressed", String(idx === 0));
      b.textContent = lbl;
      b.addEventListener("click", () => {
        for (const x of seg.children) {
          x.setAttribute("aria-pressed", String(x === b));
        }
      });
      seg.append(b);
    });
    row.append(seg);
    return row;
  }

  #buildTabsDemo() {
    const stack = document.createElement("div");
    stack.className = "example-section__stack";
    const list = document.createElement("div");
    list.className = "tabs";
    list.setAttribute("role", "tablist");
    list.setAttribute("aria-label", "学习面板标签示例");
    const panel = Object.assign(document.createElement("p"), {
      className: "t-body",
      textContent: "当前标签内容：配套练习，支持单选、多选、填空与主观自评。",
    });
    const defs = [
      { label: "练习", text: "当前标签内容：配套练习，支持单选、多选、填空与主观自评。" },
      { label: "笔记", text: "当前标签内容：读书笔记，支持原文摘录与图片框选批注。" },
      { label: "错题", text: "当前标签内容：错题回看，包含历史作答与原文回跳。" },
    ];
    defs.forEach((d, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tabs__btn";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(idx === 0));
      btn.textContent = d.label;
      btn.addEventListener("click", () => {
        for (const x of list.children) {
          x.setAttribute("aria-selected", String(x === btn));
        }
        panel.textContent = d.text;
      });
      list.append(btn);
    });
    stack.append(list, panel);
    return stack;
  }

  #buildPagerDemo() {
    let page = 2;
    const total = 5;
    const nav = document.createElement("div");
    nav.className = "pager";
    const prev = document.createElement("button");
    prev.type = "button";
    prev.className = "btn btn--secondary btn--circle";
    prev.setAttribute("aria-label", "上一页");
    prev.append(createIcon("chevron-left", { size: "xs" }));
    const status = Object.assign(document.createElement("span"), {
      className: "pager__status",
      textContent: `${page} / ${total} 页`,
    });
    const next = document.createElement("button");
    next.type = "button";
    next.className = "btn btn--secondary btn--circle";
    next.setAttribute("aria-label", "下一页");
    next.append(createIcon("chevron-right", { size: "xs" }));
    const sync = () => {
      status.textContent = `${page} / ${total} 页`;
      prev.disabled = page <= 1;
      next.disabled = page >= total;
    };
    prev.addEventListener("click", () => {
      if (page > 1) {
        page -= 1;
        sync();
      }
    });
    next.addEventListener("click", () => {
      if (page < total) {
        page += 1;
        sync();
      }
    });
    nav.append(prev, status, next);
    return nav;
  }

  #buildProgressDemo() {
    const stack = document.createElement("div");
    stack.className = "example-section__stack";
    for (const val of [35, 72, 100]) {
      const p = document.createElement("div");
      p.className = "progress";
      p.setAttribute("role", "progressbar");
      p.setAttribute("aria-label", `掌握进度 ${val}%`);
      p.setAttribute("aria-valuenow", String(val));
      p.setAttribute("aria-valuemin", "0");
      p.setAttribute("aria-valuemax", "100");
      p.style.setProperty("--_ratio", `${val}%`);
      const track = document.createElement("span");
      track.className = "progress__track";
      track.append(Object.assign(document.createElement("span"), { className: "progress__fill" }));
      p.append(track, Object.assign(document.createElement("span"), { className: "progress__label", textContent: `${val}%` }));
      stack.append(p);
    }
    return stack;
  }

  #buildBannerDemo() {
    const stack = document.createElement("div");
    stack.className = "example-section__stack";
    for (const b of [
      { tone: "success", icon: "check", text: "回答正确，已计入掌握进度。" },
      { tone: "error", icon: "x-circle", text: "恢复预检未通过，当前资料库未更改。" },
      { tone: "warning", icon: "info", text: "存在未保存的笔记草稿，请在退出前确认。" },
    ]) {
      const el = document.createElement("div");
      el.className = `banner banner--${b.tone}`;
      el.append(createIcon(b.icon, { size: "sm" }), b.text);
      stack.append(el);
    }
    return stack;
  }

  #buildBadgeDemo() {
    const row = document.createElement("div");
    row.className = "example-section__row";
    for (const b of [
      { cls: "neutral", text: "有作答草稿" },
      { cls: "accent", text: "待订正 2 题" },
      { cls: "success", text: "已掌握" },
      { cls: "error", text: "答错" },
      { cls: "warning", text: "待自评" },
    ]) {
      row.append(
        Object.assign(document.createElement("span"), {
          className: `badge badge--${b.cls}`,
          textContent: b.text,
        }),
      );
    }
    return row;
  }

  #buildIconDemo() {
    const row = document.createElement("div");
    row.className = "example-section__row";
    for (const name of ["book", "square-check", "pencil-line", "chevron-left", "chevron-right", "moon", "plus", "trash", "info", "check", "x-circle", "arrow-up-down"]) {
      row.append(createIcon(name, { size: "md" }));
    }
    return row;
  }

  #buildCheckboxDemo() {
    const stack = document.createElement("div");
    stack.className = "example-section__stack";
    for (const [text, checked] of [
      ["夜间纸张", true],
      ["我确认将切换到空库", false],
    ]) {
      const lbl = document.createElement("label");
      lbl.className = "check-field";
      const inp = document.createElement("input");
      inp.type = "checkbox";
      inp.checked = checked;
      lbl.append(inp, text);
      stack.append(lbl);
    }
    return stack;
  }

  #buildRadioDemo() {
    const group = document.createElement("div");
    group.className = "choice-list choice-list--single";
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-label", "单选题示例");
    [
      ["A", "有更具体的匹配时", false],
      ["B", "没有更具体的匹配时", true],
      ["C", "路由表中有两条以上路由时", false],
    ].forEach(([key, text, checked]) => {
      const lbl = document.createElement("label");
      lbl.className = "choice-item";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.className = "choice-item__input";
      inp.name = "comp-radio-demo";
      inp.checked = checked;
      lbl.append(
        Object.assign(document.createElement("span"), { className: "choice-item__key", textContent: key }),
        Object.assign(document.createElement("span"), { className: "choice-item__text", textContent: text }),
        inp,
      );
      group.append(lbl);
    });
    return group;
  }

  #buildTextareaDemo() {
    const stack = document.createElement("div");
    stack.className = "example-section__stack";
    const field = document.createElement("div");
    field.className = "field";
    const lbl = Object.assign(document.createElement("label"), {
      className: "field__label",
      htmlFor: "comp-textarea-demo",
      textContent: "笔记内容",
    });
    const ta = document.createElement("textarea");
    ta.id = "comp-textarea-demo";
    ta.className = "textarea";
    ta.placeholder = "写下你的理解、易错点或补充推导…";
    field.append(lbl, ta);
    stack.append(field);
    return stack;
  }

  #buildSelectDemo() {
    const stack = document.createElement("div");
    stack.className = "example-section__stack";
    const sel = document.createElement("select");
    sel.className = "select";
    sel.setAttribute("aria-label", "筛选掌握进度示例");
    for (const label of ["全部进度", "仍需练习", "全部掌握"]) {
      sel.append(Object.assign(document.createElement("option"), { value: label, textContent: label }));
    }
    stack.append(sel);
    return stack;
  }

  #buildInputDemo() {
    const stack = document.createElement("div");
    stack.className = "example-section__stack";
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "input";
    inp.placeholder = "选填，默认使用教材标题";
    inp.setAttribute("aria-label", "资料名称示例");
    const dis = document.createElement("input");
    dis.type = "text";
    dis.className = "input";
    dis.value = "已答对并锁定";
    dis.disabled = true;
    dis.setAttribute("aria-label", "禁用输入框示例");
    stack.append(inp, dis);
    return stack;
  }

  #buildDialogDemo() {
    const row = document.createElement("div");
    row.className = "example-section__row";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn--secondary";
    btn.textContent = "打开示例弹窗";
    btn.addEventListener("click", () => openModalDialog(this.#sampleDialog, { trigger: btn }));
    row.append(btn);
    return row;
  }

  #buildButtonDemo() {
    const row = document.createElement("div");
    row.className = "example-section__row";
    for (const [cls, text, disabled] of [
      ["btn--primary", "主操作", false],
      ["btn--ink", "墨色按钮", false],
      ["btn--secondary", "次级按钮", false],
      ["btn--success", "我答对了", false],
      ["btn--danger", "危险操作", false],
      ["btn--link", "文字链接", false],
      ["btn--primary", "禁用态", true],
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn ${cls}`;
      b.textContent = text;
      b.disabled = disabled;
      row.append(b);
    }
    return row;
  }
}

export function registerComponentsView() {
  if (!customElements.get("pl-components-view")) {
    customElements.define("pl-components-view", PlComponentsView);
  }
}
