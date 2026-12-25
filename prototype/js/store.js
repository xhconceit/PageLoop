const STORAGE_KEY = "pageloop-state-v2";
const KEY_PREFIX = "pageloop-";
const isPreviewMode = new URLSearchParams(window.location.search).get("preview") === "1";

function createSeedMaterials() {
  return [
    {
      id: "mat-routing",
      title: "路由选择入门",
      fileName: "路由选择入门.txt",
      format: "TXT",
      updatedAt: 1766640000000,
      selectedSectionIndex: 1,
      sections: [
        {
          id: "sec-r-1",
          title: "1.1 默认路由",
          paragraphs: [
            "路由器收到 IP 数据报后，会提取首部中的目的 IP 地址，并在本地转发表（路由表）中查找匹配的转发条目。",
            "当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。默认路由通常记为 0.0.0.0/0，用于将未知目的网络的流量统一送往上级网关。",
            "在校园网或企业边缘网络中，配置一条指向出口路由器的默认路由可以大幅缩减路由表规模，避免维护全球互联网的完整前缀条目。",
          ],
        },
        {
          id: "sec-r-2",
          title: "1.2 最长前缀匹配",
          paragraphs: [
            "采用无类别域间路由（CIDR）后，同一目的地址可能同时落入多条聚合路由与明细路由的地址空间之中。",
            "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。前缀长度越长，说明该路由条目指代的目的网络范围越精确。",
            "例如目的地址 192.168.12.5 同时匹配 192.168.0.0/16 与 192.168.12.0/24 时，路由器会选择 /24 这条更具体的路由，而不受路由表录入先后顺序的影响。",
          ],
        },
      ],
      quizFileName: "路由选择入门-混合题库.json",
      questions: [
        {
          number: 1,
          section: "1.1 默认路由",
          type: "single_choice",
          quote: "当目的地址没有匹配到更具体的路由时，路由器可以使用默认路由转发。",
          prompt: "路由器在什么情况下会使用默认路由转发数据包？",
          options: {
            A: "有更具体的匹配时",
            B: "没有更具体的匹配时",
            C: "路由表中有两条以上路由时",
            D: "每次收到新的数据包时",
          },
          answer: "B",
          explanation: "路由器先查找与目的地址匹配的具体路由。找不到更具体的匹配时，才会使用默认路由。",
        },
        {
          number: 2,
          section: "1.2 最长前缀匹配",
          type: "multiple_choice",
          quote: "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。",
          prompt: "一个目的地址同时匹配 /8、/16 和 /24 三条路由。下列说法哪些正确？",
          options: {
            A: "/24 的匹配前缀最长",
            B: "应优先选择覆盖地址最多的 /8",
            C: "如果删去 /24，应在余下两条路由中选择 /16",
            D: "应按路由表顺序选择第一条匹配项",
          },
          answer: ["A", "C"],
          explanation: "前缀越长，匹配的地址范围越小。三条路由中 /24 最具体，删去它后，/16 比 /8 更具体。",
        },
        {
          number: 3,
          section: "1.2 最长前缀匹配",
          type: "fill_blank",
          quote: "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。",
          prompt: "目的地址同时匹配 /16 和 /24 时，路由器按（1）原则优先选择（2）这条路由。",
          labels: ["匹配规则", "优先前缀"],
          answer: [["最长前缀匹配", "最长匹配"], "/24"],
          referenceAnswer: "最长前缀匹配；/24",
          explanation: "两条路由都匹配时，比较前缀长度。24 位比 16 位长，所以应选择 /24。",
        },
        {
          number: 4,
          section: "1.2 最长前缀匹配",
          type: "short_answer",
          quote: "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。",
          prompt: "如果目的地址既匹配默认路由，又匹配一条 /16 路由，应该选择哪条？为什么？",
          referenceAnswer: "应选择 /16。它的匹配前缀更长，默认路由只在找不到更具体的匹配时使用。",
        },
        {
          number: 5,
          section: "1.2 最长前缀匹配",
          type: "essay",
          quote: "当目的地址同时匹配多条路由时，路由器优先选择前缀最长的那一条。",
          prompt: "一台路由器有默认路由、/16 和 /24 三条路由。请分情况论述路由器如何选择转发路径，并解释为什么不能总是优先使用默认路由。",
          referenceAnswer:
            "1. 目的地址同时匹配 /16 和 /24 时，选择前缀更长的 /24。\n2. 目的地址匹配 /16 但不匹配 /24 时，选择 /16。\n3. 两条具体路由都不匹配时，才使用默认路由。若总是优先使用默认路由，就会忽略指向具体目的网络的转发路径。",
        },
      ],
      answers: {
        1: {
          submitted: "B",
          draft: "B",
          result: "correct",
          retrying: false,
          history: [{ value: "B", result: "correct", time: "昨天 21:14" }],
        },
        2: {
          submitted: ["A", "D"],
          draft: ["A", "D"],
          result: "wrong",
          retrying: false,
          history: [{ value: ["A", "D"], result: "wrong", time: "昨天 21:18" }],
        },
        4: {
          submitted: null,
          draft: "应该选择 /16，因为 16 位前缀比默认路由 0 位更具体。",
          result: null,
          retrying: false,
          history: [],
        },
      },
      highlights: [
        {
          id: "hl-1",
          sectionIndex: 1,
          quote: "路由器优先选择前缀最长的那一条",
          style: "highlight",
        },
      ],
      notes: [
        {
          id: "note-1",
          sectionIndex: 0,
          sectionTitle: "1.1 默认路由",
          quote: "默认路由通常记为 0.0.0.0/0，用于将未知目的网络的流量统一送往上级网关。",
          content: "0.0.0.0/0 的前缀长度为 0，因此任何具体路由都会优先于默认路由被命中。",
          updatedAt: "昨天 21:10",
        },
        {
          id: "note-2",
          sectionIndex: 1,
          sectionTitle: "1.2 最长前缀匹配",
          quote: "而不受路由表录入先后顺序的影响。",
          content: "容易和防火墙 ACL 规则混淆：ACL 通常自上而下首条命中，而路由转发严格按最长前缀匹配。",
          updatedAt: "昨天 21:20",
        },
      ],
    },
    {
      id: "mat-tcp",
      title: "计算机网络 · 传输层精要",
      fileName: "传输层精要.docx",
      format: "DOCX",
      updatedAt: 1766553600000,
      selectedSectionIndex: 0,
      sections: [
        {
          id: "sec-t-1",
          title: "3.1 TCP 三次握手与连接建立",
          paragraphs: [
            "TCP 是面向连接的可靠字节流协议。客户端发送 SYN 报文段并选择初始序号 seq = x，服务端回复 SYN+ACK 确认 x+1 并携带自身初始序号 y，最后客户端发送 ACK 确认 y+1。",
            "第三次握手的核心作用在于防止已失效的历史连接请求突然到达服务端，避免服务端错误分配资源并长期处于等待数据的状态。",
          ],
        },
        {
          id: "sec-t-2",
          title: "3.2 流量控制与滑动窗口",
          paragraphs: [
            "流量控制旨在匹配发送方与接收方的处理速率，防止接收缓存溢出。接收方通过在 TCP 首部的窗口字段通告当前可用接收窗口 rwnd。",
            "当接收窗口降为 0 时，发送方暂停发送常规数据，并启动持续计时器定期发送零窗口探测报文，避免后续窗口更新报文丢失造成死锁。",
          ],
        },
        {
          id: "sec-t-3",
          title: "3.3 拥塞控制与慢开始",
          paragraphs: [
            "拥塞控制着眼于全局网络承载能力，由发送方维护拥塞窗口 cwnd，实际发送窗口取 min(rwnd, cwnd)。",
            "慢开始阶段每经过一个往返时延 RTT，cwnd 近似翻倍增长；当达到慢开始门限 ssthresh 后进入拥塞避免阶段，改为线性加性增。",
          ],
        },
      ],
      quizFileName: "传输层精要-章节题库.json",
      questions: [
        {
          number: 1,
          section: "3.1 TCP 三次握手与连接建立",
          type: "single_choice",
          quote: "第三次握手的核心作用在于防止已失效的历史连接请求突然到达服务端",
          prompt: "TCP 建立连接采用三次握手而不是两次握手，主要目的是什么？",
          options: {
            A: "加密传输双方的数据载荷",
            B: "防止已失效的连接请求误触发服务端建立连接",
            C: "减少往返时延并提升吞吐量",
            D: "协商路由器之间的最长前缀规则",
          },
          answer: "B",
          explanation: "三次握手使服务端能够确认客户端确实收到了 SYN+ACK，从而过滤延迟到达的旧 SYN。",
        },
        {
          number: 2,
          section: "3.2 流量控制与滑动窗口",
          type: "fill_blank",
          quote: "接收方通过在 TCP 首部的窗口字段通告当前可用接收窗口 rwnd。",
          prompt: "TCP 流量控制依赖接收方通告的（1）字段，而拥塞控制由发送方维护（2）窗口。",
          labels: ["接收窗口", "拥塞窗口"],
          answer: [["rwnd", "接收窗口"], ["cwnd", "拥塞窗口"]],
          referenceAnswer: "rwnd；cwnd",
          explanation: "发送方允许发送的数据量受 min(rwnd, cwnd) 共同约束。",
        },
        {
          number: 3,
          section: "3.3 拥塞控制与慢开始",
          type: "short_answer",
          quote: "当达到慢开始门限 ssthresh 后进入拥塞避免阶段，改为线性加性增。",
          prompt: "请简述慢开始与拥塞避免阶段 cwnd 增长方式的区别。",
          referenceAnswer: "慢开始阶段每个 RTT 内 cwnd 按指数规律翻倍增长；达到 ssthresh 后进入拥塞避免阶段，每个 RTT 仅线性增加 1 个 MSS。",
        },
      ],
      answers: {
        1: {
          submitted: "B",
          draft: "B",
          result: "correct",
          retrying: false,
          history: [{ value: "B", result: "correct", time: "12月23日 19:40" }],
        },
      },
      highlights: [],
      notes: [
        {
          id: "note-tcp-1",
          sectionIndex: 1,
          sectionTitle: "3.2 流量控制与滑动窗口",
          quote: "并启动持续计时器定期发送零窗口探测报文",
          content: "零窗口探测报文仅携带 1 字节数据，用于打破双向等待死锁。",
          updatedAt: "12月23日 19:52",
        },
      ],
    },
    {
      id: "mat-vm",
      title: "操作系统导论 · 虚拟内存",
      fileName: "虚拟内存讲义.pdf",
      format: "PDF",
      updatedAt: 1766467200000,
      selectedSectionIndex: 2,
      sections: [
        {
          id: "sec-v-1",
          title: "第 1 页 · 分页与地址转换",
          paragraphs: [
            "分页机制将进程的虚拟地址空间划分为固定大小的页（Page），并将物理内存划分为同样大小的页帧（Page Frame）。",
            "虚拟地址由虚拟页号（VPN）和页内偏移（Offset）组成，操作系统通过页表将 VPN 映射到对应的物理页帧号（PFN）。",
          ],
        },
        {
          id: "sec-v-2",
          title: "第 2 页 · TLB 快表加速",
          paragraphs: [
            "若每次访存都要先访问内存中的页表，访存开销将成倍增加。地址转换旁路缓冲（TLB）作为 MMU 内部的高速缓存，保存近期常用的虚拟页到物理帧映射。",
            "TLB 的高命中率依赖于程序访问的时间局部性与空间局部性。",
          ],
        },
        {
          id: "sec-v-3",
          title: "第 3 页 · 页面置换与 LRU",
          paragraphs: [
            "当发生缺页中断且物理内存已满时，操作系统需选择牺牲页换出磁盘。最优置换（OPT）需预知未来访问序列，仅作为理论下界。",
            "最近最少使用（LRU）策略利用历史访问局部性近似最优效果，实际系统中常以时钟（Clock）算法低成本近似 LRU。",
          ],
        },
      ],
      quizFileName: "虚拟内存-自测题.json",
      questions: [
        {
          number: 1,
          section: "第 1 页 · 分页与地址转换",
          type: "single_choice",
          quote: "虚拟地址由虚拟页号（VPN）和页内偏移（Offset）组成",
          prompt: "在分页存储管理中，地址转换过程中保持不变的是哪一部分？",
          options: {
            A: "虚拟页号（VPN）",
            B: "页内偏移（Offset）",
            C: "物理页帧号（PFN）",
            D: "页表基址寄存器（PTBR）",
          },
          answer: "B",
          explanation: "页与页帧大小相同，因此页内偏移量在虚拟地址和物理地址中完全一致。",
        },
        {
          number: 2,
          section: "第 2 页 · TLB 快表加速",
          type: "single_choice",
          quote: "TLB 的高命中率依赖于程序访问的时间局部性与空间局部性。",
          prompt: "TLB 能够显著减少页表访存开销的根本前提是什么？",
          options: {
            A: "物理内存容量无限大",
            B: "程序访存具有时间和空间局部性",
            C: "所有进程共享同一张页表",
            D: "页大小被设为 1 字节",
          },
          answer: "B",
          explanation: "程序在短时间内集中访问相邻页，使少量 TLB 表项即可覆盖绝大多数地址转换。",
        },
      ],
      answers: {
        1: {
          submitted: "B",
          draft: "B",
          result: "correct",
          retrying: false,
          history: [{ value: "B", result: "correct", time: "12月21日 16:05" }],
        },
        2: {
          submitted: "B",
          draft: "B",
          result: "correct",
          retrying: false,
          history: [{ value: "B", result: "correct", time: "12月21日 16:10" }],
        },
      },
      highlights: [],
      notes: [],
    },
  ];
}

