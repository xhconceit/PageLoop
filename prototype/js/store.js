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
          blankResults: null,
          lockedBlanks: null,
          history: [{ round: 1, value: "B", result: "correct", time: "昨天 21:14" }],
        },
        2: {
          submitted: ["A", "D"],
          draft: ["A", "D"],
          result: "wrong",
          retrying: false,
          blankResults: null,
          lockedBlanks: null,
          history: [{ round: 1, value: ["A", "D"], result: "wrong", time: "昨天 21:18" }],
        },
        4: {
          submitted: null,
          draft: "应该选择 /16，因为 16 位前缀比默认路由 0 位更具体。",
          result: null,
          retrying: false,
          blankResults: null,
          lockedBlanks: null,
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
          area: null,
          updatedAt: "昨天 21:10",
        },
        {
          id: "note-2",
          sectionIndex: 1,
          sectionTitle: "1.2 最长前缀匹配",
          quote: "而不受路由表录入先后顺序的影响。",
          content: "容易和防火墙 ACL 规则混淆：ACL 通常自上而下首条命中，而路由转发严格按最长前缀匹配。",
          area: null,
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
          blankResults: null,
          lockedBlanks: null,
          history: [{ round: 1, value: "B", result: "correct", time: "12月23日 19:40" }],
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
          area: null,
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
          blankResults: null,
          lockedBlanks: null,
          history: [{ round: 1, value: "B", result: "correct", time: "12月21日 16:05" }],
        },
        2: {
          submitted: "B",
          draft: "B",
          result: "correct",
          retrying: false,
          blankResults: null,
          lockedBlanks: null,
          history: [{ round: 1, value: "B", result: "correct", time: "12月21日 16:10" }],
        },
      },
      highlights: [],
      notes: [],
    },
  ];
}

function createInitialPreviousGenerations() {
  const seeds = createSeedMaterials();
  return [
    {
      generation: "gen-20261224-r18",
      revision: 18,
      materialCount: 2,
      nextMaterialId: 3,
      objectCount: 4,
      totalBytes: 248320,
      createdAt: "2026-12-24T20:15:00.000Z",
      materials: seeds.slice(0, 2),
    },
    {
      generation: "gen-20261220-r09",
      revision: 9,
      materialCount: 1,
      nextMaterialId: 2,
      objectCount: 2,
      totalBytes: 96410,
      createdAt: "2026-12-20T14:30:00.000Z",
      materials: seeds.slice(0, 1),
    },
  ];
}

