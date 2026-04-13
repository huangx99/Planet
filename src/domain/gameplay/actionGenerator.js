import { roundTo } from "../../core/math.js";
import { createPRNG } from "../../core/random.js";
import { getGuideStatus, getParameterGuide, PARAMETER_GUIDES } from "./parameterGuides.js";
import { PROGRESS_LABELS, getNextStage } from "./constants.js";
import { ISSUER_TYPE_LABELS, scanActionIssuers } from "./actionIssuers.js";
import { compileActionEffectBundle } from "./actionEffectSystem.js";

const PARAMETER_KEYS = ["temperatureC", "water", "atmosphere", "geology", "magneticField", "lifePotential"];

const TITLE_STYLE_CODES = [
  "星码",
  "棱镜",
  "幽界",
  "裂相",
  "零域",
  "灰塔",
  "空桥",
  "黑帆",
  "霜链",
  "光锚",
  "弦井",
  "镜海",
  "穹针",
  "暗潮",
  "环矢",
  "深阈",
  "炽钥",
  "离轴",
  "微塔",
  "异壳",
  "量桥",
  "虚舱",
  "时槽",
  "冷焰",
  "群星",
  "银栈",
  "铁穹",
  "蓝脊",
  "赤窗",
  "暗井",
  "相门",
  "潮汐",
];

const INTENT_VARIANTS = [
  {
    key: "guide",
    titlePrefix: "引导",
    flavor: "以较温和的方式顺着当前趋势修正世界。",
    primaryScale: 0.92,
    progressDelta: 0,
    lineScale: 0.94,
  },
  {
    key: "force",
    titlePrefix: "强推",
    flavor: "不等系统自然收敛，直接把关键过程往目标线上压。",
    primaryScale: 1.14,
    progressDelta: 0.08,
    lineScale: 1.02,
  },
  {
    key: "weave",
    titlePrefix: "编织",
    flavor: "让多个子系统一起起作用，而不是只拉单个参数。",
    primaryScale: 0.88,
    secondaryScale: 1.16,
    progressDelta: 0.04,
    lineScale: 1,
  },
  {
    key: "catalyze",
    titlePrefix: "催化",
    flavor: "优先点燃系统反应速度，接受更高的不确定性。",
    primaryScale: 1.06,
    secondaryScale: 0.94,
    progressDelta: 0.12,
    lineScale: 1.08,
  },
];

const METHOD_VARIANTS = [
  {
    key: "circuit",
    titleSuffix: "回路",
    flavor: "把短期变化尽量闭合成能持续几回合的结构。",
    secondaryScale: 1.08,
    costScale: 0.92,
    nicheScale: 1.06,
  },
  {
    key: "pulse",
    titleSuffix: "脉冲",
    flavor: "用一记高强度脉冲换取立刻可见的转向。",
    secondaryScale: 0.86,
    costScale: 1.08,
    nicheScale: 0.94,
  },
  {
    key: "branch",
    titleSuffix: "枝化",
    flavor: "允许一个变化向多个生态和谱系后果分叉扩散。",
    secondaryScale: 1.14,
    costScale: 1,
    nicheScale: 1.12,
  },
  {
    key: "relay",
    titleSuffix: "接力",
    flavor: "让当前回合先埋下后续数回合的接力点。",
    secondaryScale: 0.98,
    costScale: 0.96,
    nicheScale: 1,
    nextStageScale: 1.18,
  },
];

const SCALE_VARIANTS = [
  {
    key: "fine",
    titleMidfix: "微调",
    flavor: "把影响控制在窄区间内，优先可控性。",
    primaryScale: 0.82,
    secondaryScale: 0.9,
    costScale: 0.76,
    lifeScale: 0.92,
    progressDelta: -0.04,
  },
  {
    key: "deep",
    titleMidfix: "深推",
    flavor: "持续向一个方向深挖，直到系统明显转向。",
    primaryScale: 1.06,
    secondaryScale: 1,
    costScale: 1.02,
    lifeScale: 1,
    progressDelta: 0.04,
  },
  {
    key: "full",
    titleMidfix: "满载",
    flavor: "允许更高负载进入系统，换取更强的即时反馈。",
    primaryScale: 1.16,
    secondaryScale: 1.08,
    costScale: 1.18,
    lifeScale: 1.06,
    progressDelta: 0.08,
  },
  {
    key: "reserve",
    titleMidfix: "预埋",
    flavor: "本回合只兑现一部分，剩余势能留给后续跃迁。",
    primaryScale: 0.88,
    secondaryScale: 0.96,
    costScale: 0.9,
    lifeScale: 0.98,
    progressDelta: 0.02,
    nextStageScale: 1.24,
  },
];

const RISK_VARIANTS = [
  {
    key: "hedged",
    titleTail: "保守案",
    flavor: "优先把损失锁在局部，哪怕推进会慢一点。",
    costScale: 0.78,
    ignoreScale: 0.82,
    progressDelta: -0.05,
    lineScale: 0.96,
  },
  {
    key: "loaded",
    titleTail: "满仓案",
    flavor: "把一切压到当前窗口，争取最大即时收益。",
    costScale: 1.16,
    ignoreScale: 1.08,
    progressDelta: 0.07,
    lineScale: 1.04,
  },
  {
    key: "leveraged",
    titleTail: "透支案",
    flavor: "主动透支环境余量，用未来稳定性交换当前突破。",
    costScale: 1.22,
    ignoreScale: 1.18,
    progressDelta: 0.1,
    lineScale: 1.08,
    nextStageScale: 1.12,
  },
  {
    key: "compounding",
    titleTail: "复利案",
    flavor: "追求连锁反应，让收益和副作用都逐层放大。",
    costScale: 1.08,
    ignoreScale: 1.12,
    progressDelta: 0.06,
    lineScale: 1,
    nextStageScale: 1.08,
  },
];

