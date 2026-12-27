import { buildSnapshotSummary, createBackup, readBackupFile } from "./backup-zip.js";
import {
  isTextbookHeading,
  validateLibrary,
  validateMaterial,
  validatePreviousGenerations,
  validRange,
} from "./library-data.js";
import { initialPractice, selectPractice } from "./practice-progress.js";
import {
  gradeObjectiveAnswer,
  isSameQuiz,
  parseCheckedJson,
  parseQuizJson,
  validAnswerValue,
} from "./quiz.js";

export { gradeObjectiveAnswer, isSameQuiz, parseQuizJson, readBackupFile };

export const STORAGE_CONFLICT =
  "其他窗口已修改资料库。已暂停写入，请先保留本窗口中未保存的内容，再重新打开应用。";
const STORAGE_KEY = "pageloop-state-v2";
const ACTIVE_KEY = "pageloop-active-v1";
const params = new URLSearchParams(window.location.search);
// 单独打开的 Web 版与正式版同为会话内学习，桌面演示库保持独立。
let webPlatform = params.get("platform") === "web";
const isPreviewMode = () => webPlatform || params.get("preview") === "1";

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
          explanation:
            "路由器先查找与目的地址匹配的具体路由。找不到更具体的匹配时，才会使用默认路由。",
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
          explanation:
            "前缀越长，匹配的地址范围越小。三条路由中 /24 最具体，删去它后，/16 比 /8 更具体。",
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
          prompt:
            "一台路由器有默认路由、/16 和 /24 三条路由。请分情况论述路由器如何选择转发路径，并解释为什么不能总是优先使用默认路由。",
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
          content:
            "容易和防火墙 ACL 规则混淆：ACL 通常自上而下首条命中，而路由转发严格按最长前缀匹配。",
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
          explanation:
            "三次握手使服务端能够确认客户端确实收到了 SYN+ACK，从而过滤延迟到达的旧 SYN。",
        },
        {
          number: 2,
          section: "3.2 流量控制与滑动窗口",
          type: "fill_blank",
          quote: "接收方通过在 TCP 首部的窗口字段通告当前可用接收窗口 rwnd。",
          prompt: "TCP 流量控制依赖接收方通告的（1）字段，而拥塞控制由发送方维护（2）窗口。",
          labels: ["接收窗口", "拥塞窗口"],
          answer: [
            ["rwnd", "接收窗口"],
            ["cwnd", "拥塞窗口"],
          ],
          referenceAnswer: "rwnd；cwnd",
          explanation: "发送方允许发送的数据量受 min(rwnd, cwnd) 共同约束。",
        },
        {
          number: 3,
          section: "3.3 拥塞控制与慢开始",
          type: "short_answer",
          quote: "当达到慢开始门限 ssthresh 后进入拥塞避免阶段，改为线性加性增。",
          prompt: "请简述慢开始与拥塞避免阶段 cwnd 增长方式的区别。",
          referenceAnswer:
            "慢开始阶段每个 RTT 内 cwnd 按指数规律翻倍增长；达到 ssthresh 后进入拥塞避免阶段，每个 RTT 仅线性增加 1 个 MSS。",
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
    revision: 0,
    nextMaterialId: 1,
    generation: crypto.randomUUID(),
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
    demoPreview: null,
    loadError: null,
    simulatedError: false,
    recoveredBanner: null,
    storageError: null,
    // 会话级内存态（不写入 localStorage）
    noteDrafts: {},
    backupState: { phase: "idle", summary: null, message: "" },
    previousGenerations: [],
  };
}

