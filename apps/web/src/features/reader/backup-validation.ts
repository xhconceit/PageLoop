import { contentDigest, type LibraryStorage, MAX_BACKUP_ASSET_BYTES } from "@pageloop/storage";
import { readMaterials } from "./library-snapshot";

const MAX_MATERIALS = 2048;
const MAX_REFERENCED_BYTES = 1024 ** 3;
const TIME_LIMIT_MS = 120_000;

// 只接收已通过容器和结构校验的候选库。试读不保留解析结果，不接管当前学习会话。
export async function validateBackupContents(
  source: Pick<LibraryStorage, "load" | "readAsset">,
  cancellation?: AbortSignal,
): Promise<void> {
  const deadline = performance.now() + TIME_LIMIT_MS;
  const controller = new AbortController();
  const signal = cancellation
    ? AbortSignal.any([controller.signal, cancellation])
    : controller.signal;
  const expired = new Error("备份试读超时，请检查资料大小后重试。");
  let remainingBytes = MAX_REFERENCED_BYTES;

  // 同步解析期间计时器不能运行，解析结束时还要核对实际耗时。
  function checkTime() {
    signal.throwIfAborted();
    if (performance.now() >= deadline) {
      throw expired;
    }
  }

  async function read(digest: string, remainingUses: number) {
    checkTime();
    if (!/^[a-f0-9]{64}$/.test(digest)) {
      throw new Error("备份原件摘要无效，请检查备份完整性。");
    }
    const bytes = await source.readAsset(digest);
    checkTime();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BACKUP_ASSET_BYTES) {
      throw new Error("备份原件为空或超过 128 MiB，请检查备份内容。");
    }
    // 每次试读都消耗预算。同一摘要后续还要读相同的字节，已确定超限时直接停止。
    remainingBytes -= bytes.byteLength;
    if (remainingBytes < bytes.byteLength * remainingUses) {
      throw new Error("备份引用的原件总量超过 1 GiB，请减少资料后重试。");
    }
    if ((await contentDigest(bytes)) !== digest) {
      throw new Error("备份原件摘要不符，请检查备份完整性。");
    }
    checkTime();
    return bytes;
  }

  async function validate() {
    signal.throwIfAborted();
    const { materials } = await source.load();
    checkTime();
    if (materials.length > MAX_MATERIALS) {
      throw new Error("备份中的资料超过 2048 份，请减少资料后重试。");
    }
    await readMaterials(materials, read, checkTime, {
      purpose: "backup",
      signal,
    });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort(expired);
      reject(expired);
    }, TIME_LIMIT_MS);
  });
  try {
    await Promise.race([validate(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
