import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop } from "./desktop-storage";

test("直达阅读地址和刷新按编号选书，缺少编号或编号失效时回到资料库", async ({ page }) => {
  const bytes = new TextEncoder().encode("教材\n1.1 第一节\n正文甲\n1.2 第二节\n正文乙");
  const digest = createHash("sha256").update(bytes).digest("hex");
  const desktop = await openDesktop(page, undefined, {
    nextMaterialId: 9,
    materials: [8, 5].map((id, index) => ({
      id,
      materialName: `教材 ${id}`,
      book: { fileName: "教材.txt", digest },
      info: {
        title: "教材",
        author: "",
        format: "TXT",
        sectionCount: 2,
        sectionTitle: index === 0 ? "1.1 第一节" : "1.2 第二节",
        questionCount: 0,
        questionTypes: "",
        independentCount: 0,
        currentQuestion: 0,
      },
      quiz: null,
      progress: {
        selectedSectionIndex: index,
        practice: { pages: {}, answers: {} },
        notes: [],
        marks: {},
      },
    })),
    assets: new Map([[digest, bytes]]),
  });
  const banner = page.getByRole("banner");
  const article = page.getByRole("article");
  await expect(page.getByRole("option")).toHaveCount(2);
  expect(desktop.commands).not.toContain("read_asset");
  await page.goto("/reader/5");
  await expect(banner).toContainText("教材 5");
  await expect(article).toContainText("正文乙");
  await page.reload();
  await expect(article).toContainText("正文乙");
  await page.getByRole("button", { name: "上一节", exact: true }).click();
  await expect(article).toContainText("正文甲");
  await expect(banner).toContainText("已自动保存");
  expect(desktop.saves).toMatchObject([
    { upserts: [{ id: 5, progress: { selectedSectionIndex: 0 } }] },
  ]);
  expect(desktop.saves[0]).not.toHaveProperty("order");
  await page.goto("/reader");
  await expect(page).toHaveURL("/");
  await expect(banner).toContainText("循页 · 资料库");
  await expect(page.getByRole("option").first()).toContainText("教材 8");
  for (const id of ["6", "05", "8e0", "5.0", "0", "-1", "9007199254740992"]) {
    await page.goto(`/reader/${id}`);
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("option").first()).toContainText("教材 8");
  }
  expect(desktop.saves).toHaveLength(1);
});

function savedBooks() {
  const assets = new Map<string, Uint8Array>();
  function original(fileName: string, bytes: Buffer) {
    const digest = createHash("sha256").update(bytes).digest("hex");
    assets.set(digest, bytes);
    return { fileName, digest };
  }
  const book = original(
    "路由.txt",
    readFileSync(new URL("../../../examples/路由选择入门.txt", import.meta.url)),
  );
  const quiz = original(
    "路由.json",
    readFileSync(new URL("../../../examples/路由选择入门.json", import.meta.url)),
  );
  const otherBytes = Buffer.from("交换\n1.1 交换机\n交换机正文");
  const other = original("交换.txt", otherBytes);
  const progress = {
    selectedSectionIndex: 0,
    notes: [],
    marks: {},
    practice: { pages: {}, answers: {} },
  };
  const library = {
    nextMaterialId: 3,
    assets,
    materials: [
      {
        id: 1,
        materialName: "路由课",
        book,
        quiz,
        info: {
          title: "路由选择入门",
          author: "",
          format: "TXT",
          sectionCount: 2,
          sectionTitle: "1.1 默认路由",
          questionCount: 2,
          questionTypes: "简答",
          independentCount: 0,
          currentQuestion: 1,
        },
        progress: {
          ...progress,
          practice: {
            pages: {},
            answers: { 2: { draft: "第二题草稿", submitted: null, result: null, retrying: false } },
          },
        },
      },
      {
        id: 2,
        materialName: "交换课",
        book: other,
        quiz: null,
        info: {
          title: "交换",
          author: "",
          format: "TXT",
          sectionCount: 1,
          sectionTitle: "1.1 交换机",
          questionCount: 0,
          questionTypes: "",
          independentCount: 0,
          currentQuestion: 0,
        },
        progress,
      },
    ],
  };
  return { library, book, quiz, other, otherBytes };
}

