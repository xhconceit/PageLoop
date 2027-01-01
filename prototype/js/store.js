import {
  syncActiveQuizFields,
  validateLibrary,
  validateMaterial,
  validRange,
} from "./library-data.js";
import {
  discardUnusedMedia,
  persistMedia,
  reserveMedia,
  withMediaLock,
} from "./media.js";
import {
  hasAnswerDraft,
  initialPractice,
  selectPractice,
  studyPosition,
} from "./practice-progress.js";
import {
  gradeObjectiveAnswer,
  isSameQuiz,
  isSkippedAnswer,
  parseCheckedJson,
  parseQuizJson,
  sameQuizContent,
  validAnswerValue,
} from "./quiz.js";
import { parseTextbookText } from "./text-book.js";
import { markSelection, uniqueRange } from "./text-marks.js";

export { gradeObjectiveAnswer, isSameQuiz, parseQuizJson, parseTextbookText };

export const STORAGE_CONFLICT =
  "其他窗口已修改资料库。已暂停写入，请先保留本窗口中未保存的内容，再重新打开应用。";
const STORAGE_KEY = "pageloop-state-v3";
const params = new URLSearchParams(window.location.search);
// 单独打开的 Web 版与正式版同为会话内学习，桌面演示库保持独立。
export let libraryPlatform = params.get("platform") === "web" ? "web" : "desktop";
const isPreviewMode = () => libraryPlatform === "web" || params.get("preview") === "1";