function createDefaultState() {
  return {
    version: 2,
    materials: [],
    selectedMaterialId: null,
    readingFontSize: "md",
    libraryFilter: "all",
    librarySort: "recent",
    libraryQuery: "",
    simulatedError: false,
    lastSavedAt: "已自动保存",
    storageError: null,
  };
}

function validateLoadedState(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.materials)) {
    return null;
  }
  const validMaterials = raw.materials.filter(
    (m) =>
      m &&
      typeof m.id === "string" &&
      typeof m.title === "string" &&
      Array.isArray(m.sections) &&
      m.sections.length > 0 &&
      Array.isArray(m.questions) &&
      Array.isArray(m.notes),
  );
  const validFilter = ["all", "needs_practice", "mastered", "no_quiz"].includes(raw.libraryFilter)
    ? raw.libraryFilter
    : "all";
  const validSort = ["recent", "name", "mastery"].includes(raw.librarySort)
    ? raw.librarySort
    : "recent";
  const validFont = ["sm", "md", "lg"].includes(raw.readingFontSize) ? raw.readingFontSize : "md";
  const selectedExists = validMaterials.some((m) => m.id === raw.selectedMaterialId);

  return {
    version: 2,
    materials: validMaterials,
    selectedMaterialId: selectedExists ? raw.selectedMaterialId : validMaterials[0]?.id || null,
    readingFontSize: validFont,
    libraryFilter: validFilter,
    librarySort: validSort,
    libraryQuery: typeof raw.libraryQuery === "string" ? raw.libraryQuery : "",
    simulatedError: false,
    lastSavedAt: "已自动保存",
    storageError: null,
  };
}

