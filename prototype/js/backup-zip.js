import { crc32, openArchive } from "./archive.js";
import { readDesktopBackup } from "./desktop-backup.js";
import { PDF_GROUPING_VERSION, snapshotOptions, validateLibrary } from "./library-data.js";
import { packMedia, unpackMedia } from "./media.js";
import { parseCheckedJson } from "./quiz.js";

export class InvalidBackupArchive extends Error {
  constructor() {
    super("无法校验全部资料、原件和学习记录。请检查备份是否完整，或选择其他备份。");
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const unreadableBackup = "无法读取这份备份。请重新选择有效的 JSON 或 ZIP 备份。";
const maxBytes = 128 * 1024 * 1024;
const filename = encoder.encode("library.json");
const checksumName = encoder.encode("library.sha256");

async function checksum(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return encoder.encode(new Uint8Array(digest).toHex());
}

// 本地快照沿用 ZIP32 STORE 双条目布局，读取时也支持桌面版清单与原件。
function encodeZip(bytes, hash) {
  const entries = [
    [filename, bytes],
    [checksumName, hash],
  ];
  const localLength = entries.reduce(
    (total, [name, data]) => total + 30 + name.length + data.length,
    0,
  );
  const centralLength = entries.reduce((total, [name]) => total + 46 + name.length, 0);
  const archive = new Uint8Array(localLength + centralLength + 22);
  const view = new DataView(archive.buffer);
  const u16 = (offset, value) => view.setUint16(offset, value, true);
  const u32 = (offset, value) => view.setUint32(offset, value, true);
  let local = 0;
  let central = localLength;
  for (const [name, data] of entries) {
    u32(local, 0x04034b50);
    u16(local + 4, 20);
    u16(local + 12, 33); // 固定 DOS 日期，快照时间以内容为准。
    u32(local + 14, crc32(data));
    u32(local + 18, data.length);
    u32(local + 22, data.length);
    u16(local + 26, name.length);
    archive.set(name, local + 30);
    archive.set(data, local + 30 + name.length);

    u32(central, 0x02014b50);
    u16(central + 4, 20);
    archive.set(archive.subarray(local + 4, local + 30), central + 6);
    u32(central + 42, local);
    archive.set(name, central + 46);
    local += 30 + name.length + data.length;
    central += 46 + name.length;
  }
  u32(central, 0x06054b50);
  u16(central + 8, entries.length);
  u16(central + 10, entries.length);
  u32(central + 12, centralLength);
  u32(central + 16, localLength);
  return archive;
}

async function readSnapshot(data) {
  if (data.length > maxBytes) {
    throw new Error("备份中的资料与图片不能超过 128 MiB。");
  }
  let text;
  try {
    text = decoder.decode(data);
  } catch {
    throw new Error(unreadableBackup);
  }
  const snapshot = parseCheckedJson(text, "备份");
  if (
    snapshot?.app !== "PageLoop-Prototype" ||
    snapshot.version !== 1 ||
    ("sourceGeneration" in snapshot &&
      (typeof snapshot.sourceGeneration !== "string" ||
        !snapshot.sourceGeneration.trim() ||
        snapshot.sourceGeneration.length > 128)) ||
    typeof snapshot.exportedAt !== "string" ||
    !Number.isFinite(Date.parse(snapshot.exportedAt)) ||
    Object.keys(snapshot).some(
      (key) =>
        ![
          "app",
          "version",
          "pdfGroupingVersion",
          "exportedAt",
          "sourceGeneration",
          "revision",
          "nextMaterialId",
          "materials",
          "media",
        ].includes(key),
    )
  ) {
    throw new Error("请选择与当前版本兼容的备份文件（格式版本 1）。");
  }
  validateLibrary(snapshot, snapshotOptions(snapshot));
  await unpackMedia(snapshot.materials, snapshot.media);
  const { revision, nextMaterialId, exportedAt, materials } = snapshot;
  return {
    revision,
    nextMaterialId,
    exportedAt,
    materials,
    sourceGeneration: snapshot.sourceGeneration,
  };
}

export function buildSnapshotSummary(materials, revision, createdAt, totalBytes) {
  const objects = new Set();
  for (const material of materials) {
    // 旧资料未记录源文件摘要，使用文件名和正文区分不同教材。
    objects.add(
      material.bookDigest ??
        JSON.stringify([material.format, material.fileName, material.sections]),
    );
    if (Array.isArray(material.quizzes)) {
      for (const quiz of material.quizzes) {
        if (quiz.questions?.length) {
          objects.add(JSON.stringify(quiz.questions));
        }
      }
    } else if (material.questions.length) {
      objects.add(JSON.stringify(material.questions));
    }
  }
  return {
    createdAt,
    sourceRevision: revision,
    materialCount: materials.length,
    objectCount: objects.size,
    totalBytes: totalBytes ?? encoder.encode(JSON.stringify(materials)).length,
  };
}

export async function createBackup({ revision, nextMaterialId, materials, generation }) {
  // 先固定快照文本和教材引用，读取图片时发生的编辑不进入本次备份。
  const snapshot = JSON.stringify({
    app: "PageLoop-Prototype",
    version: 1,
    pdfGroupingVersion: PDF_GROUPING_VERSION,
    exportedAt: new Date().toISOString(),
    sourceGeneration: generation,
    revision,
    nextMaterialId,
    materials,
  });
  const media = await packMedia(materials);
  const data = encoder.encode(
    Object.keys(media).length ? JSON.stringify({ ...JSON.parse(snapshot), media }) : snapshot,
  );
  if (data.length > maxBytes) {
    throw new Error("备份中的资料与图片不能超过 128 MiB。");
  }
  const archive = encodeZip(data, await checksum(data));
  const file = new File([archive], "PageLoop.zip", { type: "application/zip" });
  const verified = await readBackupFile(file);
  return {
    file,
    summary: buildSnapshotSummary(
      verified.materials,
      verified.revision,
      verified.exportedAt,
      data.length,
    ),
  };
}

async function readLocalArchive(archive) {
  if (
    archive.names.length !== 2 ||
    !archive.has("library.json") ||
    !archive.has("library.sha256")
  ) {
    throw new InvalidBackupArchive();
  }
  const data = await archive.bytes("library.json");
  if ((await archive.text("library.sha256")) !== decoder.decode(await checksum(data))) {
    throw new InvalidBackupArchive();
  }
  return data;
}

export async function readBackupFile(file, isCurrent = () => true) {
  const zip = /\.zip$/i.test(file.name);
  if (!zip && !/\.json$/i.test(file.name)) {
    throw new Error("请选择当前版本导出的 ZIP 备份或旧版 JSON 备份。");
  }
  if (!file.size || file.size > (zip ? 1024 * 1024 * 1024 : maxBytes)) {
    throw new Error("文件为空或超出备份大小限制，请选择其他备份。");
  }
  try {
    let data;
    if (zip) {
      const archive = await openArchive(file, isCurrent, { strict: true });
      if (archive.has("manifest.json")) {
        return { ...(await readDesktopBackup(archive, isCurrent)), fileName: file.name };
      }
      data = await readLocalArchive(archive);
    } else {
      data = new Uint8Array(await file.arrayBuffer());
    }
    const snapshot = await readSnapshot(data);
    const summary = buildSnapshotSummary(
      snapshot.materials,
      snapshot.revision,
      snapshot.exportedAt,
      data.length,
    );
    return { ...snapshot, ...summary, fileName: file.name };
  } catch (err) {
    if (
      err instanceof DOMException ||
      err instanceof TypeError ||
      err instanceof RangeError ||
      err instanceof SyntaxError
    ) {
      throw new Error(unreadableBackup);
    }
    throw err;
  }
}