function createSeedMaterials() {
  const list = [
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
  const normalized = list.map((material) => {
    const quizzes = material.questions.length
      ? [{
          id: "quiz-1",
          fileName: material.quizFileName,
          questions: material.questions,
          answers: material.answers,
          practice: initialPractice(material),
        }]
      : [];
    return syncActiveQuizFields({
      ...material,
      quizzes,
      activeQuizId: quizzes[0]?.id ?? null,
      nextQuizId: quizzes.length + 1,
    });
  });
  const routing = normalized.find((m) => m.id === "mat-routing");
  if (routing) {
    const extraQuestions = [
      {
        number: 1,
        section: "1.1 默认路由",
        type: "single_choice",
        quote: "默认路由通常记为 0.0.0.0/0，用于将未知目的网络的流量统一送往上级网关。",
        prompt: "IPv4 中默认路由通常写作哪个前缀？",
        options: {
          A: "127.0.0.1/8",
          B: "0.0.0.0/0",
          C: "255.255.255.255/32",
          D: "192.168.0.0/16",
        },
        answer: "B",
        explanation: "0.0.0.0/0 的前缀长度为 0，用于匹配找不到更具体路由的流量。",
      },
      {
        number: 2,
        section: "1.2 最长前缀匹配",
        type: "short_answer",
        quote: "而不受路由表录入先后顺序的影响。",
        prompt: "路由表条目录入的先后顺序会影响最长前缀匹配的结果吗？",
        referenceAnswer: "不会。路由器严格按匹配前缀长度选择最长的一条，与录入顺序无关。",
      },
    ];
    routing.nextQuizId = 3;
    routing.quizzes.push({
      id: "quiz-2",
      fileName: "路由选择入门-专项冲刺.json",
      questions: extraQuestions,
      answers: {},
      practice: initialPractice({ ...routing, questions: extraQuestions }),
    });
  }
  return normalized;
}

function createDefaultState() {
  return {
    version: 3,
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
    storageError: null,
    // 会话级内存态（不写入 localStorage）
    noteDrafts: {},
  };
}

function validateLoadedState(raw) {
  validateLibrary(raw);
  const validFilter = ["all", "needs_practice", "mastered", "no_quiz"].includes(raw.libraryFilter)
    ? raw.libraryFilter
    : "all";
  const validSort = ["recent", "name", "mastery"].includes(raw.librarySort)
    ? raw.librarySort
    : "recent";
  const validFont = ["sm", "md", "lg", "xl"].includes(raw.readingFontSize)
    ? raw.readingFontSize
    : "md";
  const validPdfMode = ["original", "fit", "text"].includes(raw.pdfMode) ? raw.pdfMode : "original";
  const validPdfZoom = "100%";
  const validPdfEffect = ["slide", "cover", "none"].includes(raw.pdfEffect)
    ? raw.pdfEffect
    : "slide";
  const validSortDir = raw.librarySortDir === 1 ? 1 : -1;
  const selectedExists = raw.materials.some((m) => m.id === raw.selectedMaterialId);
  return {
    ...createDefaultState(),
    generation: raw.generation,
    revision: raw.revision,
    nextMaterialId: raw.nextMaterialId,
    materials: raw.materials,
    selectedMaterialId: selectedExists ? raw.selectedMaterialId : raw.materials[0]?.id || null,
    readingFontSize: validFont,
    pdfMode: validPdfMode,
    pdfZoom: validPdfZoom,
    pdfEffect: validPdfEffect,
    pdfNight: raw.pdfNight === true,
    libraryFilter: validFilter,
    librarySort: validSort,
    librarySortDir: validSortDir,
    libraryQuery: typeof raw.libraryQuery === "string" ? raw.libraryQuery : "",
  };
}

// 保存前核对最近一次读取的内容，避免其他窗口的更改被覆盖。
let lastStored = null;

function checkStoredLibrary() {
  if (window.localStorage.getItem(STORAGE_KEY) !== lastStored) {
    throw new Error(STORAGE_CONFLICT);
  }
}

function loadInitialState() {
  if (isPreviewMode()) {
    return createDefaultState();
  }
  lastStored = null;
  try {
    lastStored = window.localStorage.getItem(STORAGE_KEY);
    return lastStored === null
      ? createDefaultState()
      : validateLoadedState(parseCheckedJson(lastStored, "本地资料库"));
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
let cleanupPending = false;
const pendingImages = new Map();
let originalState = null;
let parkedSession = null;

// 首次保存失败后放弃也可能留下图片，此时还没有清单。跨窗口引用由同一把锁保护。
if (!state.loadError && !isSessionOnly()) {
  cleanupMedia();
}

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

function encodeLibrary(candidate) {
  // 写入前先按启动时的规则验证，避免新数据使整个本地资料库无法重读。
  validateLibrary(candidate);
  const {
    version,
    generation,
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
  return JSON.stringify({
    version,
    generation,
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
}

function writeLibrary(candidate) {
  if (isSessionOnly(candidate)) {
    return;
  }
  const payload = encodeLibrary(candidate);
  checkStoredLibrary();
  window.localStorage.setItem(STORAGE_KEY, payload);
  lastStored = payload;
}

function saveError(err) {
  return err instanceof DOMException
    ? "本地存储空间不足或处于受限模式，当前改动仅保留在内存中。"
    : err.message;
}

function releaseImages() {
  for (const release of pendingImages.values()) {
    release();
  }
  pendingImages.clear();
}

// 清单损坏或已被其他窗口修改时，不推断哪些图片可以清理。
async function cleanStoredImages(candidates) {
  checkStoredLibrary();
  const materials = lastStored === null
    ? []
    : validateLoadedState(parseCheckedJson(lastStored, "本地资料库")).materials;
  await discardUnusedMedia(materials, candidates);
}

function cleanupMedia() {
  cleanupPending = false;
  void withMediaLock(() => cleanStoredImages()).catch(() => notify({ reason: "cleanup-error" }));
}

// 仅允许在同一把图片锁内重试未提交的图文导入。普通同步保存不能越过图片核对。
function persistNow(imagesChecked = false) {
  if (state.loadError || (pendingImages.size && !imagesChecked)) {
    return false;
  }
  if (saveTimer === null && !state.storageError) {
    return true;
  }
  window.clearTimeout(saveTimer);
  saveTimer = null;
  try {
    writeLibrary(state);
    releaseImages();
    state = { ...state, storageError: null };
    if (cleanupPending) {
      cleanupMedia();
    }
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

function prepareLibrarySwitch() {
  if (!state.loadError && !isSessionOnly() && !persistNow()) {
    return "当前改动尚未保存，请重试保存后再切换。";
  }
  return "";
}

export function switchLibraryPlatform(platform) {
  if (libraryPlatform === platform) {
    return "";
  }
  const error = prepareLibrarySwitch();
  if (error) {
    return error;
  }
  // 两端的原资料库和演示数据成对暂存，只有桌面端可以读写本地资料库。
  const previous = { state, originalState, platform: libraryPlatform };
  libraryPlatform = platform;
  state = parkedSession?.state ?? loadInitialState();
  originalState = parkedSession?.originalState ?? null;
  parkedSession = previous;
  notify({ reason: "reset" });
  return "";
}

// 桌面端确认落盘的普通作答草稿可恢复，笔记草稿和会话内编辑则会随窗口关闭丢失。
function hasVolatileEdits(library, platform = libraryPlatform) {
  if (!library) {
    return false;
  }
  if (Object.keys(library.noteDrafts).length || library.sessionEdits) {
    return true;
  }
  // 演示题库自带的草稿可随时重新载入，无需在未编辑的场景中提示丢失。
  if (library.demoPreview && library.revision === 0) {
    return false;
  }
  const temporary = platform === "web" || params.get("preview") === "1" || library.demoPreview;
  return library.materials.some((material) =>
    getMaterialQuizzes(material).some((quiz) =>
      Object.values(quiz.answers ?? {}).some(
        (record) => record.retrying || (temporary && hasAnswerDraft(record)),
      ),
    ),
  );
}

export function discardsDemoChanges(mode) {
  if (!state.demoPreview || mode === state.demoPreview || mode === "error") {
    return false;
  }
  if (state.demoPreview === "error" && mode === state.resumeDemo) {
    return false;
  }
  return state.revision > 0 || hasVolatileEdits(state);
}

window.addEventListener("beforeunload", (event) => {
  if (saveTimer !== null) {
    persistNow();
  }
  if (
    hasVolatileEdits(state) ||
    hasVolatileEdits(originalState) ||
    hasVolatileEdits(parkedSession?.state, parkedSession?.platform) ||
    hasVolatileEdits(parkedSession?.originalState, parkedSession?.platform) ||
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
    } else if (["notes", "annotation", "answer"].includes(options.reason)) {
      state = { ...state, sessionEdits: true };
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

export async function retryPersist() {
  if (state.loadError) {
    state = loadInitialState();
    notify({ reason: "reset" });
    return !state.loadError;
  }
  if (!pendingImages.size) {
    return persistNow();
  }
  const generation = state.generation;
  try {
    return await withMediaLock(async () => {
      if (state.generation !== generation || !pendingImages.size) {
        return state.generation === generation && saveStatus() === "saved";
      }
      checkStoredLibrary();
      const materials = state.materials.filter((m) => pendingImages.has(m.id));
      await persistMedia(materials, false);
      if (state.generation !== generation) {
        return false;
      }
      return persistNow(true);
    });
  } catch (error) {
    if (state.generation === generation) {
      state = { ...state, storageError: saveError(error) };
      notify({ reason: "storage" });
    }
    return false;
  }
}

export function getMaterialById(id) {
  return state.materials.find((m) => m.id === id) || null;
}

export function getMaterialQuizzes(material) {
  return material?.quizzes ?? [];
}

export function getActiveQuiz(material) {
  const quizzes = getMaterialQuizzes(material);
  if (!quizzes.length) {
    return null;
  }
  return quizzes.find((q) => q.id === material.activeQuizId) ?? quizzes[0];
}

export function getQuizSummary(quiz) {
  const total = quiz?.questions?.length ?? 0;
  const records = Object.values(quiz?.answers || {});
  const submitted = records.filter((record) => record.submitted != null);
  const completed = submitted.length;
  const mastered = submitted.filter((record) => record.result === "correct").length;
  const pendingEval = submitted.filter(
    (record) => record.result === "pending_eval" && !record.retrying,
  ).length;
  const mistakes = submitted.filter((record) => record.result === "wrong").length;
  const hasDraft = records.some(hasAnswerDraft);
  const ratio = total > 0 ? Math.round((mastered / total) * 100) : 0;
  const finished = total > 0 && mastered === total && !hasDraft;
  return { total, completed, mastered, pendingEval, mistakes, hasDraft, ratio, finished };
}

export function getPracticeSummary(material, { activeOnly = false } = {}) {
  const quizzes = getMaterialQuizzes(material);
  if (activeOnly) {
    const active = getActiveQuiz(material);
    return { ...getQuizSummary(active), quizCount: quizzes.length };
  }
  let total = 0;
  let completed = 0;
  let mastered = 0;
  let pendingEval = 0;
  let mistakes = 0;
  let hasDraft = false;
  for (const quiz of quizzes) {
    const s = getQuizSummary(quiz);
    total += s.total;
    completed += s.completed;
    mastered += s.mastered;
    pendingEval += s.pendingEval;
    mistakes += s.mistakes;
    hasDraft = hasDraft || s.hasDraft;
  }
  const ratio = total > 0 ? Math.round((mastered / total) * 100) : 0;
  const finished = total > 0 && mastered === total && !hasDraft;
  return {
    total,
    completed,
    mastered,
    pendingEval,
    mistakes,
    hasDraft,
    ratio,
    finished,
    quizCount: quizzes.length,
  };
}

function updateActiveQuiz(material, updater) {
  const quizzes = getMaterialQuizzes(material);
  if (!quizzes.length) {
    return material;
  }
  const active = getActiveQuiz(material);
  const nextQuizzes = quizzes.map((quiz) => (quiz.id === active.id ? updater(quiz) : quiz));
  return syncActiveQuizFields({ ...material, activeQuizId: active.id, quizzes: nextQuizzes });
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
  return changeStudyPosition(material, clamped, material.practice);
}

export function setPracticePosition(materialId, group, number, { persist = true } = {}) {
  const material = getMaterialById(materialId);
  // 替换题库或切换演示场景后，旧题卡的同一题号不能修改新题库。
  if (!material || !group || group.questions[0] !== material.questions[group.first - 1]) {
    return false;
  }
  const previous = material.practice;
  const practice = selectPractice(previous, group, number);
  const index = group.index ?? material.selectedSectionIndex;
  if (!practice || (practice === previous && index === material.selectedSectionIndex)) {
    return false;
  }
  return changeStudyPosition(material, index, practice, persist);
}

// 跨节跳题时，阅读小节和练习位置在同一份快照中生效。
function changeStudyPosition(material, index, practice, persist = true) {
  const base = updateActiveQuiz(material, (quiz) => ({ ...quiz, practice }));
  const next = {
    ...base,
    ...studyPosition(base, index, practice),
    updatedAt: Date.now(),
  };
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) => (m === material ? next : m)),
    }),
    { persist, reason: "section" },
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
  const section = material?.sections[sectionIndex];
  if (!section || !quote.trim() || !["highlight", "underline"].includes(style)) {
    return false;
  }
  const location = range ?? uniqueRange(section.paragraphs, quote.trim());
  if (!validRange(section, location)) {
    return false;
  }
  const selection = markSelection(material, sectionIndex, style, location);
  const highlights = selection.toggle();
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) => (m.id === materialId ? { ...m, highlights } : m)),
    }),
    { persist: true, reason: "annotation" },
  );
  return !selection.active;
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
          const existing = m.notes.find((n) => n.id === noteId);
          // 修改笔记正文时保留原摘录及其区间，首尾空白也占用原文位置。
          const source = existing ?? {
            id: noteId,
            sectionIndex: noteData.sectionIndex,
            sectionTitle: m.sections[noteData.sectionIndex]?.title || m.sections[0].title,
            quote: noteData.quote ?? "",
            range: noteData.range,
            area: noteData.area ?? null,
          };
          const nextNote = { ...source, content, updatedAt: formatNowLabel() };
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

// 撤销只恢复这次删除的集合和对应草稿，保留期间的翻页、作答及其余修改。
export function removeReadingEntry(materialId, id, kind) {
  const material = getMaterialById(materialId);
  const collection = kind === "mark" ? "highlights" : "notes";
  const target = material?.[collection].find((item) => item.id === id);
  if (!target || state.loadError) {
    return null;
  }
  const { generation } = state;
  const key = kind === "note" ? makeNoteDraftKey({ materialId, id }) : null;
  const draft = key && state.noteDrafts[key];
  const remaining = material[collection].filter((item) => item !== target);
  function commit(items, restore) {
    updateState(
      (prev) => {
        const noteDrafts = { ...prev.noteDrafts };
        if (draft) {
          if (restore) {
            noteDrafts[key] = draft;
          } else {
            delete noteDrafts[key];
          }
        }
        return {
          ...prev,
          noteDrafts,
          materials: prev.materials.map((m) =>
            m.id === materialId ? { ...m, [collection]: items, updatedAt: Date.now() } : m,
          ),
        };
      },
      { persist: true, reason: restore ? "annotation-undo" : kind === "note" ? "notes" : "annotation" },
    );
  }
  commit(remaining, false);
  return {
    target,
    undo() {
      // 换库、同类记录被改写或操作已撤销时，不能用旧快照覆盖新内容。
      if (
        generation !== state.generation || state.loadError ||
        getMaterialById(materialId)?.[collection] !== remaining || (key && state.noteDrafts[key])
      ) {
        return false;
      }
      commit(material[collection], true);
      return true;
    },
  };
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
        return updateActiveQuiz(m, (quiz) => {
          const current = quiz.answers[questionNumber] || {
            submitted: null,
            draft: null,
            result: null,
            retrying: false,
            blankResults: null,
            lockedBlanks: null,
            history: [],
          };
          return {
            ...quiz,
            answers: {
              ...quiz.answers,
              [questionNumber]: { ...current, draft },
            },
          };
        });
      }),
    }),
    { persist: true, reason: "draft" },
  );
}