function loadInitialState() {
  if (isPreviewMode) {
    return createDefaultState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createDefaultState();
    }
    const parsed = JSON.parse(raw);
    return validateLoadedState(parsed) || createDefaultState();
  } catch {
    return createDefaultState();
  }
}

let state = loadInitialState();
const listeners = new Set();
let saveTimer = null;

function notify() {
  for (const listener of listeners) {
    listener(state);
  }
}

function persistNow() {
  if (isPreviewMode) {
    return true;
  }
  const payload = {
    version: state.version,
    materials: state.materials,
    selectedMaterialId: state.selectedMaterialId,
    readingFontSize: state.readingFontSize,
    libraryFilter: state.libraryFilter,
    librarySort: state.librarySort,
    libraryQuery: state.libraryQuery,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    if (state.storageError) {
      state = { ...state, storageError: null, lastSavedAt: "已自动保存" };
      notify();
    }
    return true;
  } catch {
    state = {
      ...state,
      storageError: "本地存储空间不足或处于受限模式，当前改动仅保留在内存中。",
      lastSavedAt: "保存未完成",
    };
    notify();
    return false;
  }
}

function schedulePersist() {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
  }
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    persistNow();
  }, 180);
}

window.addEventListener("pagehide", () => {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  persistNow();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    persistNow();
  }
});