function createDefaultState() {
  return {
    version: 2,
    revision: 24,
    nextMaterialId: 4,
    generation: "gen-20261226-r24",
    materials: [],
    selectedMaterialId: null,
    readingFontSize: "md",
    pdfMode: "original",
    pdfZoom: "100%",
    pdfEffect: "slide",
    pdfNight: false,
    libraryFilter: "all",
    librarySort: "recent",
    librarySortDir: -1,
    libraryQuery: "",
    simulatedError: false,
    recoveredBanner: null,
    lastSavedAt: "已自动保存",
    storageError: null,
    // 会话级内存态（不写入 localStorage）
    noteDrafts: {},
    backupState: { phase: "idle", summary: null, message: "" },
    previousGenerations: createInitialPreviousGenerations(),
    availableBytes: 42819485696,
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sanitizeMaterial(raw) {
  if (!isPlainObject(raw) || typeof raw.id !== "string" || typeof raw.title !== "string") {
    return null;
  }
  if (!Array.isArray(raw.sections) || raw.sections.length === 0) {
    return null;
  }
  const sections = raw.sections.filter(
    (s) => isPlainObject(s) && typeof s.title === "string" && Array.isArray(s.paragraphs),
  );
  if (sections.length === 0) {
    return null;
  }
  const rawIdx = typeof raw.selectedSectionIndex === "number" && Number.isFinite(raw.selectedSectionIndex)
    ? Math.trunc(raw.selectedSectionIndex)
    : 0;
  const selectedSectionIndex = Math.max(0, Math.min(rawIdx, sections.length - 1));
  const questions = Array.isArray(raw.questions)
    ? raw.questions.filter((q) => isPlainObject(q) && typeof q.prompt === "string")
    : [];
  const answers = isPlainObject(raw.answers) ? raw.answers : {};
  const highlights = Array.isArray(raw.highlights)
    ? raw.highlights.filter(
        (h) =>
          isPlainObject(h) &&
          typeof h.id === "string" &&
          typeof h.quote === "string" &&
          (h.style === "highlight" || h.style === "underline"),
      )
    : [];
  const notes = Array.isArray(raw.notes)
    ? raw.notes
        .filter(
          (n) =>
            isPlainObject(n) &&
            typeof n.id === "string" &&
            typeof n.content === "string",
        )
        .map((n) => ({
          ...n,
          sectionIndex: Math.max(
            0,
            Math.min(
              typeof n.sectionIndex === "number" && Number.isFinite(n.sectionIndex)
                ? Math.trunc(n.sectionIndex)
                : 0,
              sections.length - 1,
            ),
          ),
          sectionTitle: typeof n.sectionTitle === "string" ? n.sectionTitle : sections[0].title,
          quote: typeof n.quote === "string" ? n.quote : "",
          area: isPlainObject(n.area) ? n.area : null,
          updatedAt: typeof n.updatedAt === "string" ? n.updatedAt : "",
        }))
    : [];

  return {
    id: raw.id,
    title: raw.title,
    fileName: typeof raw.fileName === "string" ? raw.fileName : `${raw.title}.txt`,
    format: typeof raw.format === "string" ? raw.format : "TXT",
    updatedAt: typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    selectedSectionIndex,
    sections,
    quizFileName: typeof raw.quizFileName === "string" ? raw.quizFileName : null,
    questions,
    answers,
    highlights,
    notes,
  };
}

function validateLoadedState(raw) {
  if (!isPlainObject(raw) || !Array.isArray(raw.materials)) {
    return null;
  }
  const validMaterials = raw.materials.map(sanitizeMaterial).filter(Boolean);
  const validFilter = ["all", "needs_practice", "mastered"].includes(raw.libraryFilter)
    ? raw.libraryFilter
    : "all";
  const validSort = ["recent", "name", "mastery"].includes(raw.librarySort)
    ? raw.librarySort
    : "recent";
  const validFont = ["sm", "md", "lg", "xl"].includes(raw.readingFontSize)
    ? raw.readingFontSize
    : "md";
  const validPdfMode = ["original", "fit", "text"].includes(raw.pdfMode)
    ? raw.pdfMode
    : "original";
  const validPdfZoom = ["75%", "100%", "150%", "200%"].includes(raw.pdfZoom)
    ? raw.pdfZoom
    : "100%";
  const validPdfEffect = ["slide", "cover", "none"].includes(raw.pdfEffect)
    ? raw.pdfEffect
    : "slide";
  const validSortDir = raw.librarySortDir === 1 ? 1 : -1;
  const selectedExists = validMaterials.some((m) => m.id === raw.selectedMaterialId);
  const revision =
    typeof raw.revision === "number" && Number.isFinite(raw.revision) && raw.revision >= 1
      ? Math.trunc(raw.revision)
      : 24;
  const nextMaterialId =
    typeof raw.nextMaterialId === "number" && Number.isFinite(raw.nextMaterialId)
      ? Math.max(1, Math.trunc(raw.nextMaterialId))
      : validMaterials.length + 1;

  return {
    ...createDefaultState(),
    revision,
    nextMaterialId,
    materials: validMaterials,
    selectedMaterialId: selectedExists ? raw.selectedMaterialId : validMaterials[0]?.id || null,
    readingFontSize: validFont,
    pdfMode: validPdfMode,
    pdfZoom: validPdfZoom,
    pdfEffect: validPdfEffect,
    pdfNight: Boolean(raw.pdfNight),
    libraryFilter: validFilter,
    librarySort: validSort,
    librarySortDir: validSortDir,
    libraryQuery: typeof raw.libraryQuery === "string" ? raw.libraryQuery : "",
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
let backupTimer = null;

function notify(meta = { reason: "state" }) {
  for (const listener of listeners) {
    listener(state, meta);
  }
}

function persistNow() {
  if (isPreviewMode) {
    return true;
  }
  const payload = {
    version: state.version,
    revision: state.revision,
    nextMaterialId: state.nextMaterialId,
    materials: state.materials,
    selectedMaterialId: state.selectedMaterialId,
    readingFontSize: state.readingFontSize,
    pdfMode: state.pdfMode,
    pdfZoom: state.pdfZoom,
    pdfEffect: state.pdfEffect,
    pdfNight: state.pdfNight,
    libraryFilter: state.libraryFilter,
    librarySort: state.librarySort,
    librarySortDir: state.librarySortDir,
    libraryQuery: state.libraryQuery,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    if (state.storageError) {
      state = { ...state, storageError: null, lastSavedAt: "已自动保存" };
      notify({ reason: "storage" });
    }
    return true;
  } catch {
    state = {
      ...state,
      storageError: "本地存储空间不足或处于受限模式，当前改动仅保留在内存中。",
      lastSavedAt: "保存未完成",
    };
    notify({ reason: "storage" });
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

export function hasUnsavedDrafts() {
  if (Object.keys(state.noteDrafts).length > 0) {
    return true;
  }
  return state.materials.some((m) =>
    Object.values(m.answers || {}).some((r) => r && r.retrying),
  );
}

window.addEventListener("beforeunload", (event) => {
  if (hasUnsavedDrafts()) {
    event.preventDefault();
  }
});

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

function updateState(updater, options = { persist: true, reason: "state" }) {
  state = updater(state);
  if (options.persist) {
    state = { ...state, lastSavedAt: "已自动保存" };
    schedulePersist();
  }
  notify({ reason: options.reason || "state" });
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
    return true;
  });

  const sorted = [...list];
  const dir = state.librarySortDir === 1 ? 1 : -1;
  if (state.librarySort === "name") {
    sorted.sort((a, b) => a.title.localeCompare(b.title, "zh-Hans-CN") * dir);
  } else if (state.librarySort === "mastery") {
    sorted.sort((a, b) => (getPracticeSummary(a).ratio - getPracticeSummary(b).ratio) * dir);
  } else {
    sorted.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  return sorted;
}

export function setLibraryControls(patch) {
  updateState((prev) => ({ ...prev, ...patch }), { persist: true, reason: "library-controls" });
}

export function selectMaterial(id) {
  updateState((prev) => ({ ...prev, selectedMaterialId: id }), { persist: true, reason: "library-select" });
}

export function touchMaterial(id) {
  updateState((prev) => ({
    ...prev,
    selectedMaterialId: id,
    materials: prev.materials.map((m) => (m.id === id ? { ...m, updatedAt: Date.now() } : m)),
  }));
}

export function setReadingFontSize(size) {
  if (!["sm", "md", "lg", "xl"].includes(size)) {
    return;
  }
  updateState((prev) => ({ ...prev, readingFontSize: size }), { persist: true, reason: "reading-font" });
}

export function setPdfDisplay(patch) {
  updateState((prev) => ({ ...prev, ...patch }), { persist: true, reason: "pdf-display" });
}

export function setSectionIndex(materialId, index) {
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) => {
        if (m.id !== materialId) {
          return m;
        }
        const clamped = Math.max(0, Math.min(index, m.sections.length - 1));
        return { ...m, selectedSectionIndex: clamped, updatedAt: Date.now() };
      }),
    }),
    { persist: true, reason: "section" },
  );
}

