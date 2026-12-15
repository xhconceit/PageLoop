import { readFileSync } from "node:fs";
import type { RestorePreview, StoredMaterial } from "@pageloop/storage";
import { expect, type Page, test } from "@playwright/test";
import invalid from "../../../tests/fixtures/backup-v1/invalid-question.json" with { type: "json" };
import valid from "../../../tests/fixtures/backup-v1/valid.json" with { type: "json" };
import { openDesktop } from "./desktop-storage";

test.use({ reducedMotion: "reduce" });

const operationId = "10d58538-c6d5-4c85-9323-856809a7a842";
const book = readFileSync(
  new URL("../../../tests/fixtures/backup-v1/book.txt", import.meta.url),
).toString("base64");
const quiz = readFileSync(
  new URL("../../../tests/fixtures/backup-v1/quiz.json", import.meta.url),
).toString("base64");

async function openPreflight(page: Page) {
  const desktop = await openDesktop(page);
  const preview: RestorePreview = {
    backupId: "4de77076-f166-4e15-896b-749f305bf7da",
    createdAt: "2026-12-15T10:00:00Z",
    sourceGeneration: "8ac49a25-fbd2-42c3-8986-91f3a2913869",
    sourceRevision: 7,
    sourceNextMaterialId: 6,
    targetGeneration: desktop.generation,
    targetRevision: 0,
    targetNextMaterialId: 1,
    materialCount: 2,
    objectCount: 2,
    totalBytes: 3470,
    sha256: "a".repeat(64),
    generation: "e39a8fc6-ecb0-4170-a34a-7394d2bad5ef",
    revision: 0,
    nextMaterialId: 6,
  };
  const settings: { materials: StoredMaterial[]; choice: Promise<string> } = {
    materials: valid.materials,
    choice: Promise.resolve(operationId),
  };
  const events: Array<[string, unknown]> = [];
  desktop.backup.invoke = (command, args) => {
    events.push([command, args]);
    switch (command) {
      case "choose_restore":
        return settings.choice;
      case "prepare_restore":
      case "finish_restore":
        return preview;
      case "load_restore":
        return {
          version: 1,
          generation: preview.generation,
          revision: 0,
          nextMaterialId: preview.nextMaterialId,
          materials: settings.materials,
        };
      case "read_restore_asset":
        return args?.digest === valid.materials[0]?.book.digest ? book : quiz;
      case "cancel_restore":
        return;
      default:
        throw new Error("意外的恢复预检命令");
    }
  };
  const button = page.getByRole("button", { name: "恢复预检" });
  const dialog = page.getByRole("dialog", { name: "恢复预检" });
  const select = dialog.getByRole("button", { name: "选择备份文件" });
  return { desktop, button, dialog, select, events, settings, preview };
}

test("浏览器会话没有恢复预检入口", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeVisible();
  await expect(page.getByRole("button", { name: "恢复预检" })).toHaveCount(0);
});