const OPERATION_LIBRARY = {
  planet: {
    pressure: [
      {
        key: "stabilize",
        titleCode: "回补",
        suffix: "稳态回补",
        flavor: "行星本体正在试图修补已经走偏的物理循环。",
        primaryScale: 1,
        secondaryScale: 0.52,
        costScale: 0.34,
        progressBonus: 0.12,
        lineStat: "resilience",
        ignoreScale: 0.42,
      },
      {
        key: "cascade",
        titleCode: "重编",
        suffix: "级联重编",
        flavor: "放大一个行星级过程，强行把整体趋势拖回中线。",
        primaryScale: 1.22,
        secondaryScale: 0.34,
        costScale: 0.64,
        progressBonus: 0.2,
        lineStat: "resilience",
        ignoreScale: 0.58,
        nextStageScale: 0.16,
      },
    ],
    window: [
      {
        key: "seed",
        titleCode: "铺域",
        suffix: "生境铺底",
        flavor: "把现有稳态沉淀成更厚的长期生境。",
        primaryScale: 0.76,
        secondaryScale: 0.54,
        costScale: 0.26,
        lifeScale: 0.34,
        progressBonus: 0.12,
        lineStat: "vitality",
        ignoreScale: 0,
      },
      {
        key: "expand",
        titleCode: "拓界",
        suffix: "缓冲扩张",
        flavor: "利用稳定窗口为下一层生态和文明留出余量。",
        primaryScale: 0.82,
        secondaryScale: 0.62,
        costScale: 0.32,
        lifeScale: 0.38,
        progressBonus: 0.16,
        lineStat: "complexity",
        nextStageScale: 0.2,
        ignoreScale: 0,
      },
    ],
  },
  environment: {
    pressure: [
      {
        key: "respond",
        titleCode: "纠偏",
        suffix: "应急校准",
        flavor: "环境正在逼迫你先回应最明显的失衡。",
        primaryScale: 0.94,
        secondaryScale: 0.42,
        costScale: 0.28,
        progressBonus: 0.12,
        lineStat: "resilience",
        ignoreScale: 0.46,
      },
      {
        key: "extract",
        titleCode: "榨流",
        suffix: "风险榨取",
        flavor: "趁波动还没彻底失控，强行从危机里压出一段推进。",
        primaryScale: 1.08,
        secondaryScale: 0.24,
        costScale: 0.76,
        progressBonus: 0.22,
        lineStat: "resilience",
        nextStageScale: 0.18,
        ignoreScale: 0.64,
      },
    ],
    window: [
      {
        key: "bloom",
        titleCode: "涌生",
        suffix: "生态扩张",
        flavor: "这是一段少见的顺风窗口，适合把平衡转化成增长。",
        primaryScale: 0.82,
        secondaryScale: 0.58,
        costScale: 0.24,
        lifeScale: 0.38,
        progressBonus: 0.16,
        lineStat: "vitality",
        ignoreScale: 0,
      },
      {
        key: "surge",
        titleCode: "共振",
        suffix: "协同涌现",
        flavor: "多个参数同时踩在顺风区间，足以撬动一次连锁红利。",
        primaryScale: 0.72,
        secondaryScale: 0.68,
        costScale: 0.34,
        lifeScale: 0.44,
        progressBonus: 0.2,
        lineStat: "complexity",
        nextStageScale: 0.22,
        ignoreScale: 0,
      },
    ],
  },
  lineage: {
    pressure: [
      {
        key: "adapt",
        titleCode: "变序",
        suffix: "耐受突变",
        flavor: "这条谱系在请求一次适应性改造，以免被环境压垮。",
        primaryScale: 0.7,
        secondaryScale: 0.42,
        costScale: 0.3,
        progressBonus: 0.12,
        lineStat: "resilience",
        nicheScale: 0.76,
        ignoreScale: 0.54,
      },
      {
        key: "dormancy",
        titleCode: "静眠",
        suffix: "保种休眠",
        flavor: "短期收缩扩张，把资源转成保种和越冬能力。",
        primaryScale: 0.56,
        secondaryScale: 0.26,
        costScale: 0.18,
        progressBonus: 0.08,
        lineStat: "resilience",
        nicheScale: 0.44,
        ignoreScale: 0.4,
      },
    ],
    growth: [
      {
        key: "expand",
        titleCode: "增殖",
        suffix: "群落扩张",
        flavor: "这条谱系想趁顺风期扩大种群和生态覆盖。",
        primaryScale: 0.68,
        secondaryScale: 0.44,
        costScale: 0.36,
        progressBonus: 0.16,
        lineStat: "vitality",
        nicheScale: 1,
        ignoreScale: 0,
      },
      {
        key: "differentiate",
        titleCode: "裂生",
        suffix: "代谢分化",
        flavor: "它不满足于扩张，而是想分出新的功能与层级。",
        primaryScale: 0.58,
        secondaryScale: 0.34,
        costScale: 0.32,
        progressBonus: 0.18,
        lineStat: "complexity",
        nicheScale: 0.88,
        nextStageScale: 0.2,
        ignoreScale: 0,
        minStageIndex: 1,
      },
      {
        key: "organize",
        titleCode: "跃协",
        suffix: "协作跃迁",
        flavor: "谱系内部开始出现更长的分工、记忆与集体行为链。",
        primaryScale: 0.52,
        secondaryScale: 0.38,
        costScale: 0.34,
        progressBonus: 0.2,
        lineStat: "cognition",
        nicheScale: 0.72,
        nextStageScale: 0.24,
        ignoreScale: 0,
        minStageIndex: 3,
        civBoost: true,
      },
    ],
  },
  civilization: {
    pressure: [
      {
        key: "repair",
        titleCode: "修链",
        suffix: "系统抢修",
        flavor: "文明正在修补已经出现裂缝的基础设施与控制链。",
        primaryScale: 0.82,
        secondaryScale: 0.34,
        costScale: 0.24,
        progressBonus: 0.12,
        lineStat: "resilience",
        ignoreScale: 0.48,
        civBoost: true,
      },
      {
        key: "ration",
        titleCode: "限配",
        suffix: "紧缩调配",
        flavor: "把资源先投向最关键的节点，避免整个系统一起掉线。",
        primaryScale: 0.68,
        secondaryScale: 0.22,
        costScale: 0.18,
        progressBonus: 0.1,
        lineStat: "resilience",
        ignoreScale: 0.42,
        civBoost: true,
      },
    ],
    growth: [
      {
        key: "uplift",
        titleCode: "扩建",
        suffix: "文明扩建",
        flavor: "文明把可控余量转成更大尺度的治理和工程能力。",
        primaryScale: 0.86,
        secondaryScale: 0.44,
        costScale: 0.34,
        lifeScale: 0.16,
        progressBonus: 0.18,
        lineStat: "technology",
        nextStageScale: 0.16,
        ignoreScale: 0,
        civBoost: true,
      },
      {
        key: "launch",
        titleCode: "升轨",
        suffix: "轨道跃迁",
        flavor: "把文明能力从地表推到近地轨道，建立可持续的外层网络。",
        primaryScale: 0.78,
        secondaryScale: 0.5,
        costScale: 0.38,
        progressBonus: 0.22,
        lineStat: "technology",
        nextStageScale: 0.24,
        ignoreScale: 0,
        minStageIndex: 4,
        civBoost: true,
      },
    ],
  },
};

