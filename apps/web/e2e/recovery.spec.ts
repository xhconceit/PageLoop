import { readFileSync } from "node:fs";
import type { RecoveryReview, RecoveryStatus } from "@pageloop/storage";
import { expect, type Page, test } from "@playwright/test";
import valid from "../../../tests/fixtures/backup-v1/valid.json" with { type: "json" };

test.use({ reducedMotion: "reduce" });

const operationId = "10d58538-c6d5-4c85-9323-856809a7a842";
const sha256 = "a".repeat(64);
const generation = "e39a8fc6-ecb0-4170-a34a-7394d2bad5ef";
const previous = {
  generation: "8ac49a25-fbd2-42c3-8986-91f3a2913869",
  revision: 7,
  nextMaterialId: 6,
  materialCount: 2,
};
const target = {
  kind: "normal",
  generation: "491b45c6-3d01-44b0-8cd8-6cae24b1ea6f",
  revision: 20,
  nextMaterialId: 16,
  materialCount: 3,
} satisfies RecoveryStatus["active"];
const status: RecoveryStatus = {
  active: target,
  previous: [previous],
  interrupted: false,
  receipt: null,
  availableBytes: 500000000,
};
const book = readFileSync(
  new URL("../../../tests/fixtures/backup-v1/book.txt", import.meta.url),
).toString("base64");
const quiz = readFileSync(
  new URL("../../../tests/fixtures/backup-v1/quiz.json", import.meta.url),
).toString("base64");

async function openMaintenance(page: Page, kind: RecoveryReview["kind"], initial = status) {
  const preview: RecoveryReview = {
    backupId: "4de77076-f166-4e15-896b-749f305bf7da",
    createdAt: "2026-12-15T10:00:00Z",
    sourceGeneration: previous.generation,
    sourceRevision: previous.revision,
    sourceNextMaterialId: previous.nextMaterialId,
    target: initial.active,
    materialCount: kind === "rollback" ? 2 : 0,
    objectCount: kind === "rollback" ? 2 : 0,
    totalBytes: kind === "rollback" ? 3470 : 55,
    sha256,
    generation,
    revision: 0,
    nextMaterialId: initial.active.nextMaterialId ?? 6,
    availableBytes: 400000000,
    kind,
  };
  const receipt = { operationId, generation, kind };
  const commands: string[] = [];
  const events: Array<[string, unknown]> = [];
  const settings = { lost: false, acknowledge: Promise.resolve() };
  await page.exposeFunction("invokeDesktop", (command: string, args?: { digest?: string }) => {
    commands.push(command);
    events.push([command, args]);
    switch (command) {
      case "maintenance_status":
        return initial;
      case "choose_rollback":
      case "choose_recovery":
        return operationId;
      case "prepare_recovery":
      case "finish_recovery":
        return preview;
      case "load_library":
      case "load_recovery":
        return {
          version: 1,
          generation,
          revision: 0,
          nextMaterialId: preview.nextMaterialId,
          materials: kind === "rollback" ? valid.materials : [],
        };
      case "read_asset":
      case "read_recovery_asset":
        return args?.digest === valid.materials[0]?.book.digest ? book : quiz;
      case "commit_recovery":
        return settings.lost ? Promise.reject("PENDING") : receipt;
      case "recovery_result":
      case "storage_ready":
        return receipt;
      case "acknowledge_recovery":
        return settings.acknowledge;
      case "cancel_recovery":
      case "leave_maintenance":
        return;
      default:
        throw new Error("未知维护命令");
    }
  });
  await page.addInitScript(() => {
    if ("invokeDesktop" in window) {
      Object.defineProperty(window, "__TAURI__", {
        value: { core: { invoke: window.invokeDesktop } },
      });
      Object.defineProperty(window, "__PAGELOOP_MAINTENANCE__", {
        value: location.search === "?maintenance",
      });
    }
  });
  await page.goto("/?maintenance");
  const select = page.getByRole("button", { name: "选择备份并预检" });
  const review = page.getByRole("dialog", { name: "确认整库替换" });
  const restart = page.getByRole("button", { name: "重新启动并验证" });
  return { select, review, restart, settings, commands, events };
}

