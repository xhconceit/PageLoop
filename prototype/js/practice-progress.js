// 同名教材小节不能唯一定位时保留题库的章节。PDF 页码和页内标题可指向同一页。
export function groupQuestions({ format, sections, questions }) {
  const positions = new Map();
  function register(title, index) {
    if (positions.has(title) && positions.get(title) !== index) {
      positions.set(title, null);
    } else {
      positions.set(title, index);
    }
  }
  sections.forEach((section, index) => {
    register(section.title, index);
    if (format === "PDF") {
      register(`第 ${index + 1} 页`, index);
      for (const line of section.paragraphs) {
        if (/^\d+(?:\.\d+)+\s+/.test(line)) {
          register(line.trim(), index);
        }
      }
    }
  });
  // 早期内置教材没有行号，沿用其章节序号。PDF 始终按页码索引。
  const useLines =
    format !== "PDF" && sections.every((s, i) => s.lineNumber > (sections[i - 1]?.lineNumber ?? 0));
  const groups = new Map();
  const byNumber = new Map();

  for (const question of questions) {
    const index = positions.get(question.section) ?? null;
    const key = index ?? question.section;
    if (!groups.has(key)) {
      const group = {
        index,
        title: sections[index]?.title ?? question.section,
        first: question.number,
        pageKey:
          index === null ? question.number : useLines ? sections[index].lineNumber : index + 1,
        questions: [],
      };
      groups.set(key, group);
    }
    const group = groups.get(key);
    group.questions.push(question);
    byNumber.set(question.number, group);
  }
  const ordered = [...groups.values()].sort(
    (a, b) => (a.index ?? sections.length) - (b.index ?? sections.length),
  );
  function current(index, independent) {
    return independent ?? ordered.find((group) => group.index === index);
  }
  function adjacent(index, independent) {
    if (independent) {
      const i = ordered.indexOf(independent);
      return { previous: ordered[i - 1], next: ordered[i + 1] };
    }
    return {
      previous: ordered.findLast((item) => item.index !== null && item.index < index),
      next: ordered.find((item) => item.index === null || item.index > index),
    };
  }
  return { ordered, byNumber, current, adjacent, positions };
}

// 仅首次导入（包括旧库缺省位置）和更换题库时按当前教材小节挑选起点。
export function initialPractice(material, groups = groupQuestions(material)) {
  const first = groups.ordered.find((group) => group.index === null);
  if (!first) {
    return { pages: {} };
  }
  const activeGroup = groups.current(material.selectedSectionIndex) ? null : first.first;
  return { pages: {}, independent: { activeGroup, pages: {} } };
}

function savedPage(practice, group) {
  const owner = group.index === null ? practice.independent : practice;
  return owner.pages[group.pageKey] ?? 1;
}

export function activePractice(material, groups = groupQuestions(material)) {
  const practice = material.practice ?? initialPractice(material, groups);
  const independent = groups.byNumber.get(practice.independent?.activeGroup) ?? null;
  const group = groups.current(material.selectedSectionIndex, independent);
  const question = group ? group.questions[savedPage(practice, group) - 1] : null;
  return { independent, question };
}

// 选章节沿用该组上次题序，跳到某道题则把原题号换算为组内题序。
export function selectPractice(practice, group, number) {
  const previous = savedPage(practice, group);
  const page =
    number == null ? previous : group.questions.findIndex((q) => q.number === number) + 1;
  if (!page) {
    return null;
  }
  const activeGroup = group.index === null ? group.first : null;
  if (page === previous && activeGroup === (practice.independent?.activeGroup ?? null)) {
    return practice;
  }
  if (activeGroup !== null) {
    const pages = { ...practice.independent.pages, [group.pageKey]: page };
    return { ...practice, independent: { activeGroup, pages } };
  }
  const next = { pages: { ...practice.pages, [group.pageKey]: page } };
  if (practice.independent) {
    next.independent = { ...practice.independent, activeGroup: null };
  }
  return next;
}
