import { type Asset, contentDigest, encodeAsset } from "@pageloop/storage";
import type { Snapshot } from "./library-snapshot";

// 同一批次共享原件读取任务，跨批次只复用当前资料库中已核验的摘要。
export function collectAssets({ library, digests }: Snapshot) {
  const assets: Asset[] = [];
  const pending = new WeakMap<Blob, Promise<string>>();
  let known: Set<string> | undefined;

  async function add(blob: Blob) {
    // 旧引用可能已被移除。仅当当前快照仍登记该摘要时，才可省去上传。
    if (!known) {
      known = new Set();
      for (const { book, quiz } of library.materials) {
        known.add(book.digest);
        if (quiz) {
          known.add(quiz.digest);
        }
      }
    }
    const saved = digests.get(blob);
    if (saved && known.has(saved)) {
      return saved;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const digest = saved ?? (await contentDigest(bytes));
    digests.set(blob, digest);
    if (!known.has(digest)) {
      known.add(digest);
      assets.push({ digest, base64: encodeAsset(bytes) });
    }
    return digest;
  }

  function asset(blob: Blob) {
    const digest = pending.get(blob) ?? add(blob);
    pending.set(blob, digest);
    return digest;
  }
  return { asset, assets };
}