export function submitQuestion(materialId, questionNumber, value, options = {}) {
  const mat = getMaterialById(materialId);
  const question = mat?.questions.find((q) => q.number === questionNumber);
  const previous = mat?.answers[questionNumber];
  const skipped = Boolean(options.skipped);
  if (
    !question ||
    (previous?.submitted != null && !previous.retrying) ||
    !validAnswerValue(question, value)
  ) {
    return null;
  }

  const isObjective = ["single_choice", "multiple_choice", "fill_blank"].includes(question.type);
  if (skipped && isObjective) {
    return null;
  }

  let result = skipped ? "wrong" : "pending_eval";
  let blankResults = null;
  if (isObjective) {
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
        const nextMaterial = updateActiveQuiz(m, (quiz) => {
          const existing = quiz.answers[questionNumber] || {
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
            ...quiz,
            answers: {
              ...quiz.answers,
              [questionNumber]: {
                ...existing,
                submitted: value,
                draft: skipped ? "" : value,
                ...(isObjective ? {} : { skipped }),
                result,
                blankResults,
                lockedBlanks: null,
                retrying: false,
                history: nextHistory,
              },
            },
          };
        });
        return { ...nextMaterial, updatedAt: Date.now() };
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
        const nextMaterial = updateActiveQuiz(m, (quiz) => ({
          ...quiz,
          answers: {
            ...quiz.answers,
            [questionNumber]: {
              ...existing,
              result,
              retrying: false,
            },
          },
        }));
        return { ...nextMaterial, updatedAt: Date.now() };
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
        return updateActiveQuiz(m, (quiz) => ({
          ...quiz,
          answers: {
            ...quiz.answers,
            [questionNumber]: {
              ...existing,
              draft: isSkippedAnswer(existing) ? "" : existing.draft,
              retrying: true,
              lockedBlanks: lockCorrect ? existing.blankResults.map(Boolean) : null,
            },
          },
        }));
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
        return updateActiveQuiz(m, (quiz) => ({
          ...quiz,
          answers: {
            ...quiz.answers,
            [questionNumber]: {
              ...existing,
              draft: isSkippedAnswer(existing) ? "" : existing.submitted,
              lockedBlanks: null,
              retrying: false,
            },
          },
        }));
      }),
    }),
    { persist: true, reason: "answer" },
  );
}

