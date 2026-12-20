import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop } from "./desktop-storage";

test("直达阅读地址和刷新按编号选书，兼容旧地址，失效编号不打开其他书", async ({ page }) => {
  const bytes = Buffer.from("教材\n1.1 第一节\n正文甲\n1.2 第二节\n正文乙");
  const digest = createHash("sha256").update(bytes).digest("hex");
  const desktop = await openDesktop(page, undefined, {
    nextMaterialId: 9,
    materials: [8, 5].map((id, index) => ({
      id,
      materialName: `教材 ${id}`,
      book: { fileName: "教材.txt", digest },
      quiz: null,
      progress: {
        version: 1,
        selectedSectionIndex: index,
        practice: { pages: {}, answers: {} },
        notes: [],
        marks: {},
      },
    })),
    assets: [{ digest, base64: bytes.toString("base64") }],
  });
  const banner = page.getByRole("banner");
  const article = page.getByRole("article");
  await page.goto("/reader/5");
  await expect(banner).toContainText("教材 5");
  await expect(article).toContainText("正文乙");
  await page.reload();
  await expect(article).toContainText("正文乙");
  await page.getByRole("button", { name: "上一节", exact: true }).click();
  await expect(article).toContainText("正文甲");
  await expect(banner).toContainText("已自动保存");
  expect(desktop.saves).toMatchObject([
    { order: [8, 5], upserts: [{ id: 5, progress: { selectedSectionIndex: 0 } }] },
  ]);
  await page.goto("/reader");
  await expect(page).toHaveURL("/reader/8");
  await expect(banner).toContainText("教材 8");
  for (const id of ["6", "05", "8e0", "5.0", "0", "-1", "9007199254740992"]) {
    await page.goto(`/reader/${id}`);
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("option").first()).toContainText("教材 8");
  }
  expect(desktop.saves).toHaveLength(1);
});

async function openPractice(page: Page) {
  const desktop = await openDesktop(page);
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog
    .getByLabel("同时选择教材和题库")
    .setInputFiles([
      fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url)),
      fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url)),
    ]);
  await dialog.getByRole("button", { name: "开始学习" }).click();
  await expect(page.getByRole("banner").getByText("已自动保存")).toBeVisible();
  return { desktop, answer: page.getByRole("textbox", { name: "我的作答" }) };
}

async function requestClose(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("pageloop-close")));
  return page.getByRole("dialog", { name: "仍有学习记录未确认保存" });
}

test("读取失败时阻止导入，重新读取成功后开放编辑且不写空库", async ({ page }) => {
  const desktop = await openDesktop(page, "无法读取教材原件");
  const start = page.getByRole("button", { name: "导入学习资料" });
  await expect(page.getByRole("alert")).toContainText("无法读取教材原件");
  await expect(start).toHaveCount(0);
  expect(desktop.commands).toEqual(["load_library"]);

  desktop.loadError = undefined;
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "重新读取" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(start).toBeEnabled();
  expect(desktop.commands).toEqual(["load_library", "load_library", "storage_ready"]);
});

