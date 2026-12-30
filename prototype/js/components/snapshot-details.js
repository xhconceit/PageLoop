export function renderSnapshotDetails(summary) {
  const wrap = document.createElement("div");
  wrap.className = "snapshot-details";
  const line = document.createElement("p");
  const time = document.createElement("time");
  time.dateTime = summary.createdAt;
  time.textContent = new Date(summary.createdAt).toLocaleString("zh-CN");
  line.append(
    "快照时间 ",
    time,
    " · ",
    "来源版本 ",
    String(summary.sourceRevision),
    " · ",
    String(summary.materialCount),
    " 份资料 ·",
    " ",
    String(summary.objectCount),
    " 个独立文件 · 数据共 ",
    summary.totalBytes.toLocaleString("zh-CN"),
    " 字节",
  );
  wrap.append(line);
  if (summary.fileName) {
    wrap.append(Object.assign(document.createElement("p"), { textContent: summary.fileName }));
  }
  return wrap;
}
