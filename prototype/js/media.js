import { sequential } from "./sequence.js";

// 选文件、试读备份时只把图片与候选章节关联。取消后引用随章节释放。
// 提交前将不可变的图片一次写入 IndexedDB，资料库清单只存摘要。
const staged = new WeakMap();
const mediaDatabase = "pageloop-media-v1";
const blockedUpgrades = new Set();
const mediaError = "无法读取教材图片，请重新选择完整的文件。";
const maxPixels = 32 * 1024 * 1024;
const limit = 128 * 1024 * 1024;

export class MissingMediaError extends Error {}

function mediaKeys(section) {
  return section.image
    ? [section.image]
    : (section.images ?? []).filter((item) => !item.unavailable).map((item) => item.key);
}

function database(name) {
  return new Promise((resolve, reject) => {
    const busy = () => reject(new Error("其他窗口正在使用旧版教材图片。请关闭旧窗口后重试。"));
    if (blockedUpgrades.has(name)) {
      busy();
      return;
    }
    const open = indexedDB.open(name, 2);
    // 旧窗口未释放连接时，不能一直占着导入或恢复的锁。迟到的连接只关闭，不再写入。
    open.onblocked = () => {
      blockedUpgrades.add(name);
      busy();
    };
    open.onupgradeneeded = (event) => {
      if (event.oldVersion === 0) {
        open.result.createObjectStore("images");
      }
      // 旧图片不补填来源。只有新建图片才能证明它晚于哪些故障库。
      open.result.createObjectStore("origins");
    };
    open.onsuccess = () => {
      const db = open.result;
      if (blockedUpgrades.delete(name)) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    open.onerror = () => {
      blockedUpgrades.delete(name);
      reject(open.error);
    };
  });
}

async function access(mode, request, name = mediaDatabase) {
  const db = await database(name);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(["images", "origins"], mode);
      const result = request(tx.objectStore("images"), tx.objectStore("origins"));
      tx.oncomplete = () => resolve(result?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function keep(section, key, blob) {
  if (!staged.has(section)) {
    staged.set(section, new Map());
  }
  staged.get(section).set(key, blob);
}

async function digest(blob) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())).toHex();
}

async function verifyImage(blob) {
  if (!blob.size || blob.size > limit) {
    throw new Error(mediaError);
  }
  const bitmap = await createImageBitmap(blob);
  const pixels = bitmap.width * bitmap.height;
  bitmap.close();
  if (!pixels || pixels > maxPixels) {
    throw new Error("教材插图尺寸过大，请缩小图片后再导入。");
  }
}

export async function stageImage(section, blob) {
  await verifyImage(blob);
  const key = await digest(blob);
  keep(section, key, blob);
  return key;
}

export async function mediaBlob(section, key, fromDisk = false) {
  const pending = !fromDisk && staged.get(section)?.get(key);
  if (pending) {
    return pending;
  }
  const blob = await access("readonly", (images) => images.get(key));
  if (!(blob instanceof Blob) || (await digest(blob)) !== key) {
    throw new MissingMediaError(mediaError);
  }
  keep(section, key, blob);
  return blob;
}

function references(materials) {
  const refs = new Map();
  for (const material of materials) {
    for (const section of material.sections) {
      for (const key of mediaKeys(section)) {
        if (!refs.has(key)) {
          refs.set(key, []);
        }
        refs.get(key).push(section);
      }
    }
  }
  return refs;
}

// 锁覆盖图片写入到资料清单提交的整个区间，另一窗口的清理也要等待。
export function withMediaLock(task) {
  return navigator.locks.request(mediaDatabase, task);
}

// 清单写入失败时不占用整库锁。暂存的图片按摘要保留，多个窗口可以同时引用；
// 重试成功、放弃或窗口关闭后释放。即使本地存储已满，也不需要再写一份清单。
const reservationPrefix = `${mediaDatabase}/`;
export function reserveMedia(material) {
  const { promise, resolve } = Promise.withResolvers();
  for (const key of references([material]).keys()) {
    void navigator.locks.request(reservationPrefix + key, { mode: "shared" }, () => promise);
  }
  return resolve;
}

// 位置和内容共同标识一份故障库。原始记录不进入图片库，故障库变化后旧凭据自动失效。
async function damagedIds(damaged) {
  return Promise.all(damaged.map(([key, raw]) => digest(new Blob([key, "\0", raw]))));
}

