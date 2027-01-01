import { buildSnapshotSummary, createBackup, readBackupFile } from "./backup-zip.js";
import {
  normalizeMaterialQuizzes,
  PDF_GROUPING_VERSION,
  snapshotOptions,
  syncActiveQuizFields,
  validateLibrary,
  validateMaterial,
  validatePreviousGenerations,
  validRange,
} from "./library-data.js";
import {
  discardUnusedMedia,
  persistMedia,
  reserveMedia,
  verifyMedia,
  withMediaLock,
} from "./media.js";
import {
  groupQuestions,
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

export { gradeObjectiveAnswer, isSameQuiz, parseQuizJson, parseTextbookText, readBackupFile };

export const STORAGE_CONFLICT =
  "其他窗口已修改资料库。已暂停写入，请先保留本窗口中未保存的内容，再重新打开应用。";
const STORAGE_KEY = "pageloop-state-v2";
const ACTIVE_KEY = "pageloop-active-v1";
const FAILED_RECOVERY_KEY = "pageloop-failed-recovery-v1";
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
  const normalized = list.map((material) => normalizeMaterialQuizzes(material));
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
  const normalized = list.map((material) => normalizeMaterialQuizzes(material));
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
    pendingRecovery: null,
    recoveryFailed: false,
    checkingRecovery: false,
    recoveredBanner: null,
    storageError: null,
    // 会话级内存态（不写入 localStorage）
    noteDrafts: {},
    backupState: { phase: "idle", summary: null, message: "" },
    previousGenerations: [],
  };
}

function recoveryReceipt(raw, generation) {
  const pendingRecovery = raw.pendingRecovery ?? null;
  if (
    pendingRecovery !== null &&
    (pendingRecovery.generation !== generation ||
      raw.revision !== 0 ||
      !["restore", "rollback"].includes(pendingRecovery.kind))
  ) {
    throw new Error("无法核对资料库切换记录，请保留当前资料。");
  }
  return pendingRecovery;
}