function validateLoadedState(raw) {
  if (raw?.version !== 2) {
    throw new Error("无法识别本地资料库版本。");
  }
  validateLibrary(raw);
  const generation = raw.generation ?? "gen-20261226-r24";
  const previousGenerations = raw.previousGenerations ?? [];
  validatePreviousGenerations(previousGenerations, generation);
  const validFilter = ["all", "needs_practice", "mastered"].includes(raw.libraryFilter)
    ? raw.libraryFilter
    : "all";
  const validSort = ["recent", "name", "mastery"].includes(raw.librarySort)
    ? raw.librarySort
    : "recent";
  const validFont = ["sm", "md", "lg", "xl"].includes(raw.readingFontSize)
    ? raw.readingFontSize
    : "md";
  const validPdfMode = ["original", "fit", "text"].includes(raw.pdfMode) ? raw.pdfMode : "original";
  const validPdfZoom = ["75%", "100%", "150%", "200%"].includes(raw.pdfZoom) ? raw.pdfZoom : "100%";
  const validPdfEffect = ["slide", "cover", "none"].includes(raw.pdfEffect)
    ? raw.pdfEffect
    : "slide";
  const validSortDir = raw.librarySortDir === 1 ? 1 : -1;
  const selectedExists = raw.materials.some((m) => m.id === raw.selectedMaterialId);
  return {
    ...createDefaultState(),
    generation,
    previousGenerations,
    revision: raw.revision,
    nextMaterialId: raw.nextMaterialId,
    materials: raw.materials,
    selectedMaterialId: selectedExists ? raw.selectedMaterialId : raw.materials[0]?.id || null,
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

// 保存前核对最近一次读取的内容，避免旧窗口、旧库或陈旧的 pagehide 覆盖当前资料。
let activeKey = null;
let lastStored = null;

function selectedKey() {
  const key = window.localStorage.getItem(ACTIVE_KEY);
  if (key === null) {
    return STORAGE_KEY;
  }
  if (!/^pageloop-recovered-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(key)) {
    throw new Error("无法识别当前资料库位置。");
  }
  return key;
}

function currentPayload() {
  if (
    !activeKey ||
    selectedKey() !== activeKey ||
    window.localStorage.getItem(activeKey) !== lastStored
  ) {
    throw new Error(STORAGE_CONFLICT);
  }
  return lastStored;
}

function loadInitialState() {
  if (isPreviewMode()) {
    return createDefaultState();
  }
  activeKey = null;
  try {
    const key = selectedKey();
    const raw = window.localStorage.getItem(key);
    activeKey = key;
    lastStored = raw;
    if (raw === null && key !== STORAGE_KEY) {
      throw new Error("未找到已切换的资料库。");
    }
    if (raw === null) {
      return createDefaultState();
    }
    return validateLoadedState(parseCheckedJson(lastStored, "本地资料库"));
  } catch (err) {
    const message = `无法读取资料库。${err.message} 原始数据已保留，请检查后重试。`;
    return {
      ...createDefaultState(),
      loadError: message,
      simulatedError: true,
      storageError: message,
    };
  }
}

let state = loadInitialState();
const listeners = new Set();
let saveTimer = null;
let originalState = null;
let parkedSession = null;
let backupTask = null;

function notify(meta = { reason: "state" }) {
  for (const listener of listeners) {
    listener(state, meta);
  }
}

export function isSessionOnly(library = state) {
  return isPreviewMode() || Boolean(library.demoPreview);
}

export function saveStatus() {
  if (state.storageError) {
    return "failed";
  }
  if (isSessionOnly()) {
    return "session";
  }
  return saveTimer === null ? "saved" : "saving";
}

function writeLibrary(candidate, { recoverDamaged = false } = {}) {
  if (isSessionOnly(candidate)) {
    return;
  }
  // 写入前先按启动时的规则验证，避免新数据使整个本地资料库无法重读。
  validateLibrary(candidate);
  validatePreviousGenerations(candidate.previousGenerations, candidate.generation);
  const {
    version,
    generation,
    previousGenerations,
    revision,
    nextMaterialId,
    materials,
    selectedMaterialId,
    readingFontSize,
    pdfMode,
    pdfZoom,
    pdfEffect,
    pdfNight,
    libraryFilter,
    librarySort,
    librarySortDir,
    libraryQuery,
  } = candidate;
  const payload = JSON.stringify({
    version,
    generation,
    previousGenerations,
    revision,
    nextMaterialId,
    materials,
    selectedMaterialId,
    readingFontSize,
    pdfMode,
    pdfZoom,
    pdfEffect,
    pdfNight,
    libraryFilter,
    librarySort,
    librarySortDir,
    libraryQuery,
  });
  currentPayload();
  if (recoverDamaged) {
    // 故障库原样保留。先在独立位置写入并重读，最后一次写入才切换活动库。
    const key = `pageloop-recovered-${candidate.generation}`;
    const storage = window.localStorage;
    if (storage.getItem(key) !== null) {
      throw new Error(STORAGE_CONFLICT);
    }
    storage.setItem(key, payload);
    try {
      const stored = storage.getItem(key);
      if (stored !== payload) {
        throw new Error("新资料库写入不完整。");
      }
      validateLoadedState(parseCheckedJson(stored, "新资料库"));
      currentPayload();
      storage.setItem(ACTIVE_KEY, key);
      activeKey = key;
    } catch (err) {
      if (storage.getItem(ACTIVE_KEY) !== key && storage.getItem(key) === payload) {
        storage.removeItem(key);
      }
      throw err;
    }
  } else {
    window.localStorage.setItem(activeKey, payload);
  }
  lastStored = payload;
}

function saveError(err) {
  return err instanceof DOMException
    ? "本地存储空间不足或处于受限模式，当前改动仅保留在内存中。"
    : err.message;
}

function persistNow() {
  if (state.loadError) {
    return false;
  }
  if (saveTimer === null && !state.storageError) {
    return true;
  }
  window.clearTimeout(saveTimer);
  saveTimer = null;
  try {
    writeLibrary(state);
    state = { ...state, storageError: null };
  } catch (err) {
    state = { ...state, storageError: saveError(err) };
  }
  notify({ reason: "storage" });
  return !state.storageError;
}

function schedulePersist() {
  window.clearTimeout(saveTimer);
  if (state.storageError) {
    return;
  }
  saveTimer = window.setTimeout(persistNow, 180);
}

export function switchLibraryPlatform(platform) {
  const nextWeb = platform === "web";
  if (webPlatform === nextWeb) {
    return "";
  }
  if (backupTask) {
    return "请先完成或取消当前备份。";
  }
  if (!state.loadError && !persistNow()) {
    return "当前改动尚未保存，请重试保存后再切换。";
  }
  // 两端的原资料库和演示数据成对暂存，只有桌面端可以读写本地资料库。
  const previous = { state, originalState };
  webPlatform = nextWeb;
  state = parkedSession?.state ?? loadInitialState();
  originalState = parkedSession?.originalState ?? null;
  parkedSession = previous;
  notify({ reason: "reset" });
  return "";
}

function containsDrafts(library) {
  if (Object.keys(library.noteDrafts).length > 0) {
    return true;
  }
  return library.materials.some((m) => Object.values(m.answers || {}).some((r) => r?.retrying));
}

export function hasUnsavedDrafts() {
  return containsDrafts(state);
}

window.addEventListener("beforeunload", (event) => {
  if (saveTimer !== null) {
    persistNow();
  }
  if (
    [state, originalState, parkedSession?.state, parkedSession?.originalState].some(
      (library) => library && containsDrafts(library),
    ) ||
    (state.storageError && !state.loadError)
  ) {
    event.preventDefault();
  }
});

window.addEventListener("pagehide", () => {
  if (saveTimer !== null) {
    persistNow();
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && saveTimer !== null) {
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
  if (state.loadError && options.persist) {
    return;
  }
  const previous = state;
  state = updater(state);
  if (previous === state) {
    return;
  }
  if (options.persist) {
    if (state.materials !== previous.materials && state.revision === previous.revision) {
      state = { ...state, revision: previous.revision + 1 };
    }
    if (!isSessionOnly()) {
      schedulePersist();
    }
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
  if (state.loadError) {
    state = loadInitialState();
    notify({ reason: "reset" });
    return !state.loadError;
  }
  return persistNow();
}

export function getMaterialById(id) {
  return state.materials.find((m) => m.id === id) || null;
}

export function getPracticeSummary(material) {
  const total = material.questions.length;
  const records = Object.values(material.answers);
  const submitted = records.filter((record) => record.submitted != null);
  const completed = submitted.length;
  const mastered = submitted.filter((record) => record.result === "correct").length;
  const mistakes = submitted.filter((record) => record.result === "wrong").length;
  const hasDraft = records.some(
    (record) => record.retrying || (record.submitted === null && hasNonEmptyDraft(record.draft)),
  );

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
  updateState((prev) => ({ ...prev, selectedMaterialId: id }), {
    persist: true,
    reason: "library-select",
  });
}

export function touchMaterial(id) {
  const current = getMaterialById(id);
  if (!current) {
    return;
  }
  updateState((prev) => ({
    ...prev,
    selectedMaterialId: id,
    materials: [
      { ...current, updatedAt: Date.now() },
      ...prev.materials.filter((m) => m.id !== id),
    ],
  }));
}

export function setReadingFontSize(size) {
  if (!["sm", "md", "lg", "xl"].includes(size)) {
    return;
  }
  updateState((prev) => ({ ...prev, readingFontSize: size }), {
    persist: true,
    reason: "reading-font",
  });
}

export function setPdfDisplay(patch) {
  updateState((prev) => ({ ...prev, ...patch }), { persist: true, reason: "pdf-display" });
}

export function setSectionIndex(materialId, index) {
  const material = getMaterialById(materialId);
  if (!material || !Number.isInteger(index)) {
    return false;
  }
  const clamped = Math.max(0, Math.min(index, material.sections.length - 1));
  if (material.selectedSectionIndex === clamped) {
    return false;
  }
  return changeStudyPosition(material, clamped, material.practice ?? initialPractice(material));
}

export function setPracticePosition(materialId, group, number) {
  const material = getMaterialById(materialId);
  // 替换题库或恢复资料库后，旧题卡的同一题号不能修改新题库。
  if (!material || !group || group.questions[0] !== material.questions[group.first - 1]) {
    return false;
  }
  const previous = material.practice ?? initialPractice(material);
  const practice = selectPractice(previous, group, number);
  const index = group.index ?? material.selectedSectionIndex;
  if (!practice || (practice === previous && index === material.selectedSectionIndex)) {
    return false;
  }
  return changeStudyPosition(material, index, practice);
}

// 跨节跳题时，阅读小节和练习位置在同一份快照中生效。
function changeStudyPosition(material, index, practice) {
  const next = {
    ...material,
    selectedSectionIndex: index,
    readingPosition: material.selectedSectionIndex === index ? material.readingPosition : null,
    practice,
    updatedAt: Date.now(),
  };
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) => (m === material ? next : m)),
    }),
    { persist: true, reason: "section" },
  );
  return true;
}