export function addAnnotation(materialId, sectionIndex, quote, style) {
  const cleanQuote = quote.trim();
  if (!cleanQuote) {
    return false;
  }
  let added = true;
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) => {
        if (m.id !== materialId) {
          return m;
        }
        const existsIndex = m.highlights.findIndex(
          (h) => h.sectionIndex === sectionIndex && h.quote === cleanQuote && h.style === style,
        );
        if (existsIndex >= 0) {
          added = false;
          return { ...m, highlights: m.highlights.filter((_, idx) => idx !== existsIndex) };
        }
        return {
          ...m,
          highlights: [
            ...m.highlights.filter((h) => !(h.sectionIndex === sectionIndex && h.quote === cleanQuote)),
            {
              id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              sectionIndex,
              quote: cleanQuote,
              style,
            },
          ],
        };
      }),
    }),
    { persist: true, reason: "annotation" },
  );
  return added;
}

export function makeNoteDraftKey(materialId, sectionIndex, quote = "", area = null) {
  const areaKey = area ? `${area.left}-${area.top}-${area.right}-${area.bottom}` : "";
  return `${materialId}::${sectionIndex}::${areaKey || quote.trim()}`;
}

export function setNoteDraft({ materialId, sectionIndex, quote = "", area = null, noteId = null, content }) {
  const key = makeNoteDraftKey(materialId, sectionIndex, quote, area);
  updateState(
    (prev) => {
      const nextDrafts = { ...prev.noteDrafts };
      if (content === null || content === undefined) {
        delete nextDrafts[key];
      } else {
        nextDrafts[key] = { key, materialId, sectionIndex, quote, area, noteId, content };
      }
      return { ...prev, noteDrafts: nextDrafts };
    },
    { persist: false, reason: "note-draft" },
  );
}