function createEmptyEffects() {
  return {
    temperatureC: 0,
    water: 0,
    atmosphere: 0,
    geology: 0,
    magneticField: 0,
    lifePotential: 0,
  };
}

function createEmptyLineageEffects() {
  return {
    vitality: 0,
    complexity: 0,
    cognition: 0,
    technology: 0,
    resilience: 0,
  };
}

function createEmptyCivilizationEffects() {
  return {
    cohesion: 0,
    science: 0,
    industry: 0,
    astral: 0,
  };
}

function summarizeParameterEffect(parameter, amount) {
  const guide = PARAMETER_GUIDES[parameter];
  const unit = parameter === "temperatureC" ? "°C" : "";
  return `${guide.label} ${amount > 0 ? "+" : ""}${roundTo(amount, 1)}${unit}`;
}

function summarizeLineageEffect(stat, amount, targetLabel) {
  const labels = {
    vitality: "谱系活性",
    complexity: "分化程度",
    cognition: "认知组织",
    technology: "技术跃迁",
    resilience: "抗压能力",
  };
  return `${targetLabel}${labels[stat]} ${amount > 0 ? "+" : ""}${roundTo(amount, 1)}`;
}

function summarizeCivilizationEffect(stat, amount) {
  const labels = {
    cohesion: "文明凝聚",
    science: "文明科研",
    industry: "文明工业",
    astral: "文明远航",
  };
  return `${labels[stat]} ${amount > 0 ? "+" : ""}${roundTo(amount, 1)}`;
}

function lineageOperationTitle(profile, operationKey, index) {
  const titles = profile?.operationTitles?.[operationKey];
  if (!titles?.length) {
    return null;
  }
  return titles[(index.intentIndex + index.methodIndex + index.scaleIndex + index.riskIndex) % titles.length];
}

function civilizationOperationTitle(profile, operationKey, index) {
  const titles = profile?.operationTitles?.[operationKey];
  if (!titles?.length) {
    return null;
  }
  return titles[(index.intentIndex + index.methodIndex + index.scaleIndex + index.riskIndex) % titles.length];
}

function lineageLineStat(profile, operationKey, fallback) {
  if (!profile) {
    return fallback;
  }

  if (operationKey === "adapt" || operationKey === "dormancy") {
    return "resilience";
  }
  if (operationKey === "expand") {
    return ["vitality", "complexity"].includes(profile.preferredStat) ? profile.preferredStat : "vitality";
  }
  if (operationKey === "differentiate") {
    return ["complexity", "cognition", "technology"].includes(profile.preferredStat) ? profile.preferredStat : "complexity";
  }
  if (operationKey === "organize") {
    return ["technology", "cognition"].includes(profile.preferredStat) ? profile.preferredStat : "cognition";
  }

  return fallback;
}

function compactText(value, size = 2) {
  return Array.from(value ?? "").slice(0, size).join("");
}