function formatNowLabel() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `今天 ${hh}:${mm}`;
}

function updateState(updater, options = { persist: true }) {
  state = updater(state);
  if (options.persist) {
    state = { ...state, lastSavedAt: "已自动保存" };
    schedulePersist();
  }
  notify();
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function retryPersist() {
  return persistNow();
}

export function getMaterialById(id) {
  return state.materials.find((m) => m.id === id) || null;
}

export function getPracticeSummary(material) {
  const total = material.questions.length;
  let completed = 0;
  let mastered = 0;
  let mistakes = 0;
  let hasDraft = false;

  for (const q of material.questions) {
    const rec = material.answers[q.number];
    if (!rec) {
      continue;
    }
    if (rec.submitted !== null && rec.submitted !== undefined) {
      completed += 1;
      if (rec.result === "correct") {
        mastered += 1;
      } else if (rec.result === "wrong") {
        mistakes += 1;
      }
    }
    if (rec.retrying || (rec.submitted === null && hasNonEmptyDraft(rec.draft))) {
      hasDraft = true;
    }
  }

  const ratio = total > 0 ? Math.round((mastered / total) * 100) : 0;
  const finished = total > 0 && mastered === total && !hasDraft;
  return { total, completed, mastered, mistakes, hasDraft, ratio, finished };
}

function hasNonEmptyDraft(draft) {
  if (typeof draft === "string") {
    return draft.trim().length > 0;
  }
  if (Array.isArray(draft)) {
    return draft.some((item) => typeof item === "string" && item.trim().length > 0);
  }
  return false;
}

export function getFilteredMaterials() {
  const query = state.libraryQuery.trim().toLowerCase();
  const list = state.materials.filter((m) => {
    if (query) {
      const hay = `${m.title} ${m.fileName} ${m.quizFileName || ""}`.toLowerCase();
      if (!hay.includes(query)) {
        return false;
      }
    }
    const summary = getPracticeSummary(m);
    if (state.libraryFilter === "mastered") {
      return summary.finished;
    }
    if (state.libraryFilter === "needs_practice") {
      return summary.total > 0 && !summary.finished;
    }
    if (state.libraryFilter === "no_quiz") {
      return summary.total === 0;
    }
    return true;
  });

  const sorted = [...list];
  if (state.librarySort === "name") {
    sorted.sort((a, b) => a.title.localeCompare(b.title, "zh-Hans-CN"));
  } else if (state.librarySort === "mastery") {
    sorted.sort((a, b) => getPracticeSummary(b).ratio - getPracticeSummary(a).ratio);
  } else {
    sorted.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  return sorted;
}

export function setLibraryControls(patch) {
  updateState((prev) => ({ ...prev, ...patch }));
}

export function selectMaterial(id) {
  updateState((prev) => ({ ...prev, selectedMaterialId: id }));
}

export function touchMaterial(id) {
  updateState((prev) => ({
    ...prev,
    selectedMaterialId: id,
    materials: prev.materials.map((m) => (m.id === id ? { ...m, updatedAt: Date.now() } : m)),
  }));
}

export function setReadingFontSize(size) {
  if (!["sm", "md", "lg"].includes(size)) {
    return;
  }
  updateState((prev) => ({ ...prev, readingFontSize: size }));
}

export function setSectionIndex(materialId, index) {
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId) {
        return m;
      }
      const clamped = Math.max(0, Math.min(index, m.sections.length - 1));
      return { ...m, selectedSectionIndex: clamped, updatedAt: Date.now() };
    }),
  }));
}