export function setReadingPosition(id, sectionIndex, x, y) {
  const material = getMaterialById(id);
  if (
    !material ||
    material.selectedSectionIndex !== sectionIndex ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return;
  }
  const ratio = (value) => Math.round(Math.max(0, Math.min(1, value)) * 1000000) / 1000000;
  const pos = { x: ratio(x), y: ratio(y) };
  if (
    (material.readingPosition?.x ?? 0) === pos.x &&
    (material.readingPosition?.y ?? 0) === pos.y
  ) {
    return;
  }
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) =>
        m.id === id ? { ...m, readingPosition: pos.x || pos.y ? pos : null } : m,
      ),
    }),
    { persist: true, reason: "reading-position" },
  );
}

export function addAnnotation(materialId, sectionIndex, quote, style, range = null) {
  const material = getMaterialById(materialId);
  const cleanQuote = quote.trim();
  if (!material || !cleanQuote || (range && !validRange(material.sections[sectionIndex], range))) {
    return false;
  }
  const same = (mark) =>
    mark.sectionIndex === sectionIndex &&
    mark.quote === cleanQuote &&
    (!mark.range ||
      (range &&
        ["startParagraph", "endParagraph", "startOffset", "endOffset"].every(
          (key) => mark.range[key] === range[key],
        )));
  const added = !material.highlights.some((mark) => same(mark) && mark.style === style);
  const highlights = material.highlights.filter((mark) => !same(mark) || mark.style !== style);
  if (added) {
    highlights.push({
      id: `hl-${crypto.randomUUID()}`,
      sectionIndex,
      quote: cleanQuote,
      style,
      range,
    });
  }
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) => (m.id === materialId ? { ...m, highlights } : m)),
    }),
    { persist: true, reason: "annotation" },
  );
  return added;
}