test("维护页面渲染失败后重试复用原维护会话，不启动普通资料库", async ({ page }) => {
  await page.addInitScript(() => {
    const format = Number.prototype.toLocaleString;
    Number.prototype.toLocaleString = function (...args) {
      if (this.valueOf() === 500000000) {
        throw new Error("无法显示可用空间");
      }
      return format.apply(this, args);
    };
    window.addEventListener("restore-format", () => {
      Number.prototype.toLocaleString = format;
    });
  });
  const { commands, select } = await openMaintenance(page, "restore");
  await expect(page.getByRole("alert")).toContainText("暂时无法显示恢复维护页面");
  await page.evaluate(() => window.dispatchEvent(new Event("restore-format")));
  await page.getByRole("button", { name: "重试页面" }).press("Enter");
  await expect(select).toBeVisible();
  expect(commands).toEqual(["maintenance_status"]);
});

test("维护页面加载失败时不能打开普通资料库，重新加载只启动一次维护会话", async ({ page }) => {
  await page.route("**/assets/recovery-entry-*.js", (route) => route.abort(), { times: 1 });
  const { commands, select } = await openMaintenance(page, "restore");
  await expect(page.getByRole("alert")).toContainText("无法加载恢复维护页面");
  await expect(page.getByRole("button", { name: "导入学习资料" })).toHaveCount(0);
  expect(commands).toEqual([]);
  await page.getByRole("button", { name: "重新加载" }).press("Enter");
  await expect(select).toBeVisible();
  expect(commands).toEqual(["maintenance_status"]);
});

test("维护进程从空备份恢复，默认取消，二次确认才提交，新进程签收后才开放编辑", async ({ page }) => {
  const { select, review, restart, settings, commands, events } = await openMaintenance(
    page,
    "restore",
  );
  await expect(select).toBeVisible();
  expect(commands).toEqual(["maintenance_status"]);
  await select.press("Enter");
  const cancel = review.getByRole("button", { name: "取消" });
  await expect(cancel).toBeFocused();
  await expect(review).toContainText("版本 20 · 3 份资料");
  await expect(review).toContainText("新库版本 0，下一编号 16");
  await expect(review).toContainText("可用空间 400,000,000 字节");
  const confirm = review.getByRole("button", { name: "确认整库恢复" });
  await expect(confirm).toBeDisabled();
  await page.keyboard.press("Shift+Tab");
  const empty = review.getByRole("checkbox", { name: /确认将切换到空库/ });
  await expect(empty).toBeFocused();
  await page.keyboard.press("Space");
  await expect(confirm).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(select).toBeFocused();
  expect(events.slice(-2)).toEqual([
    ["cancel_recovery", { operationId }],
    ["maintenance_status", undefined],
  ]);
  expect(commands).not.toContain("commit_recovery");
  await page.keyboard.press("Enter");
  await expect(cancel).toBeFocused();
  await expect(empty).not.toBeChecked();
  await empty.check();
  await confirm.press("Enter");
  await expect(restart).toBeVisible();
  expect(events.at(-1)).toEqual([
    "commit_recovery",
    { operationId, generation, sha256, confirmEmpty: true },
  ]);
  await expect(page.getByText(/恢复成功/)).toHaveCount(0);
  await restart.click();
  await expect.poll(() => commands.at(-1)).toBe("leave_maintenance");
  expect(commands).not.toContain("load_library");
  expect(commands).not.toContain("storage_ready");
  let sign: () => void = () => {
    throw new Error("尚未签收");
  };
  settings.acknowledge = new Promise((resolve) => {
    sign = resolve;
  });
  await page.goto("/");
  await expect
    .poll(() => events.at(-1))
    .toEqual(["acknowledge_recovery", { operationId, generation }]);
  await expect(page.getByText(/恢复成功/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "导入学习资料" })).toHaveCount(0);
  sign();
  await expect(page.getByText(/资料库恢复成功/)).toBeVisible();
  await expect(page.getByRole("button", { name: "导入学习资料" })).toBeEnabled();
  expect(commands.slice(-3)).toEqual(["load_library", "storage_ready", "acknowledge_recovery"]);
  expect(commands).not.toContain("save_library");
});