function validateLoadedState(raw) {
  if (raw?.version !== 2) {
    throw new Error("无法识别本地资料库版本。");
  }
  const options = snapshotOptions(raw);
  validateLibrary(raw, options);
  const generation = raw.generation ?? "gen-20261226-r24";
  const previousGenerations = raw.previousGenerations ?? [];
  validatePreviousGenerations(previousGenerations, generation, options);
  const pendingRecovery = recoveryReceipt(raw, generation);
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
    generation,
    pendingRecovery,
    previousGenerations,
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

// 保存前核对最近一次读取的内容，避免旧窗口、旧库或陈旧的 pagehide 覆盖当前资料。
let activeKey = null;
let lastSelector;
let lastStored = null;

function selectedKey(key) {
  if (key === null) {
    return STORAGE_KEY;
  }
  if (!/^pageloop-recovered-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(key)) {
    throw new Error("无法识别当前资料库位置。");
  }
  return key;
}

function currentPayload(recoverDamaged = false) {
  const storage = window.localStorage;
  if (storage.getItem(ACTIVE_KEY) !== lastSelector) {
    throw new Error(STORAGE_CONFLICT);
  }
  // 位置损坏时只比较读到的原值，绝不把未校验的值当作存储键。只允许另建新库。
  if (recoverDamaged && !activeKey && typeof lastSelector === "string") {
    return null;
  }
  if (!activeKey || storage.getItem(activeKey) !== lastStored) {
    throw new Error(STORAGE_CONFLICT);
  }
  return lastStored;
}

function loadInitialState() {
  if (isPreviewMode()) {
    return createDefaultState();
  }
  activeKey = null;
  lastSelector = undefined;
  lastStored = null;
  try {
    lastSelector = window.localStorage.getItem(ACTIVE_KEY);
    const key = selectedKey(lastSelector);
    activeKey = key;
    const raw = window.localStorage.getItem(key);
    lastStored = raw;
    if (raw === null && key !== STORAGE_KEY) {
      throw new Error("未找到已切换的资料库。");
    }
    if (raw === null) {
      return createDefaultState();
    }
    const loaded = validateLoadedState(parseCheckedJson(lastStored, "本地资料库"));
    if (loaded.pendingRecovery) {
      const marker = window.localStorage.getItem(FAILED_RECOVERY_KEY);
      loaded.recoveryFailed = marker === loaded.generation;
      if (!loaded.recoveryFailed && receiptSpace(loaded.generation, marker)) {
        loaded.checkingRecovery = true;
        void inspectPendingRecovery(loaded);
      }
    }
    return loaded;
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
let backupTask = null;

// 首次保存失败后放弃也可能留下图片，此时还没有清单。跨窗口引用由同一把锁保护。
if (!state.loadError && !state.pendingRecovery && !isSessionOnly()) {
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
  return JSON.stringify({
    version,
    pdfGroupingVersion: PDF_GROUPING_VERSION,
    generation,
    pendingRecovery: candidate.pendingRecovery,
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
}

function writeLibrary(candidate, { recoverDamaged = false } = {}) {
  if (isSessionOnly(candidate)) {
    return;
  }
  const payload = encodeLibrary(candidate);
  currentPayload(recoverDamaged);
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
      currentPayload(recoverDamaged);
      storage.setItem(ACTIVE_KEY, key);
      lastSelector = key;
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

function releaseImages() {
  for (const release of pendingImages.values()) {
    release();
  }
  pendingImages.clear();
}

// 写入与回收使用同一份来源清单。逐库隔离解析错误，不能把读取存储失败当作空库。
function mediaInventory() {
  const storage = window.localStorage;
  const libraries = [];
  const damaged = [];
  for (const key of Object.keys(storage)) {
    if (key !== STORAGE_KEY && !key.startsWith("pageloop-recovered-")) {
      continue;
    }
    const raw = storage.getItem(key);
    if (raw === null) {
      continue;
    }
    try {
      libraries.push(validateLoadedState(parseCheckedJson(raw, "本地资料库")));
    } catch {
      damaged.push([key, raw]);
    }
  }
  return { libraries, damaged };
}

async function cleanStoredImages(candidates) {
  if (!candidates) {
    const storage = window.localStorage;
    // 新用户本来就没有清单。旧窗口读过的清单突然消失或变更时，不能把它当作空库。
    if (storage.getItem(ACTIVE_KEY) !== lastSelector || storage.getItem(activeKey) !== lastStored) {
      return;
    }
  }
  await discardUnusedMedia(mediaInventory(), candidates);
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

export function librarySwitchBlocker() {
  if (state.pendingRecovery) {
    return "请先重新启动并验证资料库。";
  }
  return backupTask ? "请先完成或取消当前备份。" : "";
}

function prepareLibrarySwitch() {
  const blocker = librarySwitchBlocker();
  if (blocker) {
    return blocker;
  }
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

export function backupBlocksLeave() {
  return Boolean(
    backupTask ||
      document.querySelector(
        "pl-backup-dialog dialog[open], pl-restore-dialog dialog[open], pl-recovery-view dialog[open]",
      ),
  );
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
    (state.storageError && !state.loadError) ||
    backupBlocksLeave()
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
  if (state.pendingRecovery || (state.loadError && options.persist)) {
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
      currentPayload();
      const materials = state.materials.filter((m) => pendingImages.has(m.id));
      await persistMedia(materials, false, mediaInventory);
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
  if (!material) {
    return [];
  }
  if (Array.isArray(material.quizzes)) {
    return material.quizzes;
  }
  if (material.questions?.length) {
    return [
      {
        id: "quiz-1",
        fileName: material.quizFileName || "配套题库.json",
        questions: material.questions,
        answers: material.answers || {},
        practice: material.practice ?? initialPractice(material),
      },
    ];
  }
  return [];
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
  return changeStudyPosition(material, clamped, material.practice ?? initialPractice(material));
}

export function setPracticePosition(materialId, group, number, { persist = true } = {}) {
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
  if (!target || state.loadError || state.pendingRecovery) {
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
        generation !== state.generation || state.loadError || state.pendingRecovery ||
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

function confirmAnswerPosition(material, questionNumber) {
  const { practice, selectedSectionIndex } = material;
  if (!practice?.alternatePages || practice.independent?.activeGroup) {
    return material;
  }
  const group = groupQuestions(material).byNumber.get(questionNumber);
  if (group?.index !== selectedSectionIndex || !practice.alternatePages[group.pageKey]) {
    return material;
  }
  return { ...material, practice: selectPractice(practice, group, questionNumber) };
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
        const confirmed = confirmAnswerPosition(m, questionNumber);
        const nextMaterial = updateActiveQuiz(confirmed, (quiz) => {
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
            practice: confirmed.practice,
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
        const confirmed = confirmAnswerPosition(m, questionNumber);
        const existing = confirmed.answers[questionNumber];
        if (!existing) {
          return m;
        }
        const nextMaterial = updateActiveQuiz(confirmed, (quiz) => ({
          ...quiz,
          practice: confirmed.practice,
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
        const confirmed = confirmAnswerPosition(m, questionNumber);
        const existing = confirmed.answers[questionNumber];
        if (!existing) {
          return m;
        }
        const q = confirmed.questions.find((item) => item.number === questionNumber);
        const lockCorrect =
          q?.type === "fill_blank" &&
          existing.result === "wrong" &&
          Array.isArray(existing.blankResults) &&
          existing.blankResults.some(Boolean);
        return updateActiveQuiz(confirmed, (quiz) => ({
          ...quiz,
          practice: confirmed.practice,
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
        const confirmed = confirmAnswerPosition(m, questionNumber);
        const existing = confirmed.answers[questionNumber];
        if (!existing) {
          return m;
        }
        return updateActiveQuiz(confirmed, (quiz) => ({
          ...quiz,
          practice: confirmed.practice,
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

function setBackupState(phase, summary = null, message = "") {
  updateState((prev) => ({ ...prev, backupState: { phase, summary, message } }), {
    persist: false,
    reason: "backup",
  });
}

export async function startBackupPrepare(directory) {
  if (backupTask || state.pendingRecovery) {
    return;
  }
  if (!persistNow()) {
    setBackupState("failed", null, "请先完成学习记录保存，再备份资料库。");
    return;
  }
  // 即使本窗口没有待保存的编辑，也要核对其他窗口是否已提交或切换了新库。
  if (!isSessionOnly()) {
    try {
      currentPayload();
    } catch (err) {
      setBackupState("failed", null, saveError(err));
      return;
    }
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
    summary.fileName = `PageLoop-${crypto.randomUUID()}.zip`;
    setBackupState("review", summary);
  } catch (err) {
    if (backupTask !== task) {
      return;
    }
    backupTask = null;
    setBackupState("failed", null, `无法生成备份。${err.message}`);
  }
}

async function reserveBackupFile(directory, name) {
  try {
    await directory.getFileHandle(name);
    throw new Error("备份文件名已被占用。");
  } catch (err) {
    if (err.name !== "NotFoundError") {
      throw err;
    }
  }
  return directory.getFileHandle(name, { create: true });
}

// 写入流在 close 前使用浏览器的临时副本。提交和失败清理都要先确认目标仍是原来的空文件。
async function unchangedPlaceholder(directory, target, initial) {
  const entry = await directory.getFileHandle(initial.name);
  if (!(await target.isSameEntry(entry))) {
    return false;
  }
  const current = await entry.getFile();
  return initial.size === 0 && current.size === 0 && current.lastModified === initial.lastModified;
}

async function writeBackupFile(task, name) {
  const { file, directory } = task;
  if (backupTask !== task) {
    return;
  }
  const target = await reserveBackupFile(directory, name);
  let initial;
  let stream;
  let committed = false;
  try {
    initial = await target.getFile();
    if (initial.size || initial.name !== name) {
      throw new Error("备份目标已更改。");
    }
    if (backupTask !== task) {
      return;
    }
    stream = await target.createWritable({ mode: "exclusive" });
    await stream.write(file);
    if (!(await unchangedPlaceholder(directory, target, initial))) {
      throw new Error("备份目标已更改。");
    }
    if (backupTask !== task) {
      return;
    }
    await stream.close();
    committed = true;
  } finally {
    if (!committed) {
      await stream?.abort().catch(() => {});
      try {
        if (!initial || initial.name !== name) {
          task.checkDestination = true;
        } else if (await unchangedPlaceholder(directory, target, initial)) {
          await target.remove();
        }
      } catch (error) {
        task.checkDestination = error.name !== "NotFoundError";
      }
    }
  }
  const written = await target.getFile();
  if (written.size !== file.size || !(await target.isSameEntry(await directory.getFileHandle(name)))) {
    throw new Error("备份文件已更改");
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
      await navigator.locks.request(`pageloop-backup-${summary.fileName}`, () =>
        writeBackupFile(task, summary.fileName),
      );
      if (backupTask === task) {
        setBackupState("complete", summary, "备份已导出到所选文件夹。");
      }
    } catch {
      if (backupTask === task) {
        setBackupState(
          "failed",
          summary,
          task.checkDestination
            ? "备份未完成，未能确认目标文件状态。请核对文件夹中的同名文件后重试。"
            : "无法写入或核对备份。请检查同名文件、文件夹权限和可用空间后重试。",
        );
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
    link.download = summary.fileName;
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

function prepareRecovery(target, expected) {
  const damaged = state.simulatedError;
  if (state.pendingRecovery && !state.recoveryFailed) {
    throw new Error("请先重新启动并验证资料库。");
  }
  if (!["rollback", "restore"].includes(target.kind)) {
    throw new Error("未能确认切换来源，请重新预检。");
  }
  if ((!damaged && state.storageError) || backupTask || Object.keys(state.noteDrafts).length) {
    throw new Error("请先处理保存错误、未确认的笔记或备份任务。");
  }
  if (
    state.pendingRecovery !== expected.pendingRecovery ||
    state.generation !== expected.generation ||
    state.revision !== expected.revision ||
    state.nextMaterialId !== expected.nextMaterialId
  ) {
    throw new Error("当前资料库已更改，请重新预检。");
  }
  validateLibrary(target);
  const createdAt = new Date().toISOString();
  const previous = {
    ...buildSnapshotSummary(state.materials, state.revision, createdAt),
    generation: state.generation,
    revision: state.revision,
    nextMaterialId: state.nextMaterialId,
    materials: state.materials,
  };
  const generation = crypto.randomUUID();
  return {
    ...state,
    demoPreview: state.demoPreview === "error" ? "recovered" : state.demoPreview,
    loadError: null,
    storageError: null,
    simulatedError: false,
    previousGenerations: damaged ? [] : [previous, ...state.previousGenerations],
    generation,
    pendingRecovery: { generation, kind: target.kind },
    recoveryFailed: false,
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
}

// 失败回执与资料分开，避免验证失败时改写新库。已有旧回执可复用同一份空间。
function receiptSpace(generation, current) {
  return current === null
    ? FAILED_RECOVERY_KEY.length + generation.length
    : Math.max(0, generation.length - current.length);
}

export async function checkRecoverySpace(target, expected) {
  const candidate = prepareRecovery(target, expected);
  if (target.kind === "rollback") {
    await verifyMedia(target.materials, isSessionOnly(candidate));
  } else {
    await persistMedia(target.materials, isSessionOnly(candidate), mediaInventory, { probe: true });
  }
  if (isSessionOnly(candidate)) {
    return;
  }
  // 实测 localStorage 增量所需空间。探针只含空格，不写入候选数据或改动活动库。
  try {
    const payload = encodeLibrary(candidate);
    const old = currentPayload(state.simulatedError);
    const nextKey = state.simulatedError ? `pageloop-recovered-${candidate.generation}` : activeKey;
    const previousLength = old && !state.simulatedError ? old.length + activeKey.length : 0;
    const selectorLength = state.simulatedError
      ? nextKey.length + (lastSelector === null ? ACTIVE_KEY.length : -lastSelector.length)
      : 0;
    const reserve = receiptSpace(
      candidate.generation,
      window.localStorage.getItem(FAILED_RECOVERY_KEY),
    );
    // 先预留回执，再写资料库，最后切换位置。后一步缩短的值不能抵扣前一步的空间。
    const delta =
      reserve +
      Math.max(0, nextKey.length + payload.length - previousLength) +
      Math.max(0, selectorLength);
    if (delta > 0) {
      const probe = `pageloop-probe-${crypto.randomUUID()}-v1`;
      window.localStorage.setItem(probe, " ".repeat(Math.max(0, delta - probe.length)));
      window.localStorage.removeItem(probe);
    }
  } catch (err) {
    if (err instanceof DOMException || err instanceof RangeError) {
      throw new Error("本地空间不足或存储受限，无法同时保留新旧资料库。请释放空间后重新预检。");
    }
    throw err;
  }
}

// 导入和恢复共用同一个提交区间。图片写完时操作可能已取消，或清单因配额不足而写入失败。
// 在释放锁前只回收本次新增且无人引用的图片，不能删除既有教材或回退点的原件。
export function commitWithMedia({
  materials,
  isCurrent,
  commit,
  sessionOnly = isSessionOnly(),
  verifyOnly = false,
}) {
  return withMediaLock(async () => {
    if (!isCurrent()) {
      return;
    }
    let added;
    if (verifyOnly) {
      await verifyMedia(materials, sessionOnly);
    } else {
      added = await persistMedia(materials, sessionOnly, mediaInventory, { isCurrent });
    }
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

export function commitRecoverySwitch(target, expected, confirmEmpty, isCurrent) {
  return commitWithMedia({
    materials: target.materials,
    isCurrent,
    sessionOnly: isSessionOnly(expected),
    verifyOnly: target.kind === "rollback",
    commit: () => {
      switchToSnapshot(target, expected, confirmEmpty);
      return true;
    },
  });
}

function switchToSnapshot(target, expected, confirmEmpty) {
  const damaged = state.simulatedError;
  if (target.materials.length === 0 && !confirmEmpty) {
    throw new Error("请先确认切换到空库。");
  }
  if (!damaged && !persistNow()) {
    throw new Error("学习记录未保存，请先重试保存。");
  }
  const candidate = prepareRecovery(target, expected);
  let reserved;
  let previous;
  // 写入成功后才替换内存中的资料库，正常库的回退点随同当前库一次写入。
  try {
    if (!isSessionOnly(candidate)) {
      currentPayload(damaged);
      previous = window.localStorage.getItem(FAILED_RECOVERY_KEY);
      if (receiptSpace(candidate.generation, previous)) {
        // 与库代号等长但不相等。即使随后配额耗尽，失败时也能原位写入代号。
        const placeholder = " ".repeat(candidate.generation.length);
        window.localStorage.setItem(FAILED_RECOVERY_KEY, placeholder);
        reserved = placeholder;
      }
    }
    writeLibrary(candidate, { recoverDamaged: damaged });
  } catch (err) {
    if (reserved && window.localStorage.getItem(FAILED_RECOVERY_KEY) === reserved) {
      if (previous === null) {
        window.localStorage.removeItem(FAILED_RECOVERY_KEY);
      } else {
        window.localStorage.setItem(FAILED_RECOVERY_KEY, previous);
      }
    }
    throw new Error(
      err instanceof DOMException
        ? "浏览器空间不足或存储受限，请释放空间后重新预检。"
        : err.message,
    );
  }
  state = candidate;
  notify({ reason: "recovery" });
}

// 旧版切换可能没有预留回执空间。缺少失败标记不能证明库可读，重开时只读核对原件。
// 通过检查仍需用户正式验证，不能提前签收，也不能让迟到的结果覆盖其他切换。
async function inspectPendingRecovery(loaded) {
  let failed = false;
  try {
    await verifyMedia(loaded.materials, false);
    currentPayload();
  } catch {
    failed = true;
  }
  if (state.pendingRecovery === loaded.pendingRecovery && state.checkingRecovery) {
    state = { ...state, checkingRecovery: false, recoveryFailed: failed };
    notify({ reason: "recovery" });
  }
}

// 仅记录失败回执的代号，不重写未能验证的资料库。旧窗口不能修改新一代的验证状态。
function syncVerificationFailure() {
  if (isSessionOnly()) {
    return;
  }
  try {
    currentPayload();
    if (state.recoveryFailed) {
      window.localStorage.setItem(FAILED_RECOVERY_KEY, state.generation);
    } else {
      // 可能是换包或回退后验证成功，之前的失败标记也不再需要。
      window.localStorage.removeItem(FAILED_RECOVERY_KEY);
    }
  } catch {
    // 存储受限时仍保留本窗口的重试、重选和回退入口。
  }
}

export async function verifyRecovery() {
  const receipt = state.pendingRecovery;
  if (state.checkingRecovery) {
    throw new Error("正在检查资料库，请稍候。");
  }
  if (!receipt) {
    throw new Error("未找到待验证的切换记录。");
  }
  try {
    await reopenRecovery(receipt);
  } catch (error) {
    // 保留未签收的回执和新旧两库。仅开放再次预检，普通编辑仍由回执拦截。
    if (state.pendingRecovery === receipt) {
      state = { ...state, recoveryFailed: true };
      syncVerificationFailure();
      notify({ reason: "recovery" });
    }
    throw error;
  }
}

async function reopenRecovery(receipt) {
  const reopened = isSessionOnly()
    ? state
    : validateLoadedState(parseCheckedJson(currentPayload(), "本地资料库"));
  validateLibrary(reopened);
  if (
    reopened.generation !== receipt.generation ||
    reopened.pendingRecovery?.kind !== receipt.kind
  ) {
    throw new Error("资料库切换记录不匹配。");
  }
  // 从刚重开的记录重新取图并校验摘要。验证阶段始终只读，不补写缺失原件。
  await verifyMedia(reopened.materials, isSessionOnly(reopened));
  if (state.pendingRecovery !== receipt) {
    throw new Error("资料库切换记录已更改。");
  }
  const verified = {
    ...reopened,
    pendingRecovery: null,
    recoveryFailed: false,
    recoveredBanner: receipt.kind,
  };
  writeLibrary(verified);
  state = verified;
  syncVerificationFailure();
  notify({ reason: "storage" });
}

export function clearRecoveredBanner() {
  updateState((prev) => ({ ...prev, recoveredBanner: null }), {
    persist: false,
    reason: "storage",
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

function nextQuizOrdinal(quizzes, next = 1) {
  // 旧资料没有预留的下一编号，仍从现存题库推导。
  for (const quiz of quizzes) {
    const match = /^quiz-(\d+)$/.exec(quiz.id);
    if (match) {
      next = Math.max(next, Number(match[1]) + 1);
    }
  }
  return next;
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
  if (state.loadError || state.simulatedError || state.pendingRecovery) {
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
  let ordinal = nextQuizOrdinal(existing, current.nextQuizId);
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
  delete next.sourceIssue;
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
    quizzes: remaining,
    // 删除最高编号后也不复用，避免旧的续答链接落到另一套题库。
    nextQuizId: nextQuizOrdinal(quizzes, current.nextQuizId),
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
  const same = isSameQuiz(current, parsed.questions, quizFileName);
  if (same && !current.sourceIssue) {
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
            ...(same
              ? {}
              : {
                  questions: parsed.questions,
                  answers: {},
                  practice: initialPractice({ ...current, questions: parsed.questions }),
                }),
          }
        : q,
    ),
    activeQuizId: active.id,
    updatedAt: Date.now(),
  });
  delete next.sourceIssue;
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
    if (state.backupState.phase !== "idle") {
      originalState = { ...state, backupState: { phase: "idle", summary: null, message: "" } };
    }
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
      previousGenerations: mode === "seeded" ? createInitialPreviousGenerations() : [],
      materials,
      selectedMaterialId: materials[0]?.id ?? null,
    };
  }
  notify({ reason: "state" });
  return "";
}
