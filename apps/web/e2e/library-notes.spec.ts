import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const book = fileURLToPath(new URL("../../../examples/路由选择入门.txt", import.meta.url));
const quiz = fileURLToPath(
  new URL("../../../examples/路由选择入门-混合题库.json", import.meta.url),
);
const note = "没有更具体的匹配时再考虑默认路由";

async function startWithNote(page: Page) {
  await page.goto("/");
  const add = page.getByRole("button", { name: "导入学习资料" });
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const start = dialog.getByRole("button", { name: "开始学习" });
  await add.click();
  await dialog.getByLabel("同时选择教材和题库").setInputFiles([book, quiz]);
  await start.click();
  await page.getByRole("button", { name: "记笔记", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "添加笔记" });
  await editor.getByRole("textbox", { name: "笔记内容" }).fill(note);
  await editor.getByRole("button", { name: "保存笔记" }).click();
  await expect(editor).toBeHidden();

  const recent = page.getByRole("region", { name: "最近学习" });
  return {
    add,
    dialog,
    start,
    recent,
    home: page.getByRole("banner").getByRole("link", { name: "首页" }),
    viewNotes: recent.getByRole("link", { name: "查看笔记" }),
    notes: page.getByRole("region", { name: "笔记", exact: true }),
  };
}

test("最近学习直达本书笔记，关闭后恢复小节、题号和草稿，普通续读仍打开练习", async ({ page }) => {
  const { recent, home, viewNotes, notes } = await startWithNote(page);
  const practice = page.getByRole("region", { name: "配套练习" });
  await page.getByRole("button", { name: "下一节", exact: true }).click();
  const pager = practice.getByRole("navigation", { name: "本节题目" });
  await pager.getByRole("button", { name: "下一题" }).click();
  const firstBlank = practice.getByRole("textbox", { name: /^第 1 空/ });
  await firstBlank.fill("最长前缀");
  await home.click();
  await expect(recent).toContainText("笔记 1 条");
  await viewNotes.press("Enter");
  await expect(page).toHaveURL("/reader/1");
  await expect(notes.getByRole("listitem")).toContainText(note);
  await expect(practice).toBeHidden();
  await notes.getByRole("button", { name: "关闭笔记" }).press("Enter");
  await expect(page.getByRole("article")).toContainText("1.2 最长前缀匹配");
  await expect(pager).toContainText("2 / 4");
  await expect(firstBlank).toHaveValue("最长前缀");

  await home.click();
  await recent.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(practice).toBeVisible();
  await expect(notes).toBeHidden();
});

test("窄屏查看笔记打开抽屉，切换教材后显示本书空状态，Escape 回焦笔记按钮", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { add, dialog, start, recent, home, viewNotes, notes } = await startWithNote(page);
  const drawer = page.getByRole("dialog", { name: "学习工具" });
  await home.click();
  await viewNotes.click();
  await expect(drawer).toContainText(note);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await home.click();

  await add.click();
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "交换基础.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("交换基础\n\n1.1 地址学习\n\n交换机学习源地址。"),
  });
  await start.click();
  await home.click();
  await expect(recent).toContainText("笔记 0 条");
  await viewNotes.press("Enter");
  await expect(drawer).toBeVisible();
  await expect(notes).toContainText("还没有读书笔记");
  await expect(notes.getByRole("listitem")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("button", { name: "笔记", exact: true })).toBeFocused();
});