test("窄屏回退旧库先试读共享原件，丢失回执只查原操作，重新打开后才能报告回退成功", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.addInitScript(() => localStorage.setItem("pageloop-theme", "dark"));
  const { review, restart, settings, events, commands } = await openMaintenance(page, "rollback");
  settings.lost = true;
  const rollback = page.getByRole("button", { name: `预检旧库 ${previous.generation}` });
  await rollback.click();
  await expect(review.getByRole("button", { name: "取消" })).toBeFocused();
  await expect(review).toContainText("来源版本 7 · 2 份资料 · 2 个独立文件");
  expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(events[1]).toEqual(["choose_rollback", { generation: previous.generation }]);
  expect(commands.filter((name) => name === "read_recovery_asset")).toHaveLength(4);
  await page.keyboard.press("Tab");
  const commit = review.getByRole("button", { name: "确认整库回退" });
  await expect(commit).toBeFocused();
  await page.keyboard.press("Enter");
  const query = page.getByRole("button", { name: "核对切换结果" });
  await expect(query).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(query).toBeVisible();
  await query.press("Enter");
  await expect(restart).toBeVisible();
  expect(events.slice(-2)).toEqual([
    ["commit_recovery", { operationId, generation, sha256, confirmEmpty: false }],
    ["recovery_result", { operationId }],
  ]);
  expect(commands).not.toContain("cancel_recovery");
  expect(commands.filter((name) => name === "commit_recovery")).toHaveLength(1);
  await expect(page.getByText(/回退成功/)).toHaveCount(0);
  await restart.click();
  await expect.poll(() => commands.at(-1)).toBe("leave_maintenance");
  await page.goto("/");
  await expect(page.getByText(/旧库回退成功/)).toBeVisible();
  expect(commands.slice(-5)).toEqual([
    "load_library",
    "read_asset",
    "read_asset",
    "storage_ready",
    "acknowledge_recovery",
  ]);
  expect(commands).not.toContain("save_library");
});

test("故障目录中断后保留未知数量，禁止将故障库当作空库打开", async ({ page }) => {
  const { select, review, commands } = await openMaintenance(page, "restore", {
    ...status,
    active: {
      kind: "damaged",
      generation: null,
      revision: null,
      nextMaterialId: null,
      materialCount: null,
    },
    interrupted: true,
  });
  await expect(page.getByRole("alert")).toContainText("版本、资料数和下一编号未知");
  await expect(page.getByRole("status")).toContainText("上次切换未完成");
  await expect(page.getByRole("button", { name: "重新打开当前库" })).toHaveCount(0);
  await select.click();
  await expect(review).toContainText("保留故障目录");
  await expect(review).toContainText("新库版本 0，下一编号 6");
  await review.getByRole("button", { name: "取消" }).click();
  await expect(select).toBeFocused();
  expect(commands).not.toContain("commit_recovery");
  expect(commands).not.toContain("load_library");
});

test("首次安装预览不承诺存在旧库，取消后仍需先完成恢复", async ({ page }) => {
  const { select, review, commands } = await openMaintenance(page, "restore", {
    ...status,
    active: {
      kind: "missing",
      generation: null,
      revision: null,
      nextMaterialId: null,
      materialCount: null,
    },
    interrupted: true,
    previous: [],
  });
  await select.click();
  await expect(review).toContainText("尚未创建资料库");
  await expect(review).not.toContainText("当前库会原样保留");
  await expect(review).toContainText("新库版本 0，下一编号 6");
  await page.keyboard.press("Escape");
  await expect(select).toBeFocused();
  await expect(page.getByRole("button", { name: "重新打开当前库" })).toHaveCount(0);
  expect(commands).not.toContain("commit_recovery");
  expect(commands).not.toContain("load_library");
});
