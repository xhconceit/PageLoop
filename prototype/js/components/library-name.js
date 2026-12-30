// 同一系列可能同时按年份、分册、卷号区分。只保护组内有变化的部分，
// 其余文字仍按原顺序排列，让浏览器优先省略共有内容。
const identifier = /[（(][^（）()]{1,8}[）)]|第[一二三四五六七八九十\d]{1,4}[套册版卷章]|#\d+|\d{4}年?|[上中下a-z][册卷]/giu;

function range(match) {
  return { start: match.index, end: match.index + match[0].length };
}

function distinguishingParts(label, peers, suffix) {
  const fields = Array.from(label.matchAll(identifier), range);
  const prefix = fields.length ? label.slice(0, fields[0].start) : "";
  const pattern = label.replace(identifier, "\0");
  const different = new Set();
  let common = 0;
  for (const other of peers) {
    if (other === label) {
      continue;
    }
    if (fields.length && other.startsWith(prefix) && other.replace(identifier, "\0") === pattern) {
      const values = other.match(identifier);
      fields.forEach((field, i) => {
        if (label.slice(field.start, field.end) !== values[i]) {
          different.add(field);
        }
      });
    } else if (other.endsWith(suffix[0])) {
      let index = 0;
      while (index < suffix.index && label[index] === other[index]) {
        index++;
      }
      common = Math.max(common, index);
    }
  }
  if (different.size) {
    return fields.filter((field) => different.has(field));
  }
  // 没有编号的相似名称仍要露出第一个不同的字。
  if (common) {
    const field = fields.find(({ start, end }) => start <= common && end > common);
    if (field) {
      return [field];
    }
    for (const char of label.matchAll(/./gu)) {
      const part = range(char);
      if (part.end > common) {
        return [part];
      }
    }
  }
  return [range(suffix)];
}

function span(kind, text) {
  const node = document.createElement("span");
  node.className = `library-name__${kind}`;
  node.textContent = text;
  return node;
}

export function nameParts(label, peers = [], { result = false, hideExtension = false } = {}) {
  const visible = hideExtension ? label.replace(/\.json$/i, "") || label : label;
  const suffix =
    label.match(/(?:[（(][^（）()]{1,8}[）)]|第[一二三四五六七八九十\d]{1,4}[套册版卷])(?:\.json)?$/iu) ??
    label.match(/.{1,5}(?:\.json)?$/iu);
  if (!suffix?.index) {
    return [visible];
  }

  const nodes = [];
  let offset = 0;
  for (const { start, end } of distinguishingParts(label, peers, suffix)) {
    if (start > offset) {
      nodes.push(span(offset ? "gap" : "start", visible.slice(offset, start)));
    }
    nodes.push(span("end", visible.slice(start, end)));
    offset = end;
  }
  const after = visible.slice(offset);
  if (after && result) {
    // 搜索结果的区别信息放在一起，共同的后缀可换到第二行。
    const lead = span("lead", "");
    lead.append(...nodes);
    return [lead, span("tail", after)];
  }
  if (after) {
    nodes.push(span("tail", after));
  }
  return nodes;
}