export function makeNoteDraftKey({ materialId, sectionIndex = 0, id, area, range }) {
  if (id) {
    return `${materialId}::note::${id}`;
  }
  const section = `${materialId}::${sectionIndex}`;
  if (area) {
    return `${section}::area::${area.left}-${area.top}-${area.right}-${area.bottom}`;
  }
  if (range) {
    const { startParagraph, startOffset, endParagraph, endOffset } = range;
    return `${section}::text::${startParagraph}-${startOffset}-${endParagraph}-${endOffset}`;
  }
  return section;
}

export function setNoteDraft(data) {
  const { materialId, sectionIndex = 0, quote = "", area, range, id: noteId, content } = data;
  const key = makeNoteDraftKey(data);
  updateState(
    (prev) => {
      const nextDrafts = { ...prev.noteDrafts };
      if (content === null || content === undefined) {
        delete nextDrafts[key];
      } else {
        nextDrafts[key] = { key, materialId, sectionIndex, quote, area, range, noteId, content };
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
  const noteId = noteData.id || `note-${crypto.randomUUID()}`;
  const draftKey = makeNoteDraftKey({ materialId, ...noteData });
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
            range: noteData.range ?? existing?.range,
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

export function updateDraft(materialId, questionNumber, draft) {
  const question = getMaterialById(materialId)?.questions[questionNumber - 1];
  if (!question || !validAnswerValue(question, draft, true)) {
    return;
  }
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

export function submitQuestion(materialId, questionNumber, value) {
  const mat = getMaterialById(materialId);
  const question = mat?.questions.find((q) => q.number === questionNumber);
  const previous = mat?.answers[questionNumber];
  if (
    !question ||
    (previous?.submitted != null && !previous.retrying) ||
    !validAnswerValue(question, value)
  ) {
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
        // 只有再次提交时才归档上一轮，沿用本地记录的倒序存储格式。
        const history = existing.history ?? [];
        const nextHistory =
          existing.submitted === null
            ? history
            : [
                {
                  round: (history[0]?.round || 0) + 1,
                  value: existing.submitted,
                  result: existing.result,
                  time: formatNowLabel(),
                },
                ...history,
              ];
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
        return {
          ...m,
          updatedAt: Date.now(),
          answers: {
            ...m.answers,
            [questionNumber]: {
              ...existing,
              result,
              retrying: false,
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

function setBackupState(phase, summary = null, message = "") {
  updateState((prev) => ({ ...prev, backupState: { phase, summary, message } }), {
    persist: false,
    reason: "backup",
  });
}

export async function startBackupPrepare(directory) {
  if (backupTask) {
    return;
  }
  if (!persistNow()) {
    setBackupState("failed", null, "请先完成学习记录保存，再备份资料库。");
    return;
  }
  // 任务对象同时标识当前操作。取消、重置或切换资料库后，旧回调不能再发布。
  const task = { directory };
  backupTask = task;
  setBackupState("validating");
  try {
    const { file, summary } = await createBackup(state);
    if (backupTask !== task) {
      return;
    }
    task.file = file;
    if (directory) {
      summary.fileName = `PageLoop-${crypto.randomUUID()}.zip`;
    }
    setBackupState("review", summary);
  } catch (err) {
    if (backupTask !== task) {
      return;
    }
    backupTask = null;
    setBackupState("failed", null, `无法生成备份。${err.message}`);
  }
}

async function writeBackupFile(task, name) {
  const { file, directory } = task;
  const target = await directory.getFileHandle(name, { create: true });
  if (backupTask !== task) {
    return;
  }
  const stream = await target.createWritable();
  try {
    await stream.write(file);
    if (backupTask !== task) {
      await stream.abort();
      return;
    }
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
  const written = await target.getFile();
  if (written.size !== file.size) {
    throw new Error("备份文件大小不一致");
  }
  const bytes = new Uint8Array(await written.arrayBuffer());
  const original = new Uint8Array(await file.arrayBuffer());
  if (!bytes.every((value, index) => value === original[index])) {
    throw new Error("备份文件内容不一致");
  }
  await readBackupFile(written);
}

export async function publishBackupSnapshot() {
  if (!backupTask?.file || state.backupState.phase !== "review") {
    return;
  }
  const task = backupTask;
  const { file, directory } = task;
  const { summary } = state.backupState;
  if (directory) {
    setBackupState("publishing", summary);
    try {
      await writeBackupFile(task, summary.fileName);
      if (backupTask === task) {
        setBackupState("complete", summary, "备份已导出到所选文件夹。");
      }
    } catch {
      if (backupTask === task) {
        setBackupState("failed", summary, "无法写入或核对备份。请检查文件夹权限和可用空间后重试。");
      }
    } finally {
      if (backupTask === task) {
        backupTask = null;
      }
    }
    return;
  }
  backupTask = null;
  downloadBackup(file, summary);
}

function downloadBackup(file, summary) {
  const link = document.createElement("a");
  let url;
  try {
    url = URL.createObjectURL(file);
    link.href = url;
    link.download = `PageLoop-Web-${crypto.randomUUID()}.zip`;
    document.body.append(link);
    link.click();
    setBackupState("complete", summary);
  } catch {
    setBackupState("failed", summary, "无法发起下载，请检查浏览器的下载权限后重试。");
  } finally {
    link.remove();
    if (url) {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

export function cancelBackupTask() {
  backupTask = null;
  setBackupState("idle");
}

export function commitRecoverySwitch(target, expected, confirmEmpty) {
  const damaged = state.simulatedError;
  if ((!damaged && state.storageError) || backupTask || Object.keys(state.noteDrafts).length) {
    throw new Error("请先处理保存错误、未确认的笔记或备份任务。");
  }
  if (
    state.generation !== expected.generation ||
    state.revision !== expected.revision ||
    state.nextMaterialId !== expected.nextMaterialId
  ) {
    throw new Error("当前资料库已更改，请重新预检。");
  }
  validateLibrary(target);
  if (target.materials.length === 0 && !confirmEmpty) {
    throw new Error("请先确认切换到空库。");
  }
  if (!damaged && !persistNow()) {
    throw new Error("学习记录未保存，请先重试保存。");
  }
  const createdAt = new Date().toISOString();
  const previous = {
    ...buildSnapshotSummary(state.materials, state.revision, createdAt),
    generation: state.generation,
    revision: state.revision,
    nextMaterialId: state.nextMaterialId,
    materials: state.materials,
  };
  const candidate = {
    ...state,
    demoPreview: state.demoPreview === "error" ? "recovered" : state.demoPreview,
    loadError: null,
    storageError: null,
    simulatedError: false,
    previousGenerations: damaged ? [] : [previous, ...state.previousGenerations],
    generation: crypto.randomUUID(),
    revision: 0,
    nextMaterialId: Math.max(state.nextMaterialId, target.nextMaterialId),
    materials: target.materials,
    selectedMaterialId: target.materials[0]?.id ?? null,
    libraryFilter: "all",
    libraryQuery: "",
    backupState: { phase: "idle", summary: null, message: "" },
    recoveredBanner: null,
    noteDrafts: {},
  };
  // 写入成功后才替换内存中的资料库，正常库的回退点随同当前库一次写入。
  try {
    writeLibrary(candidate, { recoverDamaged: damaged });
  } catch (err) {
    throw new Error(
      err instanceof DOMException
        ? "浏览器空间不足或存储受限，请释放空间后重新预检。"
        : err.message,
    );
  }
  state = candidate;
  notify({ reason: "recovery" });
}

export function verifyRecovery(kind) {
  if (isSessionOnly()) {
    validateLibrary(state);
  } else {
    const raw = currentPayload();
    state = validateLoadedState(parseCheckedJson(raw, "本地资料库"));
  }
  state = { ...state, recoveredBanner: kind };
  notify({ reason: "storage" });
}

export function clearRecoveredBanner() {
  updateState((prev) => ({ ...prev, recoveredBanner: null }), {
    persist: false,
    reason: "storage",
  });
}

export function parseTextbookText(rawText, fallbackTitle) {
  const lines = rawText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => line.trim());
  if (lines.length === 0) {
    return null;
  }
  // 与正式版一致，只有首个编号小节之前的首个非空行才是书名。
  // 无编号的纯文本整篇作为正文，保留首行和正文里的数字列表。
  const firstHeading = lines.findIndex(({ line }) => isTextbookHeading(line));
  const title = firstHeading > 0 ? lines[0].line.trim() : fallbackTitle || "未命名教材";
  const introTitle = firstHeading < 0 ? "正文" : "前言";
  const sections = [];
  for (let i = firstHeading > 0 ? 1 : 0; i < lines.length; i += 1) {
    const { line, number } = lines[i];
    const heading = isTextbookHeading(line);
    if (heading || !sections.length) {
      sections.push({
        id: `sec-${sections.length + 1}`,
        title: heading ? line.trim() : introTitle,
        paragraphs: [],
        lineNumber: number,
        lines: [],
      });
    }
    if (!heading) {
      const current = sections.at(-1);
      current.paragraphs.push(line);
      current.lines.push(number);
    }
  }
  return { title, sections };
}

function readTextbook(input) {
  const { fileName, format, rawText, reuseBook, sections: suppliedSections } = input;
  let sections;
  let bookTitle = input.title.trim() || input.bookTitle;
  let finalFileName = fileName;
  let finalFormat = format || "TXT";

  if (reuseBook) {
    sections = structuredClone(reuseBook.sections);
    bookTitle = bookTitle || reuseBook.title;
    finalFileName = reuseBook.fileName;
    finalFormat = reuseBook.format;
  } else if (suppliedSections?.length) {
    sections = structuredClone(suppliedSections);
    bookTitle ||= fileName?.replace(/\.[^.]+$/, "") || sections[0].title;
  } else {
    const parsedBook = parseTextbookText(rawText, bookTitle);
    if (!parsedBook) {
      throw new Error("教材正文不能为空。");
    }
    sections = parsedBook.sections;
    bookTitle = bookTitle || parsedBook.title;
    finalFileName = finalFileName || `${bookTitle}.txt`;
  }

  return { title: bookTitle, fileName: finalFileName, format: finalFormat, sections };
}

function readQuiz({ reuseQuiz, quizFileName, rawQuizJson }) {
  let questions = [];
  let finalQuizFileName = null;
  if (reuseQuiz) {
    questions = reuseQuiz.questions.map((q) => ({ ...q }));
    finalQuizFileName = reuseQuiz.quizFileName;
  } else if (quizFileName || rawQuizJson) {
    const parsedQuiz = parseQuizJson(rawQuizJson, quizFileName);
    if (parsedQuiz.error) {
      throw new Error(parsedQuiz.error);
    }
    questions = parsedQuiz.questions;
    finalQuizFileName = questions.length ? quizFileName || "配套题库.json" : null;
  }

  return { questions, quizFileName: finalQuizFileName };
}

export function importMaterial(input) {
  if (state.loadError || state.simulatedError) {
    return { error: "请先重新打开资料库。" };
  }
  if (state.materials.length >= 2048 || !Number.isSafeInteger(state.nextMaterialId + 1)) {
    return { error: "当前资料库已达到容量限制。" };
  }
  const id = `book-${state.nextMaterialId}`;
  let material;
  try {
    const { bookDigest } = input.reuseBook ?? input;
    material = {
      id,
      ...readTextbook(input),
      ...(input.bookTitle ? { bookTitle: input.bookTitle } : {}),
      ...(bookDigest === undefined ? {} : { bookDigest }),
      ...readQuiz(input),
      updatedAt: Date.now(),
      selectedSectionIndex: 0,
      answers: {},
      highlights: [],
      notes: [],
    };
    material.practice = initialPractice(material);
    validateMaterial(material);
  } catch (err) {
    return { error: err.message };
  }

  updateState((prev) => ({
    ...prev,
    revision: prev.revision + 1,
    nextMaterialId: prev.nextMaterialId + 1,
    materials: [material, ...prev.materials],
    selectedMaterialId: id,
    libraryFilter: "all",
    libraryQuery: "",
    librarySort: "recent",
    librarySortDir: -1,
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
      noteDrafts: Object.fromEntries(
        Object.entries(prev.noteDrafts).filter(([, draft]) => draft.materialId !== materialId),
      ),
      selectedMaterialId: nextSelected,
    };
  });
}

export function replaceQuiz(materialId, { quizFileName, rawQuizJson }) {
  const parsed = parseQuizJson(rawQuizJson, quizFileName);
  if (parsed.error) {
    return { error: parsed.error };
  }
  const current = getMaterialById(materialId);
  if (!current) {
    return { error: "原教材已移除，请重新选择。" };
  }
  const same = isSameQuiz(current, parsed.questions);
  if (same && current.quizFileName === quizFileName) {
    return { count: parsed.questions.length, error: null };
  }
  const next = {
    ...current,
    quizFileName: quizFileName || "配套题库.json",
    updatedAt: Date.now(),
  };
  if (!same) {
    next.questions = parsed.questions;
    next.answers = {};
    next.practice = initialPractice(next);
  }
  updateState((prev) => ({
    ...prev,
    revision: prev.revision + 1,
    materials: prev.materials.map((m) => (m === current ? next : m)),
  }));
  return { count: parsed.questions.length, error: null };
}

function startDemoPreview(mode) {
  if (!originalState) {
    if (!state.loadError && !persistNow()) {
      return false;
    }
    originalState = state;
    if (state.backupState.phase !== "idle") {
      originalState = { ...state, backupState: { phase: "idle", summary: null, message: "" } };
    }
  }
  backupTask = null;
  const materials = mode === "seeded" ? createSeedMaterials() : [];
  state = {
    ...createDefaultState(),
    demoPreview: mode,
    simulatedError: mode === "error",
    previousGenerations: mode === "seeded" ? createInitialPreviousGenerations() : [],
    materials,
    selectedMaterialId: materials[0]?.id ?? null,
  };
  notify({ reason: "state" });
  return true;
}

export function exitDemoPreview() {
  if (!originalState) {
    return;
  }
  backupTask = null;
  state = originalState;
  originalState = null;
  notify({ reason: "reset" });
}

export function setSimulatedError(flag) {
  if (flag) {
    return startDemoPreview("error");
  }
  if (state.demoPreview === "error") {
    exitDemoPreview();
  }
  return true;
}

export function loadSeedDemoData() {
  return startDemoPreview("seeded");
}

export function setEmptyDemoState() {
  return startDemoPreview("empty");
}

export function resetDemoData() {
  if (state.demoPreview) {
    return startDemoPreview("empty");
  }
  if (state.loadError) {
    return false;
  }
  const clean = createDefaultState();
  try {
    writeLibrary(clean);
  } catch {
    return false;
  }
  window.clearTimeout(saveTimer);
  saveTimer = null;
  backupTask = null;
  originalState = null;
  state = clean;
  notify({ reason: "reset" });
  return true;
}