export function getNoteDraftsForMaterial(materialId) {
  return Object.values(state.noteDrafts).filter((d) => d.materialId === materialId);
}

export function saveNote(materialId, noteData) {
  const content = (noteData.content || "").trim();
  const hasArea = Boolean(noteData.area);
  if (!content && !hasArea) {
    return null;
  }
  const noteId = noteData.id || `note-${Date.now()}`;
  const draftKey = makeNoteDraftKey(materialId, noteData.sectionIndex, noteData.quote || "", noteData.area || null);
  updateState(
    (prev) => {
      const nextDrafts = { ...prev.noteDrafts };
      delete nextDrafts[draftKey];
      return {
        ...prev,
        revision: prev.revision + 1,
        noteDrafts: nextDrafts,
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
            area: noteData.area || existing?.area || null,
            content,
            updatedAt: formatNowLabel(),
          };
          const notes = existing
            ? m.notes.map((n) => (n.id === noteId ? nextNote : n))
            : [nextNote, ...m.notes];
          return { ...m, notes, updatedAt: Date.now() };
        }),
      };
    },
    { persist: true, reason: "notes" },
  );
  return noteId;
}

export function deleteNote(materialId, noteId) {
  const mat = getMaterialById(materialId);
  const target = mat?.notes.find((n) => n.id === noteId) || null;
  if (!target) {
    return null;
  }
  updateState(
    (prev) => ({
      ...prev,
      revision: prev.revision + 1,
      materials: prev.materials.map((m) =>
        m.id === materialId ? { ...m, notes: m.notes.filter((n) => n.id !== noteId) } : m,
      ),
    }),
    { persist: true, reason: "notes" },
  );
  return target;
}

export function restoreNote(materialId, note) {
  updateState(
    (prev) => ({
      ...prev,
      revision: prev.revision + 1,
      materials: prev.materials.map((m) => {
        if (m.id !== materialId || m.notes.some((n) => n.id === note.id)) {
          return m;
        }
        return { ...m, notes: [note, ...m.notes] };
      }),
    }),
    { persist: true, reason: "notes" },
  );
}

