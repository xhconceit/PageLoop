import { validateLibrary } from "./library-data.js";
import { parseCheckedJson } from "./quiz.js";

export class InvalidBackupArchive extends Error {
  constructor() {
    super("无法校验全部资料、原件和学习记录。请检查备份是否完整，或选择其他备份。");
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const unreadableBackup = "无法读取这份备份。请重新选择有效的 JSON 或 ZIP 备份。";
const maxBytes = 8 * 1024 * 1024;
const filename = encoder.encode("library.json");
const checksumName = encoder.encode("library.sha256");

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function checksum(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return encoder.encode(new Uint8Array(digest).toHex());
}

// 原型采用固定的 ZIP32 STORE 结构。只读两份已知条目，无压缩、扩展字段或目录。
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

async function decodeZip(archive) {
  if (archive.length < 30) {
    throw new InvalidBackupArchive();
  }
  const length = new DataView(archive.buffer).getUint32(18, true);
  const start = 30 + filename.length;
  if (!length || length > maxBytes || start + length > archive.length) {
    throw new Error("备份中的资料清单长度无效，请选择其他备份。");
  }
  const data = archive.subarray(start, start + length);
  // 仅接受本原型写出的固定布局。按实测清单重新生成目录、文件名、长度、CRC 和摘要后逐字节核对。
  const expected = encodeZip(data, await checksum(data));
  if (expected.length !== archive.length || !expected.every((byte, i) => archive[i] === byte)) {
    throw new Error("备份与当前版本不兼容或已损坏，请选择当前版本导出的 ZIP 文件。");
  }
  return data;
}

function readSnapshot(data) {
  if (data.length > maxBytes) {
    throw new Error("备份中的资料清单不能超过 8 MiB。");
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
          "exportedAt",
          "sourceGeneration",
          "revision",
          "nextMaterialId",
          "materials",
        ].includes(key),
    )
  ) {
    throw new Error("请选择与当前版本兼容的备份文件（格式版本 1）。");
  }
  validateLibrary(snapshot);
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
    if (material.questions.length) {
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
  // 在首次 await 之前固定全部内容，之后编辑不影响预览和下载。
  const data = encoder.encode(
    JSON.stringify({
      app: "PageLoop-Prototype",
      version: 1,
      exportedAt: new Date().toISOString(),
      sourceGeneration: generation,
      revision,
      nextMaterialId,
      materials,
    }),
  );
  if (data.length > maxBytes) {
    throw new Error("备份中的资料清单不能超过 8 MiB。");
  }
  const archive = encodeZip(data, await checksum(data));
  const verified = readSnapshot(await decodeZip(archive));
  return {
    file: new Blob([archive], { type: "application/zip" }),
    summary: buildSnapshotSummary(
      verified.materials,
      verified.revision,
      verified.exportedAt,
      data.length,
    ),
  };
}

export async function readBackupFile(file) {
  const zip = /\.zip$/i.test(file.name);
  if (!zip && !/\.json$/i.test(file.name)) {
    throw new Error("请选择当前版本导出的 ZIP 备份或旧版 JSON 备份。");
  }
  if (!file.size || file.size > maxBytes + 1024) {
    throw new Error("文件为空或超出备份大小限制，请选择其他备份。");
  }
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new Error(unreadableBackup);
  }
  const data = zip ? await decodeZip(bytes) : bytes;
  const snapshot = readSnapshot(data);
  const summary = buildSnapshotSummary(
    snapshot.materials,
    snapshot.revision,
    snapshot.exportedAt,
    data.length,
  );
  return { ...snapshot, ...summary, fileName: file.name };
}
