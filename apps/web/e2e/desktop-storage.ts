import type { SaveRequest, StoredMaterial } from "@pageloop/storage";
import type { Page } from "@playwright/test";

type DesktopArgs = {
  request?: SaveRequest;
  digest?: string;
};

type SavedLibrary = {
  materials: StoredMaterial[];
  nextMaterialId: number;
  assets: Map<string, Uint8Array>;
};

export async function openDesktop(page: Page, loadError?: string, initial?: SavedLibrary) {
  const generation = "491b45c6-3d01-44b0-8cd8-6cae24b1ea6f";
  const commands: string[] = [];
  const saves: SaveRequest[] = [];
  const desktop = {
    commands,
    reads: [] as string[],
    saves,
    loadError,
    saveError: "",
    reloadError: "",
    generation,
  };
  function save(request?: SaveRequest) {
    if (!request) {
      throw new Error("缺少保存请求");
    }
    if (request.generation !== generation) {
      return Promise.reject("CONFLICT");
    }
    saves.push(request);
    return desktop.saveError
      ? Promise.reject(desktop.saveError)
      : { generation, revision: request.expectedRevision + 1 };
  }

  function readAsset(digest?: string) {
    if (!digest) {
      throw new Error("缺少原件摘要");
    }
    desktop.reads.push(digest);
    const bytes = initial?.assets.get(digest);
    return bytes ? Array.from(bytes) : undefined;
  }

  await page.exposeFunction("invokeDesktop", (command: string, args?: DesktopArgs) => {
    commands.push(command);
    switch (command) {
      case "load_library":
        if (desktop.loadError) {
          return Promise.reject(desktop.loadError);
        }
        return {
          version: 1,
          generation,
          revision: 0,
          nextMaterialId: initial?.nextMaterialId ?? 1,
          materials: initial?.materials ?? [],
        };
      case "read_asset":
        return readAsset(args?.digest);
      case "save_library":
        return save(args?.request);
      case "finish_reload":
        return desktop.reloadError ? Promise.reject(desktop.reloadError) : undefined;
      case "storage_ready":
        return null;
      case "finish_close":
        return;
      default:
        throw new Error(`意外的桌面命令 ${command}`);
    }
  });
  await page.addInitScript(() => {
    if ("invokeDesktop" in window && typeof window.invokeDesktop === "function") {
      const send = window.invokeDesktop;
      async function invoke(command: string, args?: DesktopArgs) {
        const result: unknown = await send(command, args);
        // Playwright 绑定只传可序列化的数据，在页面内构造 Tauri 返回的缓冲区。
        return command === "read_asset" && Array.isArray(result)
          ? Uint8Array.from(result).buffer
          : result;
      }
      Object.defineProperty(window, "isTauri", { value: true });
      Object.defineProperty(window, "__TAURI__", {
        value: { core: { invoke } },
      });
    }
  });
  await page.goto("/");
  return desktop;
}
