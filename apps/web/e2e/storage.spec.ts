import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop } from "./desktop-storage";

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
