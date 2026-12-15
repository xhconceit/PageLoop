import { expect, type Page, test } from "@playwright/test";

async function openBook(page: Page, total: number) {
  const sections = Array.from({ length: total }, (_, i) => `1.${i + 1} 小节标题\n正文`);
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  await dialog.getByLabel("教材文件", { exact: true }).setInputFiles({
    name: "连续翻阅.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(sections.join("\n\n")),
  });
  await dialog.getByRole("button", { name: "开始学习" }).click();
  const pager = page.getByRole("navigation", { name: "教材小节" });
  const next = pager.getByRole("button", { name: "下一节" });
  const previous = pager.getByRole("button", { name: "上一节" });
  const status = pager.getByRole("status");
  await expect(status).toHaveText(`1 / ${total} 节`);
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  return { next, previous, status };
}

test("按住教材翻页按钮连续翻节，松开不补翻，下一次单击仍只翻一节", async ({ page }) => {
  const { next, previous, status } = await openBook(page, 40);
  await next.hover();
  await page.mouse.down();
  await page.clock.runFor(1600);
  const current = Number.parseInt((await status.textContent()) ?? "", 10);
  expect(current).toBeGreaterThan(2);
  expect(current).toBeLessThan(40);
  await page.mouse.up();
  await page.clock.runFor(1600);
  await expect(status).toHaveText(`${current} / 40 节`);
  await expect(page.getByRole("article").getByRole("heading")).toHaveText(`1.${current} 小节标题`);
  await next.click();
  await expect(status).toHaveText(`${current + 1} / 40 节`);
  await previous.press("Enter");
  await expect(status).toHaveText(`${current} / 40 节`);
});

test("长按到末节自动停止，反向翻节时移出按钮立即停止", async ({ page }) => {
  const { next, previous, status } = await openBook(page, 20);
  await next.hover();
  await page.mouse.down();
  await page.clock.runFor(12000);
  await expect(next).toBeDisabled();
  await page.mouse.up();
  await expect(status).toHaveText("20 / 20 节");
  await previous.hover();
  await page.mouse.down();
  await page.clock.runFor(1200);
  const current = Number.parseInt((await status.textContent()) ?? "", 10);
  expect(current).toBeLessThan(19);
  expect(current).toBeGreaterThan(1);
  await page.mouse.move(10, 10);
  await page.clock.runFor(1600);
  await expect(status).toHaveText(`${current} / 20 节`);
  await page.mouse.up();
  await expect(status).toHaveText(`${current} / 20 节`);
});
