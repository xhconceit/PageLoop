import type { Asset, SaveRequest, StoredMaterial } from "@pageloop/storage";
import type { Page } from "@playwright/test";

type DesktopArgs = {
  request?: SaveRequest;
  sha256?: string;
  backupId?: string;
  operationId?: string;
  generation?: string;
  revision?: number;
  digest?: string;
};

type SavedLibrary = { materials: StoredMaterial[]; nextMaterialId: number; assets: Asset[] };

export async function openDesktop(page: Page, loadError?: string, initial?: SavedLibrary) {
  const generation = "491b45c6-3d01-44b0-8cd8-6cae24b1ea6f";
  const commands: string[] = [];
  const saves: SaveRequest[] = [];
  const backup: { invoke?: (command: string, args?: DesktopArgs) => unknown } = {};
  const desktop = {
    commands,
    saves,
    loadError,
    saveError: "",
    reloadError: "",
    generation,
    backup,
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
        return initial?.assets.find((file) => file.digest === args?.digest)?.base64;
      case "save_library":
        return save(args?.request);
      case "finish_reload":
        return desktop.reloadError ? Promise.reject(desktop.reloadError) : undefined;
      case "storage_ready":
        return null;
      case "enter_maintenance":
      case "finish_close":
        return;
      default:
        if (backup.invoke && (command.includes("backup") || command.includes("restore"))) {
          return backup.invoke(command, args);
        }
        throw new Error(`意外的桌面命令 ${command}`);
    }
  });
  await page.addInitScript(() => {
    if ("invokeDesktop" in window) {
      Object.defineProperty(window, "isTauri", { value: true });
      Object.defineProperty(window, "__TAURI__", {
        value: { core: { invoke: window.invokeDesktop } },
      });
    }
  });
  await page.goto("/");
  return desktop;
}