test("键盘试读同名共享教材，封存结果只供核对，关闭后仍是原来的空库", async ({ page }) => {
  const { button, dialog, select, events, desktop, preview } = await openPreflight(page);
  await button.press("Enter");
  const cancel = dialog.getByRole("button", { name: "取消" });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  expect(events).toHaveLength(0);

  await page.keyboard.press("Space");
  await expect(dialog).toContainText("暂存明文副本");
  await page.keyboard.press("Tab");
  await expect(select).toBeFocused();
  await page.keyboard.press("Tab");
  const maintenance = dialog.getByRole("button", { name: "进入恢复维护" });
  await expect(maintenance).toBeFocused();
  await page.keyboard.press("Enter");
  const confirm = page.getByRole("dialog", { name: "重启并进入恢复维护？" });
  await expect(confirm.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(maintenance).toBeFocused();
  expect(desktop.commands).not.toContain("enter_maintenance");
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(maintenance).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(select).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("恢复预检通过。当前资料库未更改。");
  await expect(dialog).toContainText("来源版本 7 · 2 份资料 · 2 个独立文件");
  await expect(dialog).toContainText("当前库版本 0，下一编号 1");
  await expect(dialog).toContainText("独立库版本 0，下一编号 6");
  await expect(dialog.getByRole("button", { name: "关闭" })).toBeFocused();
  expect(events.slice(0, 3)).toEqual([
    ["choose_restore", undefined],
    ["prepare_restore", { operationId }],
    ["load_restore", { operationId }],
  ]);
  expect(events.filter(([name]) => name === "read_restore_asset")).toHaveLength(4);
  expect(events.at(-1)).toEqual(["finish_restore", { operationId, sha256: preview.sha256 }]);
  await page.keyboard.press("Enter");
  await expect(button).toBeFocused();
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeVisible();
  expect(events.at(-1)).toEqual(["cancel_restore", { operationId }]);
  expect(desktop.saves).toHaveLength(0);
  expect(desktop.commands.filter((name) => name === "storage_ready")).toHaveLength(1);
});

test("窄屏深色下拒绝题号越界的第二本书，点击遮罩返回入口", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  const { button, dialog, select, events, settings, desktop } = await openPreflight(page);
  settings.materials = invalid.materials;
  await page.getByRole("button", { name: "深色模式", exact: true }).click();
  expect(
    await page.getByRole("banner").evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await button.click();
  await expect(select).toBeInViewport();
  await select.click();
  await expect(dialog.getByRole("alert")).toContainText("预检未通过");
  await expect(dialog.getByRole("alert")).toContainText("当前资料库未更改");
  expect(events.at(-1)).toEqual(["cancel_restore", { operationId }]);
  expect(desktop.commands).not.toContain("finish_restore");
  await page.locator('[data-slot="dialog-overlay"]').click({ position: { x: 8, y: 8 } });
  await expect(button).toBeFocused();
  expect(desktop.saves).toHaveLength(0);
});

test("进入维护会释放普通预检候选，不能把已试读结果直接切换成活动库", async ({ page }) => {
  const { button, dialog, select, desktop } = await openPreflight(page);
  await button.click();
  await select.click();
  await expect(dialog.getByRole("status")).toContainText("恢复预检通过");
  await dialog.getByRole("button", { name: "进入恢复维护" }).press("Enter");
  const confirm = page.getByRole("dialog", { name: "重启并进入恢复维护？" });
  await expect(confirm.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => desktop.commands.slice(-2))
    .toEqual(["cancel_restore", "enter_maintenance"]);
  expect(desktop.saves).toHaveLength(0);
});

test("等待系统选取文件时拦住退出和刷新，取消后只释放迟到的授权", async ({ page }) => {
  const { button, dialog, select, events, settings, desktop } = await openPreflight(page);
  let pick: (id: string) => void = () => {
    throw new Error("未开始选择");
  };
  settings.choice = new Promise((resolve) => {
    pick = resolve;
  });
  await button.click();
  await select.click();
  await expect(dialog.getByRole("status")).toContainText("请选择");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pageloop-close"));
    window.dispatchEvent(new Event("pageloop-reload"));
  });
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(dialog.getByRole("status")).toContainText("正在结束预检");
  pick(operationId);
  await expect(button).toBeFocused();
  expect(events).toEqual([
    ["choose_restore", undefined],
    ["cancel_restore", { operationId }],
  ]);
  expect(desktop.commands).not.toContain("finish_reload");
  expect(desktop.commands).not.toContain("finish_close");
});

test("标题栏完整显示资料库名称，关闭预检后保留已移到其他控件的焦点", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 600 });
  const { button, dialog } = await openPreflight(page);
  const title = page.getByRole("banner").getByText("PageLoop · 资料库", { exact: true });
  const theme = page.getByRole("button", { name: "深色模式", exact: true });
  expect(await title.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await button.click();
  await dialog.evaluate((element) => {
    const observer = new MutationObserver(() => {
      if (!element.isConnected) {
        observer.disconnect();
        document.querySelector<HTMLButtonElement>('button[title="切换到深色模式"]')?.focus();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await page.keyboard.press("Escape");
  await expect(theme).toBeFocused();
});
