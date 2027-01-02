import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop } from "./desktop-storage";

test.use({ reducedMotion: "reduce" });

// 指定区域渲染失败时，外层界面仍须可用。重试前解除故障。
async function failRender(page: Page, attribute: "data-slot" | "aria-label", target: string) {
  await page.addInitScript(
    (failure) => {
      const original = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function (name, value) {
        if (name === failure.attribute && value === failure.target) {
          throw new Error("测试内部异常");
        }
        original.call(this, name, value);
      };
      window.addEventListener("restore-render", () => {
        Element.prototype.setAttribute = original;
      });
    },
    { attribute, target },
  );
  return () => page.evaluate(() => window.dispatchEvent(new Event("restore-render")));
}

async function importBook(page: Page) {
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog
    .getByLabel("同时选择教材和题库")
    .setInputFiles([
      fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url)),
      fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url)),
    ]);
  await dialog.getByRole("button", { name: "开始学习" }).click();
}

test("启动失败提示渲染出错时，先重试界面再由用户选择重新读库", async ({ page }) => {
  const restore = await failRender(page, "data-slot", "banner");
  const desktop = await openDesktop(page, "资料库正忙");
  const retry = page.getByRole("button", { name: "重试应用" });
  await expect(retry).toBeFocused();
  await restore();
  await retry.press("Enter");
  await expect(page.getByRole("heading")).toHaveText("暂时无法打开本地资料库");
  expect(desktop.commands.filter((command) => command === "load_library")).toHaveLength(1);
  desktop.loadError = "";
  await page.getByRole("button", { name: "重新读取" }).press("Enter");
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeVisible();
  expect(desktop.saves).toHaveLength(0);
});

test("保存失败提示本身出错时，应用兜底仍能重试保存和响应关窗", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await failRender(page, "data-slot", "banner");
  const desktop = await openDesktop(page);
  desktop.saveError = "资料库正忙";
  await importBook(page);
  const retry = page.getByRole("button", { name: "重试应用" });
  await expect(retry).toBeFocused();
  await page.evaluate(() => window.dispatchEvent(new Event("pageloop-close")));
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("资料库正忙");
  // 在弹窗卸载和延迟回焦之间选中重试保存，回车不能误触重试应用。
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const save = page.getByRole("button", { name: "重试保存" });
  await save.focus();
  await page.clock.runFor(16);
  await expect(save).toBeFocused();
  await page.clock.resume();
  desktop.saveError = "";
  await page.keyboard.press("Enter");
  await expect(save).toBeHidden();
  await retry.press("Enter");
  await expect(page.getByRole("banner")).toContainText("已自动保存");
  expect(desktop.saves.at(-1)).toEqual(desktop.saves[0]);
  expect(desktop.commands.filter((command) => command === "storage_ready")).toHaveLength(1);
  expect(desktop.commands).not.toContain("finish_close");
});

test("刷新被取消且原作答框已因渲染错误卸载，键盘焦点落到应用重试入口", async ({ page }) => {
  await failRender(page, "data-slot", "banner");
  const desktop = await openDesktop(page);
  await importBook(page);
  await expect(page.getByRole("banner")).toContainText("已自动保存");
  desktop.saveError = "资料库正忙";
  await page.getByRole("textbox", { name: "我的作答" }).fill("尚未写入的草稿");
  await page.evaluate(() => window.dispatchEvent(new Event("pageloop-reload")));
  const retry = page.getByRole("button", { name: "重试应用" });
  await expect(retry).toBeFocused();
  expect(desktop.commands).not.toContain("finish_reload");
  desktop.saveError = "";
  await page.getByRole("button", { name: "重试保存" }).press("Enter");
  await retry.press("Enter");
  await expect(page.getByRole("textbox", { name: "我的作答" })).toHaveValue("尚未写入的草稿");
  await expect(page.getByRole("banner")).toContainText("已自动保存");
});