export function addAnnotation(materialId, sectionIndex, quote, style) {
  const cleanQuote = quote.trim();
  if (!cleanQuote) {
    return false;
  }
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId) {
        return m;
      }
      const existsIndex = m.highlights.findIndex(
        (h) => h.sectionIndex === sectionIndex && h.quote === cleanQuote && h.style === style,
      );
      if (existsIndex >= 0) {
        const nextHighlights = m.highlights.filter((_, idx) => idx !== existsIndex);
        return { ...m, highlights: nextHighlights };
      }
      const nextHighlights = [
        ...m.highlights.filter((h) => !(h.sectionIndex === sectionIndex && h.quote === cleanQuote)),
        {
          id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sectionIndex,
          quote: cleanQuote,
          style,
        },
      ];
      return { ...m, highlights: nextHighlights };
    }),
  }));
  return true;
}

export function saveNote(materialId, noteData) {
  const content = noteData.content.trim();
  if (!content) {
    return null;
  }
  const noteId = noteData.id || `note-${Date.now()}`;
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId) {
        return m;
      }
      const sectionTitle = m.sections[noteData.sectionIndex]?.title || m.sections[0].title;
      const existing = m.notes.find((n) => n.id === noteId);
      const nextNote = {
        id: noteId,
        sectionIndex: noteData.sectionIndex,
        sectionTitle,
        quote: (noteData.quote || "").trim(),
        content,
        updatedAt: formatNowLabel(),
      };
      const notes = existing
        ? m.notes.map((n) => (n.id === noteId ? nextNote : n))
        : [nextNote, ...m.notes];
      return { ...m, notes, updatedAt: Date.now() };
    }),
  }));
  return noteId;
}