function readableOperationWord(issuerType, operationKey) {
  const labels = {
    planet: {
      stabilize: "纠偏",
      cascade: "重塑",
      seed: "培育",
      expand: "拓展",
    },
    environment: {
      respond: "应急",
      extract: "强推",
      bloom: "增殖",
      surge: "共振",
    },
    lineage: {
      adapt: "适应",
      dormancy: "休眠",
      expand: "繁衍",
      differentiate: "分化",
      organize: "协作",
    },
    civilization: {
      repair: "修复",
      ration: "限配",
      uplift: "扩建",
      launch: "升轨",
    },
  };

  return labels[issuerType]?.[operationKey] ?? "推进";
}

function readablePlanetBaseLabel(primaryKey) {
  const labels = {
    temperatureC: "温度",
    water: "水圈",
    atmosphere: "大气",
    geology: "地质",
    magneticField: "磁场",
    lifePotential: "生机",
  };
  return labels[primaryKey] ?? "行星";
}

function readableEnvironmentBaseLabel(issuer) {
  const labels = {
    temperatureC: issuer.direction > 0 ? "升温" : "降温",
    water: issuer.direction > 0 ? "补水" : "排水",
    atmosphere: issuer.direction > 0 ? "补气" : "疏气",
    geology: issuer.direction > 0 ? "活核" : "压热",
    magneticField: issuer.direction > 0 ? "强磁" : "抑暴",
    lifePotential: issuer.direction > 0 ? "养生" : "控繁",
  };
  return labels[issuer.primaryKey] ?? compactText(issuer.shortLabel, 2);
}

function readableCivilizationBaseLabel(issuer) {
  if (issuer.civilizationProfile?.shortLabel === "水圈局") {
    return "水圈";
  }
  if (issuer.civilizationProfile?.shortLabel === "轨道署") {
    return "轨道";
  }
  return compactText(issuer.shortLabel, 2);
}

function readableActionTitle(issuer, operation) {
  const operationWord = readableOperationWord(issuer.type, operation.key);

  if (issuer.type === "planet") {
    return `${readablePlanetBaseLabel(issuer.primaryKey)}${operationWord}`;
  }

  if (issuer.type === "environment") {
    return `${readableEnvironmentBaseLabel(issuer)}${operationWord}`;
  }

  if (issuer.type === "civilization") {
    return `${readableCivilizationBaseLabel(issuer)}${operationWord}`;
  }

  return `${compactText(issuer.shortLabel, 4)}${operationWord}`;
}

function compactIssuerToken(issuer) {
  if (issuer.type === "lineage") {
    const tokens = issuer.lineageProfile?.titleTokens;
    if (tokens?.length) {
      return tokens[(issuer.lineageProfile.preferredStat?.length ?? 0) % tokens.length];
    }
    return compactText(issuer.shortLabel, 2);
  }

  if (issuer.type === "civilization") {
    const tokens = issuer.civilizationProfile?.titleTokens;
    if (tokens?.length) {
      return tokens[(issuer.civilizationStat?.length ?? 0) % tokens.length];
    }
    return compactText(issuer.shortLabel, 2);
  }

  if (issuer.type === "planet") {
    const planetTokens = {
      temperatureC: "热环",
      water: "水圈",
      atmosphere: "气穹",
      geology: "地核",
      magneticField: "磁穹",
      lifePotential: "生境",
    };
    return planetTokens[issuer.primaryKey] ?? compactText(issuer.shortLabel, 2);
  }

  if (issuer.focusNicheLabel && issuer.pressure !== "pressure") {
    return compactText(issuer.focusNicheLabel, 2);
  }

  if (issuer.primaryKey === "temperatureC") {
    return issuer.direction > 0 ? "寒域" : "炽域";
  }
  if (issuer.primaryKey === "water") {
    return issuer.direction > 0 ? "涸海" : "潮海";
  }
  if (issuer.primaryKey === "atmosphere") {
    return issuer.direction > 0 ? "稀穹" : "厚穹";
  }
  if (issuer.primaryKey === "geology") {
    return issuer.direction > 0 ? "寂核" : "躁核";
  }
  if (issuer.primaryKey === "magneticField") {
    return issuer.direction > 0 ? "弱磁" : "磁暴";
  }
  if (issuer.primaryKey === "lifePotential") {
    return issuer.direction > 0 ? "枯芽" : "盛芽";
  }

  return compactText(issuer.shortLabel, 2);
}

function titleStyleToken(index) {
  const styleIndex =
    (index.intentIndex * 3 + index.methodIndex * 5 + index.scaleIndex * 7 + index.riskIndex * 11) % TITLE_STYLE_CODES.length;
  return TITLE_STYLE_CODES[styleIndex];
}

function fallbackCostKey(primaryKey, secondaryKey, rand) {
  const pool = PARAMETER_KEYS.filter((key) => key !== primaryKey && key !== secondaryKey);
  return pool[Math.floor(rand() * pool.length)] ?? "lifePotential";
}

function balanceDirectionForKey(key, environment, guideSet = PARAMETER_GUIDES, fallbackDirection = 1) {
  const guide = getParameterGuide(key, guideSet);
  if (!guide) {
    return fallbackDirection;
  }

  const value = environment?.[key] ?? 0;
  const status = getGuideStatus(value, guide);
  if (status === "low") {
    return 1;
  }
  if (status === "high") {
    return -1;
  }

  const center = (guide.idealMin + guide.idealMax) / 2;
  const neutralBand = Math.max((guide.idealMax - guide.idealMin) * 0.08, key === "temperatureC" ? 1.5 : 0.08);
  if (Math.abs(value - center) <= neutralBand) {
    return fallbackDirection;
  }

  return value < center ? 1 : -1;
}