export async function discardUnusedMedia({ libraries, damaged }, candidates) {
  if (!(await indexedDB.databases()).some((db) => db.name === mediaDatabase)) {
    return;
  }
  const used = new Set();
  const { held, pending } = await navigator.locks.query();
  for (const { name } of [...held, ...pending]) {
    if (name.startsWith(reservationPrefix)) {
      used.add(name.slice(reservationPrefix.length));
    }
  }
  for (const library of libraries) {
    for (const entry of [library, ...library.previousGenerations]) {
      for (const key of references(entry.materials).keys()) {
        used.add(key);
      }
    }
  }
  const unavailable = await damagedIds(damaged);
  await access("readwrite", (images, origins) => {
    function remove(key) {
      images.delete(key);
      origins.delete(key);
    }
    function discard(keys) {
      for (const key of keys) {
        if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key) || used.has(key)) {
          continue;
        }
        if (!unavailable.length) {
          remove(key);
          continue;
        }
        // 同摘要的缺图可能已被新教材补齐。旧记录仍提及它时也必须保留。
        if (damaged.some(([, raw]) => raw.includes(key))) {
          continue;
        }
        const origin = origins.get(key);
        origin.onsuccess = () => {
          const prior = origin.result;
          if (Array.isArray(prior) && unavailable.every((id) => prior.includes(id))) {
            remove(key);
          }
        };
      }
    }
    if (candidates) {
      discard(candidates);
    } else {
      const keys = images.getAllKeys();
      keys.onsuccess = () => discard(keys.result);
    }
  });
}

// 验证和回退必须重新读取持久副本，不能让已打开过的教材从内存缓存补齐缺图。
export async function verifyMedia(materials, sessionOnly) {
  await sequential(references(materials), async ([key, sections]) => {
    await mediaBlob(sections[0], key, !sessionOnly);
  });
}

async function writeImages(batch, name, added, prior) {
  await access(
    "readwrite",
    (images, origins) => {
      for (const [key, blob] of batch) {
        images.put(blob, key);
        if (added.has(key)) {
          if (prior.length) {
            origins.put(prior, key);
          } else {
            origins.delete(key);
          }
        }
      }
    },
    name,
  );
}

// Chrome 在提交事务时才会报告实际配额不足。在一次性的独立库里试写，始终释放它。
async function probeImages(batch, added, prior) {
  const name = `pageloop-preflight-${crypto.randomUUID()}-v1`;
  try {
    await writeImages(batch, name, added, prior);
  } finally {
    await new Promise((resolve, reject) => {
      const deletion = indexedDB.deleteDatabase(name);
      deletion.onsuccess = () => resolve();
      deletion.onerror = () => reject(deletion.error);
    });
  }
}

export async function persistMedia(materials, sessionOnly, inventory, { probe = false, isCurrent } = {}) {
  const refs = references(materials);
  if (!refs.size) {
    return;
  }
  const stored =
    !sessionOnly && (await indexedDB.databases()).some((db) => db.name === mediaDatabase);
  const batch = new Map();
  const added = new Set();
  await sequential(refs, async ([key, sections]) => {
    if (isCurrent && !isCurrent()) {
      return;
    }
    const blob = await mediaBlob(sections[0], key);
    for (const section of sections) {
      keep(section, key, blob);
    }
    if (stored) {
      const copy = await access("readonly", (images) => images.get(key));
      if (copy instanceof Blob && (await digest(copy)) === key) {
        return;
      }
      if (copy === undefined) {
        added.add(key);
      }
    } else {
      added.add(key);
    }
    batch.set(key, blob);
  });
  if (!batch.size || sessionOnly || (isCurrent && !isCurrent())) {
    return;
  }
  const prior = added.size ? await damagedIds(inventory().damaged) : [];
  if (isCurrent && !isCurrent()) {
    return;
  }
  try {
    if (probe) {
      await probeImages(batch, added, prior);
    } else {
      await writeImages(batch, mediaDatabase, added, prior);
      return added;
    }
  } catch {
    throw new Error(
      probe
        ? "教材图片所需空间不足或存储受限，请释放空间后重新预检。"
        : "教材图片未能保存。请检查可用空间后重试。",
    );
  }
}

export async function packMedia(materials) {
  const media = {};
  let total = 0;
  await sequential(references(materials), async ([key, sections]) => {
    const blob = await mediaBlob(sections[0], key);
    total += blob.size;
    if (total > limit) {
      throw new Error("教材图片总量超过备份容量，请减少资料后重试。");
    }
    media[key] = new Uint8Array(await blob.arrayBuffer()).toBase64();
  });
  return media;
}

export async function unpackMedia(materials, media = {}) {
  const refs = references(materials);
  if (
    !media ||
    typeof media !== "object" ||
    Array.isArray(media) ||
    refs.size !== Object.keys(media).length
  ) {
    throw new Error(mediaError);
  }
  await sequential(refs, async ([key, sections]) => {
    if (typeof media[key] !== "string") {
      throw new Error(mediaError);
    }
    const blob = new Blob([Uint8Array.fromBase64(media[key], { lastChunkHandling: "strict" })]);
    if ((await digest(blob)) !== key) {
      throw new Error(mediaError);
    }
    await verifyImage(blob);
    for (const section of sections) {
      keep(section, key, blob);
    }
  });
}
