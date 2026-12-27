// 同名教材小节不能唯一定位时保留题库的章节。PDF 页码和页内标题可指向同一页。
export function groupQuestions({ format, sections, questions }, useAliases = true) {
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
    if (format !== "PDF") {
      return;
    }
    register(`第 ${index + 1} 页`, index);
    if (useAliases && section.aliases) {
      for (const alias of section.aliases) {
        register(alias, index);
      }
    }
    for (const line of section.paragraphs) {
      if (/^\d+(?:\.\d+)+\s+/.test(line)) {
        register(line.trim(), index);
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

export function hasAnswerDraft(record) {
  return (
    record?.retrying ||
    (record?.submitted === null && [record.draft].flat().some((part) => part?.trim()))
  );
}

// 切换教材页时，题序与页码一起更新，不能把上一页的滚动位置带到新页。
export function studyPosition(material, selectedSectionIndex, practice) {
  return {
    selectedSectionIndex,
    readingPosition:
      material.selectedSectionIndex === selectedSectionIndex ? material.readingPosition : null,
    practice,
  };
}

// 两代无版本号的存档可能完全相同。作答记录不能证明用户最后停在哪道题。
// 迁移只追加候选，不能改写存档里的题序。
function compatiblePractice({ practice, selectedSectionIndex }, previous, groups) {
  const next = { ...practice };
  for (const group of previous.ordered) {
    const selected = !practice.independent?.activeGroup && group.index === selectedSectionIndex;
    if (group.index === null || (!selected && !(group.pageKey in practice.pages))) {
      continue;
    }
    const saved = savedPage(practice, group);
    const original = group.questions[saved - 1];
    const target = groups.byNumber.get(original.number);
    const current = target.questions[saved - 1];
    if (target.index !== group.index || !current || current === original) {
      continue;
    }
    next.alternatePages ??= {};
    next.alternatePages[group.pageKey] = target.questions.indexOf(original) + 1;
  }
  return next;
}

export function remapPractice(material, previous, groups, fitsCurrent) {
  const { practice, selectedSectionIndex } = material;
  if (fitsCurrent) {
    return studyPosition(material, selectedSectionIndex, compatiblePractice(material, previous, groups));
  }
  const active = practice.independent?.activeGroup;
  const next = initialPractice(material, groups);
  const selected = previous.current(selectedSectionIndex, previous.byNumber.get(active));
  let index = selectedSectionIndex;
  const seen = new Set();
  for (const group of previous.ordered) {
    const question = group.questions[savedPage(practice, group) - 1];
    const target = groups.byNumber.get(question.number);
    // 多个旧组落在同一页时，优先保留当前题目。
    if (seen.has(target) && group !== selected) {
      continue;
    }
    seen.add(target);
    const owner = target.index === null ? next.independent : next;
    owner.pages[target.pageKey] = target.questions.indexOf(question) + 1;
    if (group === selected) {
      index = target.index ?? selectedSectionIndex;
      if (next.independent) {
        next.independent.activeGroup = target.index === null ? target.first : null;
      }
    }
  }
  return studyPosition(material, index, next);
}

export function activePractice(material, groups = groupQuestions(material)) {
  const practice = material.practice ?? initialPractice(material, groups);
  const independent = groups.byNumber.get(practice.independent?.activeGroup) ?? null;
  const group = groups.current(material.selectedSectionIndex, independent);
  const question = group ? group.questions[savedPage(practice, group) - 1] : null;
  const alternate = group && !independent && practice.alternatePages?.[group.pageKey];
  const candidate = alternate ? group.questions[alternate - 1] : null;
  // 未完成的作答只影响预览。两种位置都保留到用户明确选题或提交作答。
  function unfinished(item) {
    const record = material.answers[item.number];
    return hasAnswerDraft(record) || record?.result === "pending_eval";
  }
  if (candidate && unfinished(candidate) && !unfinished(question)) {
    return { independent, question: candidate, candidate: question };
  }
  return { independent, question, candidate };
}

function confirmPracticePage(practice, key) {
  if (!practice?.alternatePages?.[key]) {
    return practice;
  }
  const next = { ...practice, alternatePages: { ...practice.alternatePages } };
  delete next.alternatePages[key];
  if (!Object.keys(next.alternatePages).length) {
    delete next.alternatePages;
  }
  return next;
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
    return number != null && activeGroup === null
      ? confirmPracticePage(practice, group.pageKey)
      : practice;
  }
  if (activeGroup !== null) {
    const pages = { ...practice.independent.pages, [group.pageKey]: page };
    return { ...practice, independent: { activeGroup, pages } };
  }
  const next = { ...practice, pages: { ...practice.pages, [group.pageKey]: page } };
  if (practice.independent) {
    next.independent = { ...practice.independent, activeGroup: null };
  }
  return number == null ? next : confirmPracticePage(next, group.pageKey);
}