test("草稿保存失败后保留输入，重试原请求并保存后续修改", async ({ page }) => {
  const { desktop, answer } = await openPractice(page);
  desktop.saveError = "磁盘空间不足";
  await answer.fill("第一版");
  await expect(page.getByRole("alert")).toContainText("磁盘空间不足");
  await expect(page.getByText("草稿尚未保存")).toBeVisible();
  await expect(page.getByText("已自动保存")).toHaveCount(0);
  await expect(answer).toHaveValue("第一版");
  await answer.fill("补充后的草稿");

  desktop.saveError = "";
  await page.getByRole("button", { name: "重试保存" }).press("Enter");
  await expect(page.getByText("草稿已自动保存")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(desktop.saves).toHaveLength(4);
  expect(desktop.saves[2]).toEqual(desktop.saves[1]);
  expect(desktop.saves[3]).toMatchObject({
    expectedRevision: 2,
    assets: [],
    upserts: [{ progress: { practice: { answers: { 1: { draft: "补充后的草稿" } } } } }],
  });
});

test("无法读库时从故障页进入独立维护，不创建保存会话", async ({ page }) => {
  const desktop = await openDesktop(page, "无法读取教材原件");
  await page.getByRole("button", { name: "进入恢复维护" }).press("Enter");
  const confirm = page.getByRole("dialog", { name: "重启并进入恢复维护？" });
  await expect(confirm.getByRole("button", { name: "取消" })).toBeFocused();
  await confirm.getByRole("button", { name: "重启并进入维护" }).click();
  await expect.poll(() => desktop.commands.at(-1)).toBe("enter_maintenance");
  expect(desktop.commands).not.toContain("storage_ready");
  expect(desktop.saves).toHaveLength(0);
});

test("刷新命令失败时保留已写入的草稿和焦点，键盘重试不重复保存", async ({ page }) => {
  const { desktop, answer } = await openPractice(page);
  desktop.reloadError = "窗口无法刷新";
  await answer.fill("刷新前的完整记录");
  await page.evaluate(() => window.dispatchEvent(new Event("pageloop-reload")));
  await expect(page.getByRole("alert")).toContainText("窗口无法刷新");
  await expect(answer).toHaveValue("刷新前的完整记录");
  await expect(answer).toBeFocused();
  await expect(page.getByText("草稿已自动保存")).toBeVisible();
  desktop.reloadError = "";
  await page.getByRole("button", { name: "重试刷新" }).press("Enter");
  await expect
    .poll(() => desktop.commands.filter((command) => command === "finish_reload"))
    .toHaveLength(2);
  expect(desktop.saves).toHaveLength(2);
  expect(desktop.commands).not.toContain("finish_close");
});

test("未保存的笔记阻止关窗和刷新，返回编辑或明确放弃后才离开", async ({ page }) => {
  const { desktop, answer } = await openPractice(page);
  await page.getByRole("button", { name: "记笔记", exact: true }).click();
  const input = page.getByRole("textbox", { name: "笔记内容" });
  await input.fill("尚未确认的摘录");
  await requestClose(page);
  const warning = page.getByRole("dialog", { name: "还有笔记草稿未保存" });
  await expect(warning.getByRole("button", { name: "继续使用" })).toBeFocused();
  expect(desktop.commands).not.toContain("finish_close");
  await page.keyboard.press("Escape");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("尚未确认的摘录");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("banner")).toContainText("笔记草稿未保存");
  await answer.fill("需要保存的作答");
  await page.evaluate(() => window.dispatchEvent(new Event("pageloop-reload")));
  await expect(warning).toBeVisible();
  expect(desktop.commands).not.toContain("finish_reload");
  expect(desktop.saves.at(-1)?.upserts[0]?.progress).toMatchObject({
    notes: [],
    practice: { answers: { 1: { draft: "需要保存的作答" } } },
  });
  await warning.getByRole("button", { name: "放弃笔记草稿并刷新" }).click();
  await expect.poll(() => desktop.commands.at(-1)).toBe("finish_reload");
  expect(desktop.commands).not.toContain("finish_close");
});

test("关窗保存失败可取消，返回作答后能重试保存并退出", async ({ page }) => {
  const { desktop, answer } = await openPractice(page);
  desktop.saveError = "资料库正忙";
  await answer.fill("未完成的答案");
  const dialog = await requestClose(page);
  await expect(dialog).toContainText("资料库正忙");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(answer).toBeFocused();
  await expect(answer).toHaveValue("未完成的答案");
  await answer.fill("继续补充");
  expect(desktop.commands).not.toContain("finish_close");

  await requestClose(page);
  await expect(dialog).toBeVisible();
  desktop.saveError = "";
  await dialog.getByRole("button", { name: "重试并退出" }).press("Enter");
  await expect.poll(() => desktop.commands.at(-1)).toBe("finish_close");
  expect(desktop.saves.at(-1)?.upserts[0]?.progress).toMatchObject({
    practice: { answers: { 1: { draft: "继续补充" } } },
  });
});

test("版本冲突后禁止重试，关窗时须明确放弃更改才能退出", async ({ page }) => {
  const { desktop, answer } = await openPractice(page);
  desktop.saveError = "CONFLICT";
  await answer.fill("本地作答");
  await expect(page.getByRole("alert")).toContainText("其他窗口已修改资料库");
  await expect(page.getByRole("button", { name: "重试保存" })).toHaveCount(0);
  await expect(answer).toHaveValue("本地作答");

  const dialog = await requestClose(page);
  await expect(dialog).toContainText("现在退出可能丢失最近的更改");
  await expect(dialog.getByRole("button", { name: "重试并退出" })).toHaveCount(0);
  expect(desktop.commands).not.toContain("finish_close");
  await dialog.getByRole("button", { name: "放弃未保存的更改并退出" }).click();
  await expect.poll(() => desktop.commands.at(-1)).toBe("finish_close");
  expect(desktop.saves).toHaveLength(2);
});
