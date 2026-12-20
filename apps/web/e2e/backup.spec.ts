import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop } from "./desktop-storage";

const operationId = "10d58538-c6d5-4c85-9323-856809a7a842";
const backupId = "4de77076-f166-4e15-896b-749f305bf7da";
const fileName = `PageLoop-${backupId}.zip`;
const sha256 = "b".repeat(64);

test.use({ reducedMotion: "reduce" });

test("旧库提示具体题库，原文修正后保留草稿并重新开放备份", async ({ page }) => {
  const book = readFileSync(new URL("../../../examples/路由选择入门.txt", import.meta.url));
  const clean = readFileSync(new URL("../../../examples/路由选择入门.json", import.meta.url));
  const old = Buffer.from(clean.toString().replace("{", '{"title":"旧题库",'));
  const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
  const progress = {
    version: 1,
    selectedSectionIndex: 0,
    notes: [],
    marks: {},
    practice: {
      pages: {},
      answers: { 1: { draft: "旧草稿", submitted: null, result: null, retrying: false } },
    },
  };
  const desktop = await openDesktop(page, undefined, {
    nextMaterialId: 8,
    materials: [
      {
        id: 7,
        materialName: "网络自学",
        book: { fileName: "教材.txt", digest: digest(book) },
        quiz: { fileName: "试题.json", digest: digest(old) },
        progress,
      },
    ],
    assets: [book, old].map((bytes) => ({
      digest: digest(bytes),
      base64: bytes.toString("base64"),
    })),
  });
  const backup = page.getByRole("button", { name: "备份资料库" });
  const dialog = page.getByRole("dialog", { name: "备份资料库" });
  await expect(page.getByRole("alert")).toContainText("title");
  await expect(page.getByRole("button", { name: "更换题库" })).toHaveAccessibleDescription(
    /保留作答.*确认/,
  );
  await backup.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("网络自学");
  await expect(dialog.getByRole("alert")).toContainText("试题.json");
  await expect(dialog.getByRole("button", { name: "选择文件夹" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(backup).toBeFocused();
  expect(desktop.commands).not.toContain("choose_backup");
  expect(desktop.saves).toHaveLength(0);

  await page.getByText("查看题库原文", { exact: true }).press("Enter");
  await expect(page.getByRole("textbox", { name: "题库原文" })).toHaveValue(old.toString());
  await page.getByLabel("选择 JSON 题库").setInputFiles({
    name: "试题.json",
    mimeType: "application/json",
    buffer: clean,
  });
  await expect(page.getByRole("banner")).toContainText("已自动保存");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(desktop.saves).toHaveLength(1);
  expect(desktop.saves[0]).toMatchObject({
    order: [7],
    nextMaterialId: 8,
    upserts: [{ id: 7, quiz: { fileName: "试题.json", digest: digest(clean) }, progress }],
    assets: [{ digest: digest(clean), base64: clean.toString("base64") }],
  });
  await backup.press("Enter");
  await expect(dialog.getByRole("button", { name: "选择文件夹" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "继续阅读与做题" }).press("Enter");
  await expect(page.getByRole("textbox", { name: "我的作答" })).toHaveValue("旧草稿");
});

async function openBackup(page: Page) {
  const desktop = await openDesktop(page);
  const { generation } = desktop;
  const summary = {
    backupId,
    fileName,
    createdAt: "2026-12-15T10:00:00Z",
    sourceGeneration: generation,
    sourceRevision: 0,
    materialCount: 0,
    objectCount: 0,
    totalBytes: 50,
    sha256,
  };
  const events: Array<[string, unknown]> = [];
  const settings = { pending: false, recovered: false, waitForRead: Promise.resolve() };
  desktop.backup.invoke = async (command, args) => {
    events.push([command, args]);
    switch (command) {
      case "choose_backup":
        return settings.recovered ? summary : operationId;
      case "prepare_backup":
        return summary;
      case "load_backup":
        return {
          version: 1,
          generation,
          revision: summary.sourceRevision,
          nextMaterialId: desktop.saves[0]?.nextMaterialId ?? 1,
          materials: desktop.saves[0]?.upserts ?? [],
        };
      case "read_backup_asset":
        await settings.waitForRead;
        return desktop.saves[0]?.assets.find((file) => file.digest === args?.digest)?.base64;
      case "publish_backup":
        return settings.pending ? Promise.reject("PENDING") : summary;
      case "cancel_backup":
      case "acknowledge_backup":
        return;
      default:
        throw new Error("意外的备份命令");
    }
  };
  const button = page.getByRole("button", { name: "备份资料库" });
  const dialog = page.getByRole("dialog", { name: "备份资料库" });
  const choose = dialog.getByRole("button", { name: "选择文件夹" });
  const panel = page.getByRole("region", { name: "资料库备份" });
  return { desktop, summary, settings, events, button, dialog, choose, panel };
}

test("浏览器会话没有桌面备份入口", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeVisible();
  await expect(page.getByRole("button", { name: "备份资料库" })).toHaveCount(0);
});

test("键盘取消返回入口，再确认导出空库，回执与预览显示同一份快照", async ({ page }) => {
  const { button, dialog, choose, panel, events, desktop } = await openBackup(page);
  await button.press("Enter");
  await expect(dialog).toContainText("ZIP 文件未加密");
  await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  expect(events).toHaveLength(0);

  await button.press("Space");
  await page.keyboard.press("Tab");
  await expect(choose).toBeFocused();
  await page.keyboard.press("Enter");
  const confirm = panel.getByRole("button", { name: "确认导出" });
  await expect(confirm).toBeVisible();
  await expect(panel).toContainText("快照时间");
  const details = "来源版本 0 · 0 份资料 · 0 个独立文件 · 数据共 50 字节";
  await expect(panel).toContainText(details);
  await expect(panel).toContainText(fileName);
  expect(events).toEqual([
    ["choose_backup", undefined],
    ["prepare_backup", { operationId, generation: desktop.generation, revision: 0 }],
    ["load_backup", { operationId }],
  ]);
  await confirm.press("Enter");
  await expect(panel).toContainText("备份已导出");
  await expect(panel).toContainText(details);
  await expect(panel).toContainText(fileName);
  await panel.getByRole("button", { name: "关闭提示" }).press("Enter");
  await expect(button).toBeFocused();
  expect(events.slice(-2)).toEqual([
    ["publish_backup", { operationId }],
    ["acknowledge_backup", { backupId, sha256 }],
  ]);
  expect(desktop.saves).toHaveLength(0);
});

test("试读期间继续作答，导出仍绑定准备时的版本，丢失回执只查原操作", async ({ page }) => {
  await page.setViewportSize({ width: 1160, height: 740 });
  const { button, choose, panel, events, desktop, summary, settings } = await openBackup(page);
  await page.getByRole("button", { name: "导入学习资料" }).click();
  await page
    .getByLabel("同时选择教材和题库")
    .setInputFiles([
      fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url)),
      fileURLToPath(new URL("../../../examples/路由选择入门.json", import.meta.url)),
    ]);
  await page.getByRole("button", { name: "开始学习" }).click();
  await expect(page.getByText("已自动保存", { exact: true })).toBeVisible();
  summary.materialCount = 1;
  summary.objectCount = 2;
  summary.sourceRevision = 1;
  let finishRead: () => void = () => {
    throw new Error("尚未试读");
  };
  settings.waitForRead = new Promise((resolve) => {
    finishRead = resolve;
  });
  await button.click();
  // 在弹窗卸载和异步回焦之间立即继续输入，验证旧回调不会抢走新焦点。
  await page.getByRole("dialog", { name: "备份资料库" }).evaluate((dialog) => {
    const observer = new MutationObserver(() => {
      if (!dialog.isConnected) {
        observer.disconnect();
        document.querySelector<HTMLTextAreaElement>('textarea[aria-label="我的作答"]')?.focus();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await choose.click();
  await expect(panel).toContainText("正在试读");
  await expect(button).toBeDisabled();
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await expect(answer).toBeFocused();
  await page.keyboard.insertText("快照之后的草稿");
  await expect(page.getByText("草稿已自动保存")).toBeVisible();
  finishRead();
  await expect(panel).toContainText("来源版本 1 · 1 份资料 · 2 个独立文件");
  await expect(answer).toBeFocused();
  await expect(answer).toHaveValue("快照之后的草稿");
  expect(desktop.saves).toHaveLength(2);
  expect(events.filter(([name]) => name === "read_backup_asset")).toHaveLength(2);

  settings.pending = true;
  await panel.getByRole("button", { name: "确认导出" }).click();
  await expect(panel.getByRole("alert")).toContainText("尚未确认备份结果");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pageloop-close"));
    window.dispatchEvent(new Event("pageloop-reload"));
  });
  settings.pending = false;
  await panel.getByRole("button", { name: "核对结果" }).click();
  await expect(panel).toContainText("备份已导出");
  expect(events.slice(-3)).toEqual([
    ["publish_backup", { operationId }],
    ["publish_backup", { operationId }],
    ["acknowledge_backup", { backupId, sha256 }],
  ]);
  expect(desktop.commands).not.toContain("finish_close");
  expect(desktop.commands).not.toContain("finish_reload");
  expect(desktop.commands.filter((name) => name === "prepare_backup")).toHaveLength(1);
});

test("窄屏深色模式可取消预览，核对旧回执不会误报新备份", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  const { button, choose, panel, events, settings } = await openBackup(page);
  await page.getByRole("button", { name: "深色模式", exact: true }).click();
  await button.click();
  await choose.click();
  const cancel = panel.getByRole("button", { name: "取消备份" });
  await expect(cancel).toBeInViewport();
  expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await cancel.click();
  await expect(button).toBeEnabled();
  await expect(button).toBeFocused();
  expect(events.at(-1)).toEqual(["cancel_backup", { operationId }]);
  settings.recovered = true;
  await button.click();
  await choose.click();
  await expect(panel).toContainText("已核实上次备份。本次没有新建备份");
  expect(events.at(-1)).toEqual(["acknowledge_backup", { backupId, sha256 }]);
  expect(events.filter(([name]) => name === "prepare_backup")).toHaveLength(1);
  expect(events.filter(([name]) => name === "publish_backup")).toHaveLength(0);
});