export function deleteNote(materialId, noteId) {
  const mat = getMaterialById(materialId);
  const target = mat?.notes.find((n) => n.id === noteId) || null;
  if (!target) {
    return null;
  }
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) =>
      m.id === materialId ? { ...m, notes: m.notes.filter((n) => n.id !== noteId) } : m,
    ),
  }));
  return target;
}

export function restoreNote(materialId, note) {
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId || m.notes.some((n) => n.id === note.id)) {
        return m;
      }
      return { ...m, notes: [note, ...m.notes] };
    }),
  }));
}

export function updateDraft(materialId, questionNumber, draft) {
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId) {
        return m;
      }
      const current = m.answers[questionNumber] || {
        submitted: null,
        draft: null,
        result: null,
        retrying: false,
        history: [],
      };
      return {
        ...m,
        answers: {
          ...m.answers,
          [questionNumber]: { ...current, draft },
        },
      };
    }),
  }));
}

export function gradeObjectiveAnswer(question, value) {
  if (question.type === "single_choice") {
    return { correct: value === question.answer, blankResults: null };
  }
  if (question.type === "multiple_choice") {
    const expected = [...(question.answer || [])].sort();
    const actual = [...(Array.isArray(value) ? value : [])].sort();
    const correct =
      expected.length === actual.length && expected.every((v, idx) => v === actual[idx]);
    return { correct, blankResults: null };
  }
  if (question.type === "fill_blank") {
    const inputs = Array.isArray(value) ? value : [];
    const blankResults = (question.answer || []).map((expected, idx) => {
      const actual = String(inputs[idx] || "").trim().toLowerCase();
      if (Array.isArray(expected)) {
        return expected.some((candidate) => candidate.trim().toLowerCase() === actual);
      }
      return String(expected).trim().toLowerCase() === actual;
    });
    return { correct: blankResults.length > 0 && blankResults.every(Boolean), blankResults };
  }
  return { correct: null, blankResults: null };
}