function costAffordanceScore(key, environment, guideSet = PARAMETER_GUIDES) {
  const guide = getParameterGuide(key, guideSet);
  if (!guide) {
    return 0;
  }

  const value = environment?.[key] ?? 0;
  const center = (guide.idealMin + guide.idealMax) / 2;
  const range = Math.max(guide.scaleMax - guide.scaleMin, 1);
  const desiredDirection = balanceDirectionForKey(key, environment, guideSet, 0);
  if (desiredDirection < 0) {
    return 2 + Math.max(value - center, 0) / range * 10;
  }
  if (desiredDirection === 0) {
    return 0.8 + (value - center) / range * 4;
  }
  return -2 - Math.max(center - value, 0) / range * 10;
}

function chooseCostKey(primaryKey, secondaryKey, preferredCostKey, environment, guideSet, rand) {
  const pool = PARAMETER_KEYS.filter((key) => key !== primaryKey && key !== secondaryKey);
  if (preferredCostKey && preferredCostKey !== primaryKey && preferredCostKey !== secondaryKey) {
    pool.unshift(preferredCostKey);
  }

  const rankedPool = [...new Set(pool)].sort((left, right) => {
    const leftScore = costAffordanceScore(left, environment, guideSet) + rand() * 0.06;
    const rightScore = costAffordanceScore(right, environment, guideSet) + rand() * 0.06;
    return rightScore - leftScore;
  });

  return rankedPool[0] ?? fallbackCostKey(primaryKey, secondaryKey, rand);
}

function operationGroupForIssuer(issuer) {
  if (issuer.type === "lineage") {
    return issuer.pressure === "pressure" ? "pressure" : "growth";
  }
  if (issuer.type === "civilization") {
    return issuer.pressure === "pressure" ? "pressure" : "growth";
  }
  return issuer.pressure === "pressure" ? "pressure" : "window";
}

function candidateOperations(issuer, stageIndex) {
  return (OPERATION_LIBRARY[issuer.type]?.[operationGroupForIssuer(issuer)] ?? []).filter(
    (operation) =>
      stageIndex >= (operation.minStageIndex ?? 0) &&
      (!issuer.civilizationProfile?.operationKeys || issuer.civilizationProfile.operationKeys.includes(operation.key)),
  );
}

function issuerLabelForCivilization(issuer) {
  const labels = {
    cohesion: "群体秩序",
    science: "科研体系",
    industry: "工业网络",
    astral: "轨道网络",
  };
  return labels[issuer?.civilizationStat] ?? "文明工程";
}

function buildIgnoredConsequences(issuer, operation, risk, rand) {
  if ((operation.ignoreScale ?? 0) <= 0 || issuer.pressure !== "pressure") {
    return null;
  }

  const ignoredEffects = createEmptyEffects();
  const severity = roundTo((issuer.pressureValue ?? 0.25) * (operation.ignoreScale ?? 0.4) * (risk.ignoreScale ?? 1), 2);
  const primarySlip = roundTo((0.28 + rand() * 0.16 + severity * 0.5) * -issuer.direction, 1);
  const secondarySlip = roundTo(-(0.1 + rand() * 0.08 + severity * 0.22), 1);
  ignoredEffects[issuer.primaryKey] += primarySlip;
  ignoredEffects[issuer.type === "lineage" ? issuer.lineageProfile?.costKey ?? "lifePotential" : issuer.secondaryKey] += secondarySlip;

  if (issuer.type === "lineage") {
    ignoredEffects.water += roundTo(-(0.06 + rand() * 0.08), 1);
  }

  const headline =
    issuer.type === "lineage"
      ? `${issuer.label} 的生存压力继续累积`
      : `${issuer.label} 没有得到回应`;
  const detail = issuer.type === "lineage"
    ? `${issuer.reason} 你没有回应这条谱系的压力，它开始用环境代价硬扛生存，${summarizeParameterEffect(issuer.lineageProfile?.costKey ?? "lifePotential", ignoredEffects[issuer.lineageProfile?.costKey ?? "lifePotential"] ?? 0)}。`
    : `${issuer.reason} 你没有处理这股世界压力，结果是 ${summarizeParameterEffect(issuer.primaryKey, ignoredEffects[issuer.primaryKey])}，并伴随 ${summarizeParameterEffect(issuer.type === "lineage" ? "lifePotential" : issuer.secondaryKey, ignoredEffects[issuer.type === "lineage" ? "lifePotential" : issuer.secondaryKey])}。`;

  return {
    kind: "pressure",
    severity,
    effects: ignoredEffects,
    progress: {},
    title: headline,
    detail,
  };
}

function buildActionSummary({ effects, progress, focusNicheLabel, focusLineageLabel, lineageEffects, civilizationEffects, nicheBonus }) {
  const positive = [];
  const negative = [];

  Object.entries(effects).forEach(([parameter, amount]) => {
    if (!amount) {
      return;
    }
    const summary = summarizeParameterEffect(parameter, amount);
    if (amount > 0) {
      positive.push(summary);
    } else {
      negative.push(summary);
    }
  });

  Object.entries(progress).forEach(([key, value]) => {
    positive.push(`${PROGRESS_LABELS[key]} +${roundTo(value, 1)}`);
  });

  if (focusNicheLabel && nicheBonus > 0) {
    positive.push(`${focusNicheLabel} 生态位活性 +${roundTo(nicheBonus, 1)}`);
  }

  if (focusLineageLabel) {
    Object.entries(lineageEffects).forEach(([stat, amount]) => {
      if (amount > 0) {
        positive.push(summarizeLineageEffect(stat, amount, `${focusLineageLabel} · `));
      }
    });
  }

  Object.entries(civilizationEffects).forEach(([stat, amount]) => {
    if (amount > 0) {
      positive.push(summarizeCivilizationEffect(stat, amount));
    }
  });

  if (!negative.length) {
    negative.push("本次世界响应几乎没有额外副作用");
  }

  return {
    positive,
    negative,
  };
}