export function updateDraft(materialId, questionNumber, draft) {
  updateState(
    (prev) => ({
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
          blankResults: null,
          lockedBlanks: null,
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
    }),
    { persist: true, reason: "draft" },
  );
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

  updateState(
    (prev) => ({
      ...prev,
      revision: prev.revision + 1,
      materials: prev.materials.map((m) => {
        if (m.id !== materialId) {
          return m;
        }
        const existing = m.answers[questionNumber] || {
          submitted: null,
          draft: null,
          result: null,
          retrying: false,
          blankResults: null,
          lockedBlanks: null,
          history: [],
        };
        const round = (existing.history?.length || 0) + 1;
        const nextHistory =
          result === "pending_eval"
            ? existing.history || []
            : [{ round, value, result, time: formatNowLabel() }, ...(existing.history || [])].slice(0, 8);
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
              lockedBlanks: null,
              retrying: false,
              history: nextHistory,
            },
          },
        };
      }),
    }),
    { persist: true, reason: "answer" },
  );

  return { result, blankResults };
}

export function selfEvaluateQuestion(materialId, questionNumber, result) {
  if (!["correct", "wrong"].includes(result)) {
    return;
  }
  updateState(
    (prev) => ({
      ...prev,
      revision: prev.revision + 1,
      materials: prev.materials.map((m) => {
        if (m.id !== materialId) {
          return m;
        }
        const existing = m.answers[questionNumber];
        if (!existing) {
          return m;
        }
        const round = (existing.history?.length || 0) + 1;
        const nextHistory = [
          { round, value: existing.submitted, result, time: formatNowLabel() },
          ...(existing.history || []),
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
    }),
    { persist: true, reason: "answer" },
  );
}

export function startRetryQuestion(materialId, questionNumber) {
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) => {
        if (m.id !== materialId) {
          return m;
        }
        const existing = m.answers[questionNumber];
        if (!existing) {
          return m;
        }
        const q = m.questions.find((item) => item.number === questionNumber);
        const lockCorrect =
          q?.type === "fill_blank" &&
          existing.result === "wrong" &&
          Array.isArray(existing.blankResults) &&
          existing.blankResults.some(Boolean);
        return {
          ...m,
          answers: {
            ...m.answers,
            [questionNumber]: {
              ...existing,
              retrying: true,
              lockedBlanks: lockCorrect ? existing.blankResults.map(Boolean) : null,
            },
          },
        };
      }),
    }),
    { persist: true, reason: "answer" },
  );
}

export function cancelRetryQuestion(materialId, questionNumber) {
  updateState(
    (prev) => ({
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
            [questionNumber]: {
              ...existing,
              draft: existing.submitted,
              lockedBlanks: null,
              retrying: false,
            },
          },
        };
      }),
    }),
    { persist: true, reason: "answer" },
  );
}

export function buildSnapshotSummary(materials = state.materials, revision = state.revision) {
  const objectCount = materials.reduce((acc, m) => acc + (m.quizFileName ? 2 : 1), 0);
  const rawBytes = JSON.stringify(materials).length * 2 + objectCount * 1024;
  return {
    createdAt: new Date().toISOString(),
    sourceRevision: revision,
    materialCount: materials.length,
    objectCount,
    totalBytes: rawBytes,
  };
}

export function startBackupPrepare() {
  if (backupTimer) {
    window.clearTimeout(backupTimer);
    backupTimer = null;
  }
  const summary = buildSnapshotSummary();
  updateState(
    (prev) => ({
      ...prev,
      backupState: { phase: "validating", summary, message: "" },
    }),
    { persist: false, reason: "backup" },
  );
  backupTimer = window.setTimeout(() => {
    backupTimer = null;
    updateState(
      (prev) => ({
        ...prev,
        backupState: { phase: "review", summary, message: "" },
      }),
      { persist: false, reason: "backup" },
    );
  }, 600);
}

