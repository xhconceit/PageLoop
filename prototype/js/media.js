import { sequential } from "./sequence.js";

// 选文件时只把图片与候选章节关联。取消后引用随章节释放。
// 提交前将不可变的图片一次写入 IndexedDB，资料库清单只存摘要。
const staged = new WeakMap();
const mediaDatabase = "pageloop-media-v3";
const mediaError = "无法读取教材图片，请重新选择完整的文件。";
const maxPixels = 32 * 1024 * 1024;
const limit = 128 * 1024 * 1024;

export class MissingMediaError extends Error {}

function mediaKeys(section) {
  return section.image
    ? [section.image]
    : (section.images ?? []).filter((item) => !item.unavailable).map((item) => item.key);
}

function database() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(mediaDatabase, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("images");
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    open.onerror = () => reject(open.error);
  });
}

async function access(mode, request) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("images", mode);
      const result = request(tx.objectStore("images"));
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

export async function mediaBlob(section, key) {
  const pending = staged.get(section)?.get(key);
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

export async function discardUnusedMedia(materials, candidates) {
  if (!(await indexedDB.databases()).some((db) => db.name === mediaDatabase)) {
    return;
  }
  const used = new Set(references(materials).keys());
  const { held, pending } = await navigator.locks.query();
  for (const { name } of [...held, ...pending]) {
    if (name.startsWith(reservationPrefix)) {
      used.add(name.slice(reservationPrefix.length));
    }
  }
  await access("readwrite", (images) => {
    function discard(keys) {
      for (const key of keys) {
        if (typeof key === "string" && /^[a-f0-9]{64}$/.test(key) && !used.has(key)) {
          images.delete(key);
        }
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

export async function persistMedia(materials, sessionOnly, { isCurrent } = {}) {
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
  try {
    await access("readwrite", (images) => {
      for (const [key, blob] of batch) {
        images.put(blob, key);
      }
    });
    return added;
  } catch {
    throw new Error("教材图片未能保存。请检查可用空间后重试。");
  }
}