function buildCandidate(seedKey, stage, stageIndex, issuer, operation, index, environment, guideSet = PARAMETER_GUIDES) {
  const variantKey = `${index.issuerIndex}:${index.operationIndex}:${index.intentIndex}:${index.methodIndex}:${index.scaleIndex}:${index.riskIndex}`;
  const rand = createPRNG(`${seedKey}:${issuer.key}:${operation.key}:${variantKey}`);
  const intent = INTENT_VARIANTS[index.intentIndex];
  const method = METHOD_VARIANTS[index.methodIndex];
  const scale = SCALE_VARIANTS[index.scaleIndex];
  const risk = RISK_VARIANTS[index.riskIndex];
  const effects = createEmptyEffects();
  const lineageEffects = createEmptyLineageEffects();
  const civilizationEffects = createEmptyCivilizationEffects();
  const nextStage = getNextStage(stageIndex);
  const lineageProfile = issuer.type === "lineage" ? issuer.lineageProfile ?? null : null;
  const civilizationProfile = issuer.type === "civilization" ? issuer.civilizationProfile ?? null : null;
  const sourceProfile = lineageProfile ?? civilizationProfile;
  const primaryKey = sourceProfile?.primaryKey ?? issuer.primaryKey;
  const secondaryKey = sourceProfile?.secondaryKey ?? issuer.secondaryKey;
  const primaryMagnitude = roundTo(0.46 + rand() * 0.42 + stageIndex * 0.05 + issuer.weight * 0.08, 1);
  const secondaryMagnitude = roundTo(0.18 + rand() * 0.24 + issuer.weight * 0.04, 1);
  const costMagnitude = roundTo(0.18 + rand() * 0.28 + (issuer.pressureValue ?? 0) * 0.22, 1);
  const costKey = chooseCostKey(primaryKey, secondaryKey, sourceProfile?.costKey, environment, guideSet, rand);
  const lifeMagnitude = roundTo((operation.lifeScale ?? 0) * (scale.lifeScale ?? 1) * (0.78 + rand() * 0.58), 1);
  const progressGain = roundTo(
    0.62 + rand() * 0.26 + operation.progressBonus + issuer.weight * 0.06 + (intent.progressDelta ?? 0) + (scale.progressDelta ?? 0) + (risk.progressDelta ?? 0),
    1,
  );
  const nextStageScale =
    (operation.nextStageScale ?? 0) *
    (method.nextStageScale ?? 1) *
    (scale.nextStageScale ?? 1) *
    (risk.nextStageScale ?? 1);
  const crossStageGain = nextStage && nextStageScale ? roundTo(nextStageScale * (0.7 + rand() * 0.8), 1) : 0;
  const nicheBonus = issuer.focusNicheKey
    ? roundTo((0.4 + rand() * 0.5) * (operation.nicheScale ?? 0.68) * (method.nicheScale ?? 1), 1)
    : 0;
  const lineageStatKey = lineageLineStat(lineageProfile, operation.key, operation.lineStat ?? issuer.lineageStat ?? "vitality");
  const lineageBias = lineageProfile?.statBias?.[lineageStatKey] ?? 1;
  const lineageGain = roundTo((0.24 + rand() * 0.34 + stageIndex * 0.04) * (intent.lineScale ?? 1) * (risk.lineScale ?? 1) * lineageBias, 1);
  const civilizationStatKey = operation.civBoost ? lineageProfile?.civilizationStat ?? issuer.civilizationStat : issuer.civilizationStat;
  const civilizationGain = civilizationStatKey ? roundTo(0.16 + rand() * 0.26 + Math.max(stageIndex - 2, 0) * 0.04, 1) : 0;
  const primaryDirection =
    issuer.type === "planet" && issuer.pressure !== "pressure"
      ? balanceDirectionForKey(primaryKey, environment, guideSet, issuer.direction)
      : issuer.direction;
  const secondaryBaseDirection = issuer.pressure === "pressure" ? issuer.direction : 1;
  const secondaryDirection = balanceDirectionForKey(secondaryKey, environment, guideSet, secondaryBaseDirection);
  const lifeDirection = balanceDirectionForKey("lifePotential", environment, guideSet, issuer.pressure === "pressure" ? 0 : 1);
  const primaryDelta = roundTo(
    primaryMagnitude * operation.primaryScale * primaryDirection * (intent.primaryScale ?? 1) * (scale.primaryScale ?? 1),
    1,
  );
  const secondaryDelta = roundTo(
    secondaryMagnitude *
      operation.secondaryScale *
      secondaryDirection *
      (intent.secondaryScale ?? 1) *
      (method.secondaryScale ?? 1) *
      (scale.secondaryScale ?? 1),
    1,
  );
  const costDelta = roundTo(
    -costMagnitude * operation.costScale * (method.costScale ?? 1) * (scale.costScale ?? 1) * (risk.costScale ?? 1),
    1,
  );

  effects[primaryKey] += primaryDelta;
  effects[secondaryKey] += secondaryDelta;
  effects[costKey] += costDelta;

  if (lifeMagnitude > 0) {
    effects.lifePotential += roundTo(lifeMagnitude * (lifeDirection || 1), 1);
  }

  const progress = {
    [stage.track]: progressGain,
  };
  if (nextStage && crossStageGain > 0) {
    progress[nextStage.track] = crossStageGain;
  }

  lineageEffects[lineageStatKey] += lineageGain;
  if (civilizationStatKey && civilizationGain > 0) {
    civilizationEffects[civilizationStatKey] += civilizationGain;
  }

  const effectBundle = compileActionEffectBundle({
    issuer,
    operation,
    intent,
    method,
    scale,
    risk,
    stageIndex,
    primaryKey,
    secondaryKey,
    costKey,
    effects,
    progress,
    lineageEffects,
    civilizationEffects,
    nicheBonus,
    focusNicheLabel: issuer.focusNicheLabel,
    focusLineageLabel: issuer.focusLineageLabel,
  });

  const summary = buildActionSummary({
    effects,
    progress,
    focusNicheLabel: issuer.focusNicheLabel,
    focusLineageLabel: issuer.focusLineageLabel,
    lineageEffects,
    civilizationEffects,
    nicheBonus,
  });

  const ignoredConsequences = buildIgnoredConsequences(issuer, operation, risk, rand);
  const ignoreSummary = ignoredConsequences
    ? `若忽视：${ignoredConsequences.detail}`
    : "若忽视：它只会作为一次被浪费的机会消散。";
  const title = readableActionTitle(issuer, operation);
  const issuerSourceLabel = issuer.sourceLabel ?? ISSUER_TYPE_LABELS[issuer.type] ?? "世界";
  const cardSourceKey = issuer.issuerMode === "evolution" ? "evolution" : issuer.type;
  const mechanicTagLabel = effectBundle.effectKeywords.join(" · ");
  const lineageSubtitleTail = mechanicTagLabel || issuer.formLabel || "生物体";
  const civilizationSubtitleTail = mechanicTagLabel || issuerLabelForCivilization(issuer);
  const genericSubtitleTail = mechanicTagLabel || "机制干预";

  return {
    id: `${stage.key}:${issuer.key}:${operation.key}:${variantKey}`,
    issuerKey: issuer.key,
    issuerType: issuer.type,
    issuerLabel: issuer.label,
    issuerReason: issuer.reason,
    title,
    cardSubtitle:
      issuer.type === "lineage" && issuer.evolutionBranchLabel && (issuer.evolutionLevel ?? 0) > 0
        ? `${issuerSourceLabel}发牌 · ${issuer.shortLabel} · ${lineageSubtitleTail}`
        : issuer.type === "civilization"
          ? `${ISSUER_TYPE_LABELS[issuer.type]}发牌 · ${issuer.shortLabel} · ${civilizationSubtitleTail}`
        : `${issuerSourceLabel}发牌 · ${issuer.shortLabel} · ${genericSubtitleTail}`,
    contextSummary:
      issuer.type === "lineage" && issuer.evolutionBranchLabel && (issuer.evolutionLevel ?? 0) > 0
        ? `来源：${issuer.label}（${issuerSourceLabel}）。当前形态：${issuer.formLabel ?? "生物体"}。当前分支：${issuer.evolutionBranchLabel} L${issuer.evolutionLevel}。机制：${effectBundle.mechanicSummary || "直接改变环境与演化趋势"}。${effectBundle.conditionSummary ? ` 条件：${effectBundle.conditionSummary}。` : ""} 出现原因：${issuer.reason} ${ignoreSummary}`
        : issuer.type === "civilization"
          ? `来源：${issuer.label}（${ISSUER_TYPE_LABELS[issuer.type]}）。当前文明焦点：${issuerLabelForCivilization(issuer)}。机制：${effectBundle.mechanicSummary || "直接改变文明与环境趋势"}。${effectBundle.conditionSummary ? ` 条件：${effectBundle.conditionSummary}。` : ""} 出现原因：${issuer.reason} ${ignoreSummary}`
        : `来源：${issuer.label}（${issuerSourceLabel}）。机制：${effectBundle.mechanicSummary || "直接改变系统趋势"}。${effectBundle.conditionSummary ? ` 条件：${effectBundle.conditionSummary}。` : ""} 出现原因：${issuer.reason} ${ignoreSummary}`,
    flavor: `${operation.flavor} ${effectBundle.mechanicSummary || ""} ${intent.flavor} ${method.flavor} ${scale.flavor} ${risk.flavor} ${lineageProfile?.flavor ?? civilizationProfile?.flavor ?? ""} ${issuer.reason}`.trim(),
    effects,
    progress,
    lineageEffects,
    civilizationEffects,
    trackerEffects: effectBundle.trackerEffects,
    nicheBonus,
    focusNicheKey: issuer.focusNicheKey ?? null,
    focusLineageId: issuer.focusLineageId ?? null,
    positiveEffects: effectBundle.positiveHighlights.length ? effectBundle.positiveHighlights : summary.positive,
    negativeEffects: effectBundle.negativeHighlights.length ? effectBundle.negativeHighlights : summary.negative,
    effectKeywords: effectBundle.effectKeywords,
    effectBundle,
    ignoredConsequences,
    pressureTag: issuer.pressure,
    drawWeight: roundTo(
      issuer.weight *
        (0.9 + operation.progressBonus + (risk.progressDelta ?? 0) + Math.max(scale.progressDelta ?? 0, 0)) *
        (issuer.type === "lineage"
          ? issuer.lineageProfile?.operationWeights?.[operation.key] ?? 1
          : issuer.type === "civilization"
            ? issuer.civilizationProfile?.operationWeights?.[operation.key] ?? 1
            : 1),
      2,
    ),
    variantLabel: risk.titleTail,
    cardSourceKey,
    cardSourceLabel: issuerSourceLabel,
  };
}