// 图片写完时操作可能已取消。只回收这次新增且无人引用的图片。
export function commitWithMedia({ materials, isCurrent, commit }) {
  return withMediaLock(async () => {
    if (!isCurrent()) {
      return;
    }
    const added = await persistMedia(materials, isSessionOnly(), { isCurrent });
    let committed = false;
    try {
      committed = isCurrent() && commit();
    } finally {
      if (!committed && added?.size) {
        await cleanStoredImages(added).catch(() => notify({ reason: "cleanup-error" }));
      }
    }
  });
}

function readTextbook(input) {
  const { fileName, format, rawText, reuseBook, sections: suppliedSections } = input;
  let sections;
  let bookTitle = input.title.trim() || input.bookTitle;
  let finalFileName = fileName;
  let finalFormat = format || "TXT";

  // 教材内容与图片引用只读，进度、标注、笔记和作答始终按资料独立创建。
  if (reuseBook) {
    sections = reuseBook.sections;
    bookTitle = bookTitle || reuseBook.title;
    finalFileName = reuseBook.fileName;
    finalFormat = reuseBook.format;
  } else if (suppliedSections?.length) {
    sections = suppliedSections;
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

function readQuizzesInput(input, materialBase) {
  const entries = [];
  if (Array.isArray(input.quizzes)) {
    for (const item of input.quizzes) {
      if (!item) {
        continue;
      }
      if (Array.isArray(item.questions) && item.questions.length) {
        entries.push({
          fileName: item.quizFileName || item.fileName || "配套题库.json",
          questions: item.questions.map((q) => ({ ...q })),
        });
      } else if (item.quizFileName || item.rawQuizJson) {
        const parsedQuiz = parseQuizJson(item.rawQuizJson, item.quizFileName);
        if (parsedQuiz.error) {
          throw new Error(parsedQuiz.error);
        }
        if (parsedQuiz.questions.length) {
          entries.push({
            fileName: item.quizFileName || "配套题库.json",
            questions: parsedQuiz.questions,
          });
        }
      }
    }
  } else {
    const single = readQuiz(input);
    if (single.questions.length) {
      entries.push({
        fileName: single.quizFileName || "配套题库.json",
        questions: single.questions,
      });
    }
  }
  return entries.map((entry, index) => ({
    id: `quiz-${index + 1}`,
    fileName: entry.fileName,
    questions: entry.questions,
    answers: {},
    practice: initialPractice({ ...materialBase, questions: entry.questions }),
  }));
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
    const base = {
      id,
      ...readTextbook(input),
      ...(input.bookTitle ? { bookTitle: input.bookTitle } : {}),
      ...(input.author ? { author: input.author } : {}),
      ...(bookDigest === undefined ? {} : { bookDigest }),
      updatedAt: Date.now(),
      selectedSectionIndex: 0,
      highlights: [],
      notes: [],
    };
    const quizzes = readQuizzesInput(input, base);
    material = syncActiveQuizFields({
      ...base,
      quizzes,
      activeQuizId: quizzes[0]?.id ?? null,
      nextQuizId: quizzes.length + 1,
    });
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

  // 图片与引用在释放跨窗口锁前一同落盘，不能把清单推迟到防抖计时器。
  if (
    !isSessionOnly() &&
    material.sections.some((section) => section.image || section.images?.length) &&
    !persistNow()
  ) {
    pendingImages.set(material.id, reserveMedia(material));
  }
  return { material, error: null };
}

export function removeMaterial(materialId) {
  updateState((prev) => {
    if (!isSessionOnly(prev)) {
      cleanupPending = true;
    }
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

export function setActiveQuiz(materialId, quizId, { persist = true } = {}) {
  const current = getMaterialById(materialId);
  if (!current) {
    return false;
  }
  const quizzes = getMaterialQuizzes(current);
  if (!quizzes.some((q) => q.id === quizId) || current.activeQuizId === quizId) {
    return false;
  }
  const next = syncActiveQuizFields({
    ...current,
    quizzes,
    activeQuizId: quizId,
    updatedAt: Date.now(),
  });
  updateState(
    (prev) => ({
      ...prev,
      materials: prev.materials.map((m) => (m === current ? next : m)),
    }),
    { persist, reason: "quiz-switch" },
  );
  return true;
}

// 同教材已有的题库和本次先选中的题库都参与比对。用户确认之前不分配编号或改变进度。
export function planQuizAdditions(material, items) {
  const existing = material ? getMaterialQuizzes(material) : [];
  const unique = [];
  const duplicates = [];
  for (const item of items) {
    const matches = (quiz) => sameQuizContent(quiz.questions, item.questions);
    const original = existing.find(matches) ?? unique.find(matches);
    if (original) {
      duplicates.push({ item, original });
    } else {
      unique.push(item);
    }
  }
  return { unique, duplicates };
}

export function addQuizzes(materialId, items, { activate = true } = {}) {
  const current = getMaterialById(materialId);
  if (!current) {
    return { added: [], count: 0, error: "原教材已移除，请重新选择。" };
  }
  if (!Array.isArray(items) || !items.length) {
    return { added: [], count: 0, error: "请选择至少一份有效的 JSON 题库。" };
  }
  const existing = getMaterialQuizzes(current);
  let ordinal = current.nextQuizId;
  if (!Number.isSafeInteger(ordinal + items.length)) {
    return { added: [], count: 0, error: "这本教材的题库编号已用完。" };
  }
  const added = [];
  for (const item of items) {
    const fileName = item.quizFileName || item.fileName || "配套题库.json";
    let questions;
    if (Array.isArray(item.questions)) {
      if (!item.questions.length) {
        return { added: [], count: 0, error: "题库中没有题目，请至少填写一道题。" };
      }
      questions = item.questions.map((q) => ({ ...q }));
    } else {
      const parsed = parseQuizJson(item.rawQuizJson, fileName);
      if (parsed.error) {
        return { added: [], count: 0, error: parsed.error };
      }
      questions = parsed.questions;
    }
    added.push({
      id: `quiz-${ordinal++}`,
      fileName,
      questions,
      answers: {},
      practice: initialPractice({ ...current, questions }),
    });
  }
  const nextQuizzes = [...existing, ...added];
  const next = syncActiveQuizFields({
    ...current,
    quizzes: nextQuizzes,
    nextQuizId: ordinal,
    activeQuizId: activate || !current.activeQuizId ? added[0].id : current.activeQuizId,
    updatedAt: Date.now(),
  });
  updateState(
    (prev) => ({
      ...prev,
      revision: prev.revision + 1,
      materials: prev.materials.map((m) => (m === current ? next : m)),
    }),
    { persist: true, reason: "quiz-add" },
  );
  return { added, count: added.reduce((sum, q) => sum + q.questions.length, 0), error: null };
}

export function addQuiz(materialId, item) {
  return addQuizzes(materialId, [item]);
}

export function removeQuiz(materialId, quizId) {
  const current = getMaterialById(materialId);
  if (!current) {
    return false;
  }
  const quizzes = getMaterialQuizzes(current);
  const idx = quizzes.findIndex((q) => q.id === quizId);
  if (idx === -1) {
    return false;
  }
  const remaining = quizzes.filter((q) => q.id !== quizId);
  const nextActiveId =
    current.activeQuizId === quizId
      ? (remaining[Math.min(idx, remaining.length - 1)]?.id ?? null)
      : current.activeQuizId;
  const next = syncActiveQuizFields({
    ...current,
    // 保留 nextQuizId，即使移除最大编号也不复用。
    quizzes: remaining,
    activeQuizId: nextActiveId,
    updatedAt: Date.now(),
  });
  updateState(
    (prev) => ({
      ...prev,
      revision: prev.revision + 1,
      materials: prev.materials.map((m) => (m === current ? next : m)),
    }),
    { persist: true, reason: "quiz-remove" },
  );
  return true;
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
  const quizzes = getMaterialQuizzes(current);
  if (!quizzes.length) {
    return addQuiz(materialId, { quizFileName, questions: parsed.questions });
  }
  if (isSameQuiz(current, parsed.questions, quizFileName)) {
    return { count: parsed.questions.length, error: null };
  }
  const active = getActiveQuiz(current);
  const next = syncActiveQuizFields({
    ...current,
    quizzes: quizzes.map((q) =>
      q.id === active.id
        ? {
            ...q,
            fileName: quizFileName || "配套题库.json",
            questions: parsed.questions,
            answers: {},
            practice: initialPractice({ ...current, questions: parsed.questions }),
          }
        : q,
    ),
    activeQuizId: active.id,
    updatedAt: Date.now(),
  });
  updateState((prev) => ({
    ...prev,
    revision: prev.revision + 1,
    materials: prev.materials.map((m) => (m === current ? next : m)),
  }));
  return { count: parsed.questions.length, error: null };
}

// 场景身份与资料数量无关。只有明确重置才重建当前场景。
export function switchDemoPreview(mode, { reset = false } = {}) {
  if (reset && !state.demoPreview) {
    return "请先进入演示预览。";
  }
  if (!reset && state.demoPreview === mode) {
    return "";
  }
  const error = prepareLibrarySwitch();
  if (error) {
    return error;
  }
  if (mode === null) {
    state = originalState;
    originalState = null;
    notify({ reason: "reset" });
    return "";
  }
  if (!originalState) {
    originalState = state;
  }
  if (mode === "error") {
    // 异常只暂时遮住当前演示。从个人库直接进入时，使用独立的空白演示。
    const demo = state.demoPreview ? state : createDefaultState();
    state = {
      ...demo,
      resumeDemo: demo.demoPreview ?? "empty",
      demoPreview: mode,
      simulatedError: true,
    };
  } else if (!reset && state.demoPreview === "error" && mode === state.resumeDemo) {
    state = { ...state, demoPreview: mode, resumeDemo: null, simulatedError: false };
  } else {
    const materials = mode === "seeded" ? createSeedMaterials() : [];
    state = {
      ...createDefaultState(),
      demoPreview: mode,
      materials,
      selectedMaterialId: materials[0]?.id ?? null,
    };
  }
  notify({ reason: "state" });
  return "";
}
