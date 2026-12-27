// 顺序处理重型条目，避免同时解码整本书或整份备份的图片。
export async function sequential(items, visit) {
  const iterator = items[Symbol.iterator]();
  async function next() {
    const item = iterator.next();
    if (!item.done) {
      await visit(item.value);
      return next();
    }
  }
  await next();
}
