export const STAGES = [
  {
    key: "terraform",
    label: "行星塑形",
    track: "terraform",
    target: 24,
    objective: "把温度、水量、大气与地质拉回稳定窗口，给生命留下长期生境。",
  },
  {
    key: "microbes",
    label: "微生物纪",
    track: "microbes",
    target: 28,
    objective: "孕育不同代谢路线，让微生物在多个生态位里站稳脚跟。",
  },
  {
    key: "ecosystems",
    label: "复杂生态",
    track: "ecosystems",
    target: 32,
    objective: "让竞争、共生和海陆边界形成真正的食物网与生态梯度。",
  },
  {
    key: "intelligence",
    label: "智慧萌芽",
    track: "intelligence",
    target: 36,
    objective: "推动主导谱系获得群居、工具、记忆与长期协作能力。",
  },
  {
    key: "civilization",
    label: "行星文明",
    track: "civilization",
    target: 42,
    objective: "让文明跨过历法、城邦、工业与全球协调的门槛。",
  },
  {
    key: "interstellar",
    label: "星际跃迁",
    track: "interstellar",
    target: 48,
    objective: "让文明掌握轨道工程、远航技术和跨星播种能力。",
  },
];

export const TURN_LIMIT = 40;
export const TIME_LIMIT_YEARS = 3200;
export const PLANET_SHAPING_YEARS = 120;
export const DEFAULT_SIMULATION_YEARS = 32;
export const MAX_SELECTED_ACTIONS = 1;

export const PROGRESS_LABELS = {
  terraform: "塑形进度",
  microbes: "微生物进度",
  ecosystems: "生态进度",
  intelligence: "智慧进度",
  civilization: "文明进度",
  interstellar: "跃迁进度",
};

export function getStageByIndex(stageIndex) {
  return STAGES[Math.min(STAGES.length - 1, Math.max(0, stageIndex))];
}

export function getNextStage(stageIndex) {
  return STAGES[stageIndex + 1] ?? null;
}
