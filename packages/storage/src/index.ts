import { counter, decodeLibrary, type Invoke, isRecord, sendDesktop } from "./desktop-bridge";
import type { LibrarySource, SaveRequest } from "./library";

export type {
  Asset,
  Library,
  LibrarySource,
  SaveRequest,
  StoredFile,
  StoredMaterial,
} from "./library";

export type LibraryStorage = LibrarySource & {
  save: (request: SaveRequest) => Promise<number>;
  ready: () => Promise<void>;
  reload: () => Promise<void>;
  close: () => Promise<void>;
};

export class RevisionConflict extends Error {
  constructor() {
    super("其他窗口已修改资料库。已暂停写入，请先保留本窗口中未保存的内容，再重新打开应用。");
  }
}

export async function contentDigest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function encodeAsset(bytes: Uint8Array) {
  // 每段取 3 的整倍数，只有最后一段可能包含 Base64 的填充字符。
  const block = 3 * 8192;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += block) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + block))));
  }
  return chunks.join("");
}

function decodeAsset(value: unknown) {
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  // Tauri 切换到 postMessage 时会返回数字数组。写入前逐项校验，避免截断或隐式转换。
  if (!Array.isArray(value)) {
    throw new Error("未收到资料原件。");
  }
  const bytes = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i++) {
    const byte: unknown = value[i];
    if (typeof byte !== "number" || !Number.isInteger(byte) || byte < 0 || byte > 255) {
      throw new Error("未收到资料原件。");
    }
    bytes[i] = byte;
  }
  return bytes;
}

export function desktopStorage(send: Invoke): LibraryStorage {
  // 一次桌面会话只绑定一个库，后续加载和迟到的应答均不能为旧请求换代。
  let generation: string | undefined;

  function activeGeneration() {
    if (!generation) {
      throw new Error("尚未读取资料库，请先重新打开应用。");
    }
    return generation;
  }

  // 桥没有回执时无法判定写入结果。停止等待，不取消或更改原请求，交给用户决定是否重放。
  async function invoke(command: string, args?: Record<string, unknown>) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("等待桌面存储响应超时，请稍后重试。")), 60_000);
    });
    try {
      const response = args === undefined ? send(command) : send(command, args);
      return await Promise.race([response, timeout]);
    } catch (cause) {
      if (cause === "CONFLICT") {
        throw new RevisionConflict();
      }
      throw cause;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async load() {
      const library = decodeLibrary(await invoke("load_library"));
      if (generation !== undefined && generation !== library.generation) {
        throw new RevisionConflict();
      }
      generation = library.generation;
      return library;
    },
    async readAsset(digest) {
      const response = await invoke("read_asset", { digest, generation: activeGeneration() });
      const bytes = decodeAsset(response);
      if ((await contentDigest(bytes)) !== digest) {
        throw new Error("资料原件校验失败，请检查本地副本。");
      }
      return bytes;
    },
    async save(request) {
      const expected = activeGeneration();
      if (request.generation !== expected) {
        throw new RevisionConflict();
      }
      const receipt = await invoke("save_library", { request });
      if (
        !isRecord(receipt) ||
        !counter(receipt.revision, 1) ||
        receipt.revision !== request.expectedRevision + 1
      ) {
        throw new Error("未收到正确的保存版本，请重试。");
      }
      if (receipt.generation !== expected) {
        throw new RevisionConflict();
      }
      return receipt.revision;
    },
    async ready() {
      activeGeneration();
      if ((await invoke("storage_ready")) !== null) {
        throw new Error("资料库未就绪，请重新读取。");
      }
    },
    async reload() {
      await invoke("finish_reload");
    },
    async close() {
      await invoke("finish_close");
    },
  };
}

export function getDesktopStorage(): LibraryStorage | null {
  if (
    !("__TAURI__" in window) &&
    !("__TAURI_INTERNALS__" in window) &&
    !("isTauri" in window && window.isTauri === true)
  ) {
    return null;
  }
  return desktopStorage(sendDesktop);
}