export function publishBackupSnapshot() {
  const snapshot = {
    app: "PageLoop-Prototype",
    version: 1,
    exportedAt: new Date().toISOString(),
    revision: state.revision,
    nextMaterialId: state.nextMaterialId,
    materials: state.materials,
  };
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `PageLoop-备份快照-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  const summary = state.backupState.summary || buildSnapshotSummary();
  updateState(
    (prev) => ({
      ...prev,
      backupState: { phase: "complete", summary, message: "" },
    }),
    { persist: false, reason: "backup" },
  );
}

export function cancelBackupTask() {
  if (backupTimer) {
    window.clearTimeout(backupTimer);
    backupTimer = null;
  }
  updateState(
    (prev) => ({
      ...prev,
      backupState: { phase: "idle", summary: null, message: "" },
    }),
    { persist: false, reason: "backup" },
  );
}

export function commitRecoverySwitch({ kind, materials, revision, nextMaterialId }) {
  const sanitized = Array.isArray(materials) ? materials.map(sanitizeMaterial).filter(Boolean) : [];
  updateState(
    (prev) => ({
      ...prev,
      previousGenerations: [
        {
          generation: prev.generation,
          revision: prev.revision,
          materialCount: prev.materials.length,
          nextMaterialId: prev.nextMaterialId,
          objectCount: prev.materials.reduce((acc, m) => acc + (m.quizFileName ? 2 : 1), 0),
          totalBytes: JSON.stringify(prev.materials).length * 2,
          createdAt: new Date().toISOString(),
          materials: prev.materials,
        },
        ...prev.previousGenerations,
      ].slice(0, 4),
      generation: `gen-${Date.now().toString(36)}`,
      revision: typeof revision === "number" ? revision : prev.revision + 1,
      nextMaterialId: typeof nextMaterialId === "number" ? nextMaterialId : sanitized.length + 1,
      materials: sanitized,
      selectedMaterialId: sanitized[0]?.id || null,
      simulatedError: false,
      noteDrafts: {},
      recoveredBanner: kind === "rollback" ? "rollback" : "restore",
    }),
    { persist: true, reason: "recovery" },
  );
}

export function clearRecoveredBanner() {
  updateState((prev) => ({ ...prev, recoveredBanner: null }), { persist: false, reason: "storage" });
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

export function importMaterial({ title, fileName, format, rawText, quizFileName, rawQuizJson, reuseBook, reuseQuiz }) {
  let sections;
  let bookTitle = title.trim();
  let finalFileName = fileName;
  let finalFormat = format || "TXT";

  if (reuseBook) {
    sections = reuseBook.sections.map((s) => ({ ...s, paragraphs: [...s.paragraphs] }));
    bookTitle = bookTitle || reuseBook.title;
    finalFileName = reuseBook.fileName;
    finalFormat = reuseBook.format;
  } else {
    const parsedBook = parseTextbookText(rawText, bookTitle);
    if (!parsedBook) {
      return { error: "教材正文不能为空。" };
    }
    sections = parsedBook.sections;
    bookTitle = bookTitle || parsedBook.title;
    finalFileName = finalFileName || `${bookTitle}.txt`;
  }

  let questions = [];
  let finalQuizFileName = null;
  if (reuseQuiz) {
    questions = reuseQuiz.questions.map((q) => ({ ...q }));
    finalQuizFileName = reuseQuiz.quizFileName;
  } else {
    const parsedQuiz = parseQuizJson(rawQuizJson);
    if (parsedQuiz.error) {
      return { error: parsedQuiz.error };
    }
    questions = parsedQuiz.questions;
    finalQuizFileName = questions.length ? quizFileName || "配套题库.json" : null;
  }

  const id = `mat-${Date.now()}`;
  const material = {
    id,
    title: bookTitle,
    fileName: finalFileName,
    format: finalFormat,
    updatedAt: Date.now(),
    selectedSectionIndex: 0,
    sections,
    quizFileName: finalQuizFileName,
    questions,
    answers: {},
    highlights: [],
    notes: [],
  };

  updateState((prev) => ({
    ...prev,
    revision: prev.revision + 1,
    nextMaterialId: prev.nextMaterialId + 1,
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
      revision: prev.revision + 1,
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
    revision: prev.revision + 1,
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
  updateState((prev) => ({ ...prev, simulatedError: Boolean(flag) }), { persist: false, reason: "error" });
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
    recoveredBanner: null,
  }));
}

export function setEmptyDemoState() {
  updateState((prev) => ({
    ...prev,
    materials: [],
    selectedMaterialId: null,
    simulatedError: false,
    recoveredBanner: null,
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
  notify({ reason: "reset" });
}
