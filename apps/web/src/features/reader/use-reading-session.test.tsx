import { parseBookFile } from "@pageloop/reader";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { BrowserRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, beforeEach, expect, it } from "vitest";
import { paths } from "../../config/paths";
import { persistence } from "../../data/persistence/persistence";
import { useStudyStore } from "../../data/state/study-store";
import { useReadingSession } from "./use-reading-session";

beforeEach(() => {
  useStudyStore.setState(useStudyStore.getInitialState());
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  persistence.keepMaterial(null);
});

function TestRouter({ children }: PropsWithChildren) {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={paths.reader.path} element={children} />
        <Route path="*" element={null} />
      </Routes>
    </BrowserRouter>
  );
}

function openReader(pathname: string) {
  window.history.replaceState(null, "", pathname);
  return renderHook(
    () => {
      const session = useReadingSession();
      return { ...session, navigate: useNavigate() };
    },
    { wrapper: TestRouter, reactStrictMode: true },
  );
}

async function importBook(name: string) {
  const book = await parseBookFile(new File(["1.1 路由\n第一段"], name));
  const id = useStudyStore.getState().replaceBook(book, { fileName: name });
  return { id, book };
}

it("严格模式和页面重试保留当前教材，返回资料库才释放正文", async () => {
  const { id, book } = await importBook("路由.txt");
  const page = openReader(paths.reader.getHref(id));
  expect(page.result.current.target.status).toBe("ready");
  expect(useStudyStore.getState().materials[0]?.book).toBe(book);
  page.unmount();
  expect(useStudyStore.getState().materials[0]?.book).toBe(book);

  const retry = openReader(paths.reader.getHref(id));
  expect(retry.result.current.target.status).toBe("ready");
  expect(useStudyStore.getState().materials[0]?.book).toBe(book);
  await act(async () => retry.result.current.navigate(paths.library.getHref(), { replace: true }));
  expect(useStudyStore.getState().materials[0]?.book).toBeNull();
});

it("浏览器地址含编码字符时，重试仍保留路由匹配到的教材", async () => {
  const { id, book } = await importBook("路由.txt");
  const page = openReader(`/%72eader/${id}`);
  expect(page.result.current.materialId).toBe(id);
  page.unmount();
  expect(useStudyStore.getState().materials[0]?.book).toBe(book);
});

it("通过笔记链接打开教材时选中对应面板，并更新最近打开顺序", async () => {
  const first = await importBook("路由.txt");
  const second = await importBook("交换.txt");
  const page = openReader(paths.reader.getHref(second.id));
  await act(async () => {
    await page.result.current.navigate(paths.reader.getHref(first.id), {
      state: { materialId: first.id, panel: "notes" },
    });
  });
  expect(page.result.current.materialId).toBe(first.id);
  expect(page.result.current.initialPanel).toBe("notes");
  expect(useStudyStore.getState().materials.map((item) => item.id)).toEqual([first.id, second.id]);
});

it("通过历史记录切换教材时释放上一本，保留新教材和最近打开顺序", async () => {
  const first = await importBook("路由.txt");
  const second = await importBook("交换.txt");
  const page = openReader(paths.reader.getHref(second.id));

  await act(async () => {
    window.history.replaceState(null, "", paths.reader.getHref(first.id));
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(page.result.current.target.status).toBe("ready");
  const { materials, currentMaterialId } = useStudyStore.getState();
  expect(currentMaterialId).toBe(first.id);
  expect(materials.map((item) => item.id)).toEqual([second.id, first.id]);
  expect(materials[0]?.book).toBeNull();
  expect(materials[1]?.book).toBe(first.book);
  await act(async () => page.result.current.navigate(paths.examples.getHref(), { replace: true }));
  expect(useStudyStore.getState().materials[1]?.book).toBeNull();
});