function pickWeightedCandidate(candidates, rand) {
  const totalWeight = candidates.reduce((sum, candidate) => sum + candidate.drawWeight, 0);
  let cursor = rand() * totalWeight;

  for (const candidate of candidates) {
    cursor -= candidate.drawWeight;
    if (cursor <= 0) {
      return candidate;
    }
  }

  return candidates[candidates.length - 1] ?? null;
}

function selectCards(candidatePool, rand, count = 5) {
  const selected = [];
  const selectedIds = new Set();
  const issuerCounts = {};

  const available = (filterFn = null) =>
    candidatePool.filter((candidate) => {
      if (selectedIds.has(candidate.id)) {
        return false;
      }
      if ((issuerCounts[candidate.issuerKey] ?? 0) >= 2) {
        return false;
      }
      return filterFn ? filterFn(candidate) : true;
    });

  const choose = (filterFn = null) => {
    const pool = available(filterFn);
    if (!pool.length) {
      return null;
    }
    const candidate = pickWeightedCandidate(pool, rand);
    if (!candidate) {
      return null;
    }
    selected.push(candidate);
    selectedIds.add(candidate.id);
    issuerCounts[candidate.issuerKey] = (issuerCounts[candidate.issuerKey] ?? 0) + 1;
    return candidate;
  };

  choose((candidate) => candidate.issuerType !== "lineage");
  if (candidatePool.some((candidate) => candidate.cardSourceKey === "evolution")) {
    choose((candidate) => candidate.cardSourceKey === "evolution");
  } else if (candidatePool.some((candidate) => candidate.issuerType === "lineage")) {
    choose((candidate) => candidate.issuerType === "lineage");
  }
  if (candidatePool.some((candidate) => candidate.cardSourceKey === "lineage")) {
    choose((candidate) => candidate.cardSourceKey === "lineage");
  }
  if (candidatePool.some((candidate) => candidate.issuerType === "civilization")) {
    choose((candidate) => candidate.issuerType === "civilization");
  }

  while (selected.length < count) {
    const candidate = choose();
    if (!candidate) {
      break;
    }
  }

  return selected;
}