test("仅打开的资料读取原件，单本失败可重试，其他教材保留草稿并能独立保存", async ({ page }) => {
  const { library, book, quiz, other, otherBytes } = savedBooks();
  library.assets.delete(other.digest);
  const desktop = await openDesktop(page, undefined, library);
  const home = page.getByRole("link", { name: "返回资料库首页" });
  const row = page.getByRole("option", { name: /交换课/ });
  await expect(page.getByRole("link", { name: "继续第 2 题" })).toBeVisible();
  await row.click();
  expect(desktop.reads).toEqual([]);
  await row.press("Enter");
  await expect(page.getByRole("alert")).toContainText("无法打开这份资料。未收到资料原件。");
  expect(desktop.reads).toEqual([other.digest]);
  expect(desktop.saves).toHaveLength(0);
  await home.click();
  await page.getByRole("option", { name: /路由课/ }).click();
  await page.getByRole("link", { name: "继续第 2 题" }).click();
  const answer = page.getByRole("textbox", { name: "我的作答" });
  await expect(answer).toHaveValue("第二题草稿");
  await answer.fill("新草稿");
  await expect(page.getByText("草稿已自动保存")).toBeVisible();
  expect(desktop.reads).toEqual([other.digest, book.digest, quiz.digest]);
  expect(desktop.saves.at(-1)).toMatchObject({
    upserts: [{ id: 1, info: { currentQuestion: 2, sectionTitle: "1.2 最长前缀匹配" } }],
    removedIds: [],
    assets: [],
  });
  await home.click();
  await page.getByRole("option", { name: /路由课/ }).dblclick();
  await expect(answer).toHaveValue("新草稿");
  expect(desktop.reads).toEqual([other.digest, book.digest, quiz.digest, book.digest, quiz.digest]);
  await home.click();
  await row.dblclick();
  await expect(page.getByRole("alert")).toContainText("无法打开这份资料");
  library.assets.set(other.digest, otherBytes);
  await page.getByRole("button", { name: "重新读取" }).click();
  await expect(page.getByRole("article")).toContainText("交换机正文");
  expect(desktop.reads).toEqual([
    other.digest,
    book.digest,
    quiz.digest,
    book.digest,
    quiz.digest,
    other.digest,
    other.digest,
  ]);
});

test("题库预览关闭后释放教材和题库，随后阅读重新读取原件", async ({ page }) => {
  const { library, book, quiz } = savedBooks();
  const desktop = await openDesktop(page, undefined, library);
  const preview = page.getByRole("button", { name: /路由.json/ });
  await expect(preview).toBeVisible();
  expect(desktop.reads).toEqual([]);
  await preview.click();
  await expect(page.getByRole("dialog")).toContainText("什么时候会用到默认路由");
  expect(desktop.reads).toEqual([book.digest, quiz.digest]);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "继续阅读与做题" }).click();
  await expect(page.getByRole("article")).toContainText("1.1 默认路由");
  expect(desktop.reads).toEqual([book.digest, quiz.digest, book.digest, quiz.digest]);
  expect(desktop.saves).toHaveLength(0);
});

test("导入时复用未打开的教材仅取该文件，选中题库后才读题目", async ({ page }) => {
  const { library, book, quiz } = savedBooks();
  const desktop = await openDesktop(page, undefined, library);
  await page.getByRole("button", { name: "导入学习资料" }).click();
  const dialog = page.getByRole("dialog", { name: "导入学习资料" });
  const start = dialog.getByRole("button", { name: "开始学习" });
  await dialog.getByRole("combobox", { name: "选择已有教材" }).press("ArrowDown");
  expect(desktop.reads).toEqual([]);
  await page.getByRole("option", { name: /路由课.*路由.txt/ }).click();
  await expect(start).toBeEnabled();
  expect(desktop.reads).toEqual([book.digest]);
  await dialog.getByRole("combobox", { name: "选择已有题库" }).press("ArrowDown");
  await page.getByRole("option", { name: /路由课.*路由.json/ }).click();
  await start.click();
  await expect(page.getByRole("textbox", { name: "我的作答" })).toHaveValue("");
  await expect(page.getByRole("banner")).toContainText("已自动保存");
  expect(desktop.reads).toEqual([book.digest, quiz.digest]);
  expect(desktop.saves).toMatchObject([{ upserts: [{ id: 3, book, quiz }], assets: [] }]);
});

test("更换尚未打开的题库时核对草稿，确认前不写入，移除另一本不读取正文", async ({ page }) => {
  const { library, book, quiz } = savedBooks();
  const desktop = await openDesktop(page, undefined, library);
  await page.getByLabel("选择 JSON 题库").setInputFiles({
    name: "新题库.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        questions: [{ section: "1.1 默认路由", prompt: "新题", referenceAnswer: "答案" }],
      }),
    ),
  });
  const dialog = page.getByRole("dialog", { name: "确认更换题库？" });
  await expect(dialog).toContainText("草稿 1 题");
  expect(desktop.reads).toEqual([book.digest, quiz.digest]);
  expect(desktop.saves).toHaveLength(0);
  await dialog.getByRole("button", { name: "确认更换" }).click();
  await expect(page.getByRole("banner")).toContainText("已自动保存");
  expect(desktop.saves).toMatchObject([
    {
      upserts: [
        {
          id: 1,
          quiz: { fileName: "新题库.json" },
          info: { questionCount: 1, currentQuestion: 1 },
          progress: { practice: { answers: {} } },
        },
      ],
    },
  ]);
  await page.getByRole("option", { name: /交换课/ }).click();
  await page.getByRole("button", { name: "移除教材" }).click();
  await page.getByRole("button", { name: "确认移除" }).click();
  await expect.poll(() => desktop.saves.length).toBe(2);
  expect(desktop.saves[1]).toMatchObject({ removedIds: [2], order: [1], upserts: [], assets: [] });
  expect(desktop.reads).toEqual([book.digest, quiz.digest]);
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
  const desktop = await openDesktop(page, "无法读取资料清单");
  const start = page.getByRole("button", { name: "导入学习资料" });
  await expect(page.getByRole("alert")).toContainText("无法读取资料清单");
  await expect(start).toHaveCount(0);
  await expect(page.getByRole("button")).toHaveCount(1);
  expect(desktop.saves).toHaveLength(0);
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