export function submitQuestion(materialId, questionNumber, value) {
  const mat = getMaterialById(materialId);
  const question = mat?.questions.find((q) => q.number === questionNumber);
  if (!question) {
    return null;
  }

  let result = "pending_eval";
  let blankResults = null;
  if (["single_choice", "multiple_choice", "fill_blank"].includes(question.type)) {
    const graded = gradeObjectiveAnswer(question, value);
    result = graded.correct ? "correct" : "wrong";
    blankResults = graded.blankResults;
  }

  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId) {
        return m;
      }
      const existing = m.answers[questionNumber] || {
        submitted: null,
        draft: null,
        result: null,
        retrying: false,
        history: [],
      };
      const nextHistory =
        result === "pending_eval"
          ? existing.history
          : [{ value, result, time: formatNowLabel() }, ...existing.history].slice(0, 8);
      return {
        ...m,
        updatedAt: Date.now(),
        answers: {
          ...m.answers,
          [questionNumber]: {
            ...existing,
            submitted: value,
            draft: value,
            result,
            blankResults,
            retrying: false,
            history: nextHistory,
          },
        },
      };
    }),
  }));

  return { result, blankResults };
}

export function selfEvaluateQuestion(materialId, questionNumber, result) {
  if (!["correct", "wrong"].includes(result)) {
    return;
  }
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId) {
        return m;
      }
      const existing = m.answers[questionNumber];
      if (!existing) {
        return m;
      }
      const nextHistory = [
        { value: existing.submitted, result, time: formatNowLabel() },
        ...existing.history,
      ].slice(0, 8);
      return {
        ...m,
        updatedAt: Date.now(),
        answers: {
          ...m.answers,
          [questionNumber]: {
            ...existing,
            result,
            retrying: false,
            history: nextHistory,
          },
        },
      };
    }),
  }));
}

export function startRetryQuestion(materialId, questionNumber) {
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId) {
        return m;
      }
      const existing = m.answers[questionNumber];
      if (!existing) {
        return m;
      }
      return {
        ...m,
        answers: {
          ...m.answers,
          [questionNumber]: { ...existing, retrying: true },
        },
      };
    }),
  }));
}

export function cancelRetryQuestion(materialId, questionNumber) {
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) => {
      if (m.id !== materialId) {
        return m;
      }
      const existing = m.answers[questionNumber];
      if (!existing) {
        return m;
      }
      return {
        ...m,
        answers: {
          ...m.answers,
          [questionNumber]: { ...existing, draft: existing.submitted, retrying: false },
        },
      };
    }),
  }));
}

export function parseTextbookText(rawText, fallbackTitle) {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return null;
  }
  const headingPattern = /^(\d+(\.\d+)*\s+.+|第\s*\d+\s*[章节页].*)$/;
  const sections = [];
  let title = fallbackTitle;
  let current = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (i === 0 && !headingPattern.test(line) && line.length <= 40) {
      title = fallbackTitle || line;
      continue;
    }
    if (headingPattern.test(line)) {
      current = { id: `sec-${sections.length + 1}`, title: line, paragraphs: [] };
      sections.push(current);
    } else {
      if (!current) {
        current = { id: "sec-1", title: "1.1 正文节选", paragraphs: [] };
        sections.push(current);
      }
      current.paragraphs.push(line);
    }
  }

  const validSections = sections.filter((s) => s.paragraphs.length > 0);
  if (validSections.length === 0) {
    return {
      title: title || "未命名教材",
      sections: [{ id: "sec-1", title: "1.1 教材正文", paragraphs: lines }],
    };
  }
  return { title: title || "未命名教材", sections: validSections };
}