test("阅读页渲染失败仍可处理关窗保存，键盘重试只恢复失败的页面", async ({ page }) => {
  const restore = await failRender(page, "aria-label", "教材正文");
  const desktop = await openDesktop(page);
  desktop.saveError = "资料库正忙";
  await importBook(page);
  const retry = page.getByRole("button", { name: "重试页面" });
  await expect(retry).toBeFocused();
  await expect(page.getByRole("alert").filter({ hasText: "暂时无法显示阅读页" })).toContainText(
    "重试不会清空学习记录",
  );
  await expect(page.getByRole("banner")).toContainText("路由选择入门");
  await expect(page.getByRole("button", { name: "重试保存" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pageloop-close")));
  const dialog = page.getByRole("dialog", { name: "仍有学习记录未确认保存" });
  await expect(dialog).toContainText("资料库正忙");
  await page.keyboard.press("Escape");
  await expect(retry).toBeFocused();
  desktop.saveError = "";
  await restore();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "教材正文" })).toContainText("默认路由");
  await page.getByRole("button", { name: "重试保存" }).click();
  await expect(page.getByRole("banner")).toContainText("已自动保存");
  expect(desktop.commands.filter((command) => command === "load_library")).toHaveLength(1);
  expect(desktop.commands).not.toContain("finish_reload");
  expect(desktop.commands).not.toContain("finish_close");
  expect(desktop.saves.at(-1)).toEqual(desktop.saves[0]);
});

test("浏览器资料列表渲染失败可原地重试，学习草稿仍在", async ({ page }) => {
  const restore = await failRender(page, "aria-label", "最近学习");
  await page.goto("/");
  await importBook(page);
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await answer.fill("只在当前窗口的草稿");
  await page.getByRole("link", { name: "返回资料库首页" }).click();
  await expect(page.getByRole("alert")).toContainText("资料库");
  await restore();
  await page.getByRole("button", { name: "重试页面" }).click();
  await page.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(answer).toHaveValue("只在当前窗口的草稿");
});

test("阅读页渲染异常可以返回资料库，重进后正常显示正文", async ({ page }) => {
  const restore = await failRender(page, "aria-label", "教材正文");
  await page.goto("/");
  await importBook(page);
  await expect(page.getByRole("alert")).toContainText("阅读");
  await page.getByRole("link", { name: "返回资料库首页" }).press("Enter");
  await restore();
  await page.getByRole("link", { name: "继续阅读与做题" }).press("Enter");
  await expect(page.getByRole("region", { name: "教材正文" })).toBeVisible();
});

test("组件示例首次加载失败后，按回车可重新加载并显示示例", async ({ page }) => {
  await page.route("**/assets/component-examples-*.js", (route) => route.abort(), { times: 1 });
  await page.goto("/components");
  await expect(page.getByRole("button", { name: "重试页面" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "基础组件" })).toBeVisible();
});

test("组件示例加载失败时仍有键盘入口回到资料库", async ({ page }) => {
  await page.route("**/assets/component-examples-*.js", (route) => route.abort());
  await page.goto("/components");
  await expect(page.getByRole("alert")).toContainText("组件示例");
  await expect(page.getByRole("alert")).toContainText("可以重新加载组件示例，或返回资料库。");
  await expect(page.getByRole("button", { name: "重试页面" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "返回资料库" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeVisible();
});

test("应用外壳渲染失败后可以恢复，保留草稿和原保存会话", async ({ page }) => {
  const desktop = await openDesktop(page);
  await importBook(page);
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await answer.fill("故障前的草稿");
  // 主题切换使标题栏重新读取系统状态，故障发生在页面边界外。
  await page.evaluate(() => {
    const classes = document.documentElement.classList;
    Object.defineProperty(classes, "contains", {
      configurable: true,
      value() {
        throw new Error("测试内部信息");
      },
    });
    classes.toggle("dark");
  });
  await expect(page.getByRole("button", { name: "重试应用" })).toBeFocused();
  await expect(page.getByRole("alert")).not.toContainText("测试内部信息");
  expect(await page.getByRole("main").evaluate((main) => main.clientHeight)).toBe(
    page.viewportSize()?.height,
  );
  await page.evaluate(() => Reflect.deleteProperty(document.documentElement.classList, "contains"));
  await page.keyboard.press("Enter");
  await expect(answer).toHaveValue("故障前的草稿");
  await expect(page.getByRole("banner")).toContainText("已自动保存");
  expect(desktop.commands.filter((command) => command === "storage_ready")).toHaveLength(1);
  expect(desktop.commands).not.toContain("finish_reload");
});