function inferCivilizationMetrics(worldModel) {
  return worldModel.civilization.metrics.reduce((result, metric) => {
    if (metric.label === "凝聚") {
      result.cohesion = metric.value;
    } else if (metric.label === "科研") {
      result.science = metric.value;
    } else if (metric.label === "工业") {
      result.industry = metric.value;
    } else if (metric.label === "远航") {
      result.astral = metric.value;
    }
    return result;
  }, {});
}

export function generateActionCandidates(seedKey, stage, worldModel, stageIndex, {
  environment,
  lineages,
  targetPlanetName,
  civilization = null,
  guideSet = PARAMETER_GUIDES,
}) {
  const issuers = scanActionIssuers({
    targetPlanetName,
    environment,
    worldModel,
    lineages,
    civilization: civilization ?? inferCivilizationMetrics(worldModel),
    stageIndex,
    guideSet,
  });

  return issuers.flatMap((issuer, issuerIndex) =>
    candidateOperations(issuer, stageIndex).flatMap((operation, operationIndex) =>
      INTENT_VARIANTS.flatMap((_, intentIndex) =>
        METHOD_VARIANTS.flatMap((_, methodIndex) =>
          SCALE_VARIANTS.flatMap((_, scaleIndex) =>
            RISK_VARIANTS.map((_, riskIndex) =>
              buildCandidate(seedKey, stage, stageIndex, issuer, operation, {
                issuerIndex,
                operationIndex,
                intentIndex,
                methodIndex,
                scaleIndex,
                riskIndex,
              }, environment, guideSet),
            ),
          ),
        ),
      ),
    ),
  );
}

export function drawActionCards(seedKey, stage, worldModel, stageIndex, options) {
  const candidatePool = generateActionCandidates(seedKey, stage, worldModel, stageIndex, options);

  const rand = createPRNG(`${seedKey}:draw`);
  return selectCards(candidatePool, rand, 5);
}

export function getGeneratorSpaceLabel(actions = []) {
  const variantsPerOperation = INTENT_VARIANTS.length * METHOD_VARIANTS.length * SCALE_VARIANTS.length * RISK_VARIANTS.length;
  if (!actions.length) {
    return `状态驱动发牌 · 每条来源 ${variantsPerOperation}+ 变体`;
  }

  const counts = actions.reduce(
    (result, action) => {
      const key = action.cardSourceKey ?? action.issuerType;
      result[key] = (result[key] ?? 0) + 1;
      return result;
    },
    { planet: 0, environment: 0, evolution: 0, lineage: 0, civilization: 0 },
  );

  return `状态驱动发牌 · 星球 ${counts.planet} / 环境 ${counts.environment} / 进化 ${counts.evolution} / 生物 ${counts.lineage} / 文明 ${counts.civilization} · 每条来源 ${variantsPerOperation}+ 变体`;
}