export function parseQuizJson(rawJson) {
  if (!rawJson || !rawJson.trim()) {
    return { questions: [], error: null };
  }
  try {
    const parsed = JSON.parse(rawJson);
    const list = Array.isArray(parsed) ? parsed : parsed?.questions;
    if (!Array.isArray(list) || list.length === 0) {
      return { questions: [], error: "题库 JSON 需包含非空的 questions 数组。" };
    }
    const questions = list.map((item, idx) => {
      if (!item || typeof item.prompt !== "string" || !item.prompt.trim()) {
        throw new Error(`第 ${idx + 1} 题缺少题干（prompt）。`);
      }
      const type = item.type || "short_answer";
      return {
        number: idx + 1,
        section: typeof item.section === "string" && item.section.trim() ? item.section.trim() : "独立练习",
        type,
        quote: typeof item.quote === "string" ? item.quote.trim() : "",
        prompt: item.prompt.trim(),
        options: item.options || null,
        labels: item.labels || null,
        answer: item.answer ?? null,
        referenceAnswer: item.referenceAnswer || "",
        explanation: item.explanation || "",
      };
    });
    return { questions, error: null };
  } catch (err) {
    return { questions: [], error: err instanceof Error ? err.message : "题库 JSON 格式无效。" };
  }
}

export function importMaterial({ title, fileName, format, rawText, quizFileName, rawQuizJson }) {
  const parsedBook = parseTextbookText(rawText, title.trim());
  if (!parsedBook) {
    return { error: "教材正文不能为空。" };
  }
  const parsedQuiz = parseQuizJson(rawQuizJson);
  if (parsedQuiz.error) {
    return { error: parsedQuiz.error };
  }
  const id = `mat-${Date.now()}`;
  const material = {
    id,
    title: title.trim() || parsedBook.title,
    fileName: fileName || `${title.trim() || parsedBook.title}.txt`,
    format: format || "TXT",
    updatedAt: Date.now(),
    selectedSectionIndex: 0,
    sections: parsedBook.sections,
    quizFileName: parsedQuiz.questions.length ? quizFileName || "配套题库.json" : null,
    questions: parsedQuiz.questions,
    answers: {},
    highlights: [],
    notes: [],
  };

  updateState((prev) => ({
    ...prev,
    materials: [material, ...prev.materials],
    selectedMaterialId: id,
    libraryFilter: "all",
    libraryQuery: "",
    simulatedError: false,
  }));

  return { material, error: null };
}

export function removeMaterial(materialId) {
  updateState((prev) => {
    const remaining = prev.materials.filter((m) => m.id !== materialId);
    const nextSelected =
      prev.selectedMaterialId === materialId ? remaining[0]?.id || null : prev.selectedMaterialId;
    return {
      ...prev,
      materials: remaining,
      selectedMaterialId: nextSelected,
    };
  });
}

export function replaceQuiz(materialId, { quizFileName, rawQuizJson }) {
  const parsed = parseQuizJson(rawQuizJson);
  if (parsed.error) {
    return { error: parsed.error };
  }
  updateState((prev) => ({
    ...prev,
    materials: prev.materials.map((m) =>
      m.id === materialId
        ? {
            ...m,
            quizFileName: quizFileName || "配套题库.json",
            questions: parsed.questions,
            answers: {},
            updatedAt: Date.now(),
          }
        : m,
    ),
  }));
  return { count: parsed.questions.length, error: null };
}

export function setSimulatedError(flag) {
  updateState((prev) => ({ ...prev, simulatedError: Boolean(flag) }), { persist: false });
}

export function loadSeedDemoData() {
  const seeds = createSeedMaterials();
  updateState((prev) => ({
    ...prev,
    materials: seeds,
    selectedMaterialId: seeds[0].id,
    libraryFilter: "all",
    libraryQuery: "",
    simulatedError: false,
  }));
}

export function setEmptyDemoState() {
  updateState((prev) => ({
    ...prev,
    materials: [],
    selectedMaterialId: null,
    simulatedError: false,
  }));
}

export function resetDemoData() {
  if (!isPreviewMode) {
    try {
      const keysToRemove = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(KEY_PREFIX)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // 忽略存储受限异常
    }
  }
  state = createDefaultState();
  persistNow();
  notify();
}
