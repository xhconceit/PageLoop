export const fileTabs = [
  { value: "all", label: "全部文件", content: "项目计划、会议记录" },
  { value: "favorites", label: "已收藏", content: "项目计划" },
  { value: "recent", label: "最近", content: "会议记录" },
];

export const appearanceTabs = [
  { value: "layout", label: "布局", content: "双栏布局" },
  { value: "color", label: "颜色", content: "跟随系统" },
  { value: "font", label: "字体", content: "默认字体" },
];

export const segmentedStates = ["可用", "部分禁用", "全部禁用"] as const;
export const segmentedDirections = [
  { orientation: "horizontal", label: "横排" },
  { orientation: "vertical", label: "竖排" },
] as const;
