import { roundTo } from "../../core/math.js";
import { createPRNG } from "../../core/random.js";
import { PARAMETER_GUIDES } from "./parameterGuides.js";
import { PROGRESS_LABELS, STAGES, getNextStage } from "./constants.js";

const CARD_INVOCATIONS = [
  { title: "呼唤", flavor: "你呼唤" },
  { title: "编织", flavor: "你编织" },
  { title: "点燃", flavor: "你点燃" },
  { title: "压制", flavor: "你压制" },
  { title: "释放", flavor: "你释放" },
  { title: "牵引", flavor: "你牵引" },
  { title: "重塑", flavor: "你重塑" },
  { title: "催化", flavor: "你催化" },
  { title: "唤醒", flavor: "你唤醒" },
];

const CARD_METHODS = [
  { suffix: "回路", flavor: "让局部变化闭合成长期循环。", secondaryWeight: 0.56, progressBonus: 0.12 },
  { suffix: "脉冲", flavor: "用短时间高强度干预把系统推出原有轨道。", secondaryWeight: 0.68, progressBonus: 0.16 },
  { suffix: "枝化", flavor: "让一个变化分叉出多个生态后果。", secondaryWeight: 0.58, progressBonus: 0.13 },
  { suffix: "静稳", flavor: "牺牲爆发速度，换取更低的系统代价。", secondaryWeight: 0.44, progressBonus: 0.08 },
  { suffix: "跃迁", flavor: "把环境或文明直接推过原本缓慢的门槛。", secondaryWeight: 0.5, progressBonus: 0.2 },
];

const CARD_COSTS = [
  { title: "以温室负担为价", flavor: "代价是温室积热会被一起抬升。", parameter: "temperatureC", weight: 1, temperatureBias: 1.6, drag: 0.05 },
  { title: "以大气损耗为价", flavor: "代价是外层大气会被额外削弱。", parameter: "atmosphere", weight: 0.82, temperatureBias: 0, drag: 0.04 },
  { title: "以水库蒸发为价", flavor: "代价是浅海和冰库会缩水。", parameter: "water", weight: 0.86, temperatureBias: 0.5, drag: 0.05 },
  { title: "以地幔失稳为价", flavor: "代价是火山和板块会变得更频繁失稳。", parameter: "geology", weight: 0.72, temperatureBias: 1, drag: 0.03 },
  { title: "以磁层疲劳为价", flavor: "代价是磁层缓冲会更快衰减。", parameter: "magneticField", weight: 0.78, temperatureBias: 0, drag: 0.04 },
  { title: "以生态脆化为价", flavor: "代价是现有生命网会承受额外压力。", parameter: "lifePotential", weight: 0.92, temperatureBias: 0, drag: 0.06 },
];

const CARD_MUTATIONS = [
  { title: "并诱发短暂寒潮", flavor: "同时会压低整体温度。", parameter: "temperatureC", amount: -4.2 },
  { title: "并拉高潮汐活性", flavor: "同时会抬高内部热流和潮汐加热。", parameter: "geology", amount: 0.42 },
  { title: "并加厚高空云幕", flavor: "同时会进一步增加大气缓冲。", parameter: "atmosphere", amount: 0.5 },
  { title: "并抽空浅海边界", flavor: "同时会让海岸生态位收缩。", parameter: "water", amount: -0.45 },
  { title: "并释放突变窗口", flavor: "同时会提高整颗行星的演化弹性。", parameter: "lifePotential", amount: 0.38 },
  { title: "并加剧磁暴扰动", flavor: "同时会让磁层更不稳定。", parameter: "magneticField", amount: -0.32 },
];

const ACTION_ARCHETYPES = {
  terraform: [
    {
      title: "潮汐雨幕",
      flavor: "把海气交换锁进更长的降雨与蒸发节律。",
      primary: "water",
      secondary: "atmosphere",
      tempBias: -1,
      nicheBias: ["pelagic", "littoral"],
      progressBonus: 0.12,
      lineageStat: "resilience",
    },
    {
      title: "地核换流",
      flavor: "重新拉动板块与地幔，给世界补回内部循环。",
      primary: "geology",
      secondary: "magneticField",
      tempBias: 1,
      nicheBias: ["hydrothermal", "subsurface"],
      progressBonus: 0.16,
      lineageStat: "resilience",
    },
    {
      title: "磁层穹幕",
      flavor: "把恒星风重新挡在大气层之外。",
      primary: "magneticField",
      secondary: "atmosphere",
      tempBias: 0,
      nicheBias: ["aerial", "continental"],
      progressBonus: 0.1,
      lineageStat: "resilience",
    },
    {
      title: "冷凝阀门",
      flavor: "让水汽重新回落成海岸、冰线和云系。",
      primary: "water",
      secondary: "lifePotential",
      tempBias: -1,
      nicheBias: ["cryo", "littoral"],
      progressBonus: 0.14,
      lineageStat: "vitality",
    },
  ],
  microbes: [
    {
      title: "有机雾播床",
      flavor: "把复杂有机分子沉到海洋、裂谷和云层边缘。",
      primary: "lifePotential",
      secondary: "water",
      tempBias: 0,
      nicheBias: ["pelagic", "littoral"],
      progressBonus: 0.16,
      lineageStat: "vitality",
    },
    {
      title: "热泉苗圃",
      flavor: "让矿物热流和化学梯度成为第一批稳定能量源。",
      primary: "lifePotential",
      secondary: "geology",
      tempBias: 1,
      nicheBias: ["hydrothermal", "subsurface"],
      progressBonus: 0.18,
      lineageStat: "resilience",
    },
    {
      title: "氧化窗口",
      flavor: "推动大气和代谢链第一次发生全球级互相塑形。",
      primary: "atmosphere",
      secondary: "lifePotential",
      tempBias: -1,
      nicheBias: ["pelagic", "aerial"],
      progressBonus: 0.14,
      lineageStat: "complexity",
    },
    {
      title: "休眠孢库",
      flavor: "让生命学会在灾变之间保存自己。",
      primary: "lifePotential",
      secondary: "magneticField",
      tempBias: 0,
      nicheBias: ["cryo", "subsurface"],
      progressBonus: 0.12,
      lineageStat: "resilience",
    },
  ],
  ecosystems: [
    {
      title: "边界滩涂",
      flavor: "扩大海陆边界，让营养梯度和迁徙通道同时变复杂。",
      primary: "water",
      secondary: "lifePotential",
      tempBias: 0,
      nicheBias: ["littoral", "continental"],
      progressBonus: 0.16,
      lineageStat: "complexity",
    },
    {
      title: "捕食位阶",
      flavor: "把竞争压力抬高到足以推动器官和行为分化。",
      primary: "lifePotential",
      secondary: "temperatureC",
      tempBias: 1,
      nicheBias: ["pelagic", "continental"],
      progressBonus: 0.18,
      lineageStat: "complexity",
    },
    {
      title: "迁徙气桥",
      flavor: "让天空、海洋和陆地之间第一次出现跨域迁徙链。",
      primary: "atmosphere",
      secondary: "lifePotential",
      tempBias: 0,
      nicheBias: ["aerial", "continental"],
      progressBonus: 0.14,
      lineageStat: "cognition",
    },
    {
      title: "共生林冠",
      flavor: "鼓励互利关系而不是纯粹的资源吞并。",
      primary: "lifePotential",
      secondary: "atmosphere",
      tempBias: 0,
      nicheBias: ["continental", "littoral"],
      progressBonus: 0.12,
      lineageStat: "complexity",
    },
  ],
  intelligence: [
    {
      title: "群居火种",
      flavor: "提高协作在竞争中的回报，让社会性压过孤立生存。",
      primary: "lifePotential",
      secondary: "water",
      tempBias: 0,
      nicheBias: ["continental", "littoral"],
      progressBonus: 0.18,
      lineageStat: "cognition",
      civilizationStat: "cohesion",
    },
    {
      title: "记忆历法",
      flavor: "把季节、天象和族群记忆缝合成长期秩序。",
      primary: "atmosphere",
      secondary: "magneticField",
      tempBias: 0,
      nicheBias: ["continental", "aerial"],
      progressBonus: 0.14,
      lineageStat: "cognition",
      civilizationStat: "science",
    },
    {
      title: "工具裂谷",
      flavor: "让环境第一次不只是背景，而是被主动利用和改造。",
      primary: "geology",
      secondary: "lifePotential",
      tempBias: 1,
      nicheBias: ["subsurface", "continental"],
      progressBonus: 0.16,
      lineageStat: "cognition",
      civilizationStat: "industry",
    },
    {
      title: "远岸交流",
      flavor: "把分散群落推向跨地域交换和语言网络。",
      primary: "water",
      secondary: "atmosphere",
      tempBias: 0,
      nicheBias: ["littoral", "pelagic"],
      progressBonus: 0.14,
      lineageStat: "cognition",
      civilizationStat: "cohesion",
    },
  ],
  civilization: [
    {
      title: "城邦海路",
      flavor: "把沿岸生态和远距交流组织成稳定物流与政治网络。",
      primary: "water",
      secondary: "lifePotential",
      tempBias: 0,
      nicheBias: ["littoral", "continental"],
      progressBonus: 0.16,
      lineageStat: "technology",
      civilizationStat: "cohesion",
    },
    {
      title: "行星档案",
      flavor: "把知识、地图和灾变记忆积累成真正的文明基础设施。",
      primary: "magneticField",
      secondary: "atmosphere",
      tempBias: 0,
      nicheBias: ["continental", "aerial"],
      progressBonus: 0.14,
      lineageStat: "technology",
      civilizationStat: "science",
    },
    {
      title: "地幔锻坊",
      flavor: "把矿产、能源和热流收束为长期工程能力。",
      primary: "geology",
      secondary: "magneticField",
      tempBias: 1,
      nicheBias: ["subsurface", "continental"],
      progressBonus: 0.18,
      lineageStat: "technology",
      civilizationStat: "industry",
    },
    {
      title: "全球议程",
      flavor: "让文明第一次以整颗星球为尺度协调资源与风险。",
      primary: "atmosphere",
      secondary: "lifePotential",
      tempBias: 0,
      nicheBias: ["continental", "aerial"],
      progressBonus: 0.15,
      lineageStat: "technology",
      civilizationStat: "cohesion",
    },
  ],
  interstellar: [
    {
      title: "轨道升梯",
      flavor: "把地表与轨道空间锁进可持续的运输动脉。",
      primary: "magneticField",
      secondary: "geology",
      tempBias: 0,
      nicheBias: ["continental", "aerial"],
      progressBonus: 0.18,
      lineageStat: "technology",
      civilizationStat: "astral",
    },
    {
      title: "恒星帆阵",
      flavor: "用行星级工程收集能量并组织远航窗口。",
      primary: "atmosphere",
      secondary: "magneticField",
      tempBias: 1,
      nicheBias: ["aerial", "continental"],
      progressBonus: 0.2,
      lineageStat: "technology",
      civilizationStat: "science",
    },
    {
      title: "冷眠方舟",
      flavor: "把谱系和文明共同打包进跨星延续计划。",
      primary: "lifePotential",
      secondary: "water",
      tempBias: -1,
      nicheBias: ["cryo", "continental"],
      progressBonus: 0.18,
      lineageStat: "resilience",
      civilizationStat: "astral",
    },
    {
      title: "轨道生态穹",
      flavor: "让文明学会在母星之外复写生态与社会系统。",
      primary: "lifePotential",
      secondary: "atmosphere",
      tempBias: 0,
      nicheBias: ["aerial", "continental"],
      progressBonus: 0.18,
      lineageStat: "technology",
      civilizationStat: "industry",
    },
  ],
};

const GENERATOR_SPACE =
  Object.values(ACTION_ARCHETYPES).reduce((sum, items) => sum + items.length, 0) *
  CARD_INVOCATIONS.length *
  CARD_METHODS.length *
  CARD_COSTS.length *
  CARD_MUTATIONS.length *
  29 *
  17;

function formatGeneratorSpace() {
  if (GENERATOR_SPACE >= 1e8) {
    return `程序化组合 > ${(GENERATOR_SPACE / 1e8).toFixed(1)} 亿`;
  }
  if (GENERATOR_SPACE >= 1e4) {
    return `程序化组合 > ${(GENERATOR_SPACE / 1e4).toFixed(1)} 万`;
  }
  return `程序化组合 ${GENERATOR_SPACE}`;
}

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

function chooseTargetNiche(worldModel, archetype, rand) {
  const compatible = worldModel.ecosystem.niches.filter((niche) => archetype.nicheBias.includes(niche.key));
  const pool = compatible.length ? compatible : worldModel.ecosystem.niches;
  return pool[Math.floor(rand() * pool.length)] ?? null;
}

function chooseTargetLineage(worldModel, nicheKey, rand) {
  const pool = worldModel.lineages.dominantLineages.filter((lineage) => lineage.nicheKey === nicheKey);
  const fallback = worldModel.lineages.dominantLineages;
  const choices = pool.length ? pool : fallback;
  return choices[Math.floor(rand() * choices.length)] ?? null;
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
  return `${targetLabel}${labels[stat]} +${roundTo(amount, 1)}`;
}

function summarizeCivilizationEffect(stat, amount) {
  const labels = {
    cohesion: "文明凝聚",
    science: "文明科研",
    industry: "文明工业",
    astral: "文明远航",
  };
  return `${labels[stat]} +${roundTo(amount, 1)}`;
}

function chooseActionComponents(rand, stage) {
  const archetypes = ACTION_ARCHETYPES[stage.key];
  const invocation = CARD_INVOCATIONS[Math.floor(rand() * CARD_INVOCATIONS.length)];
  const archetype = archetypes[Math.floor(rand() * archetypes.length)];
  const method = CARD_METHODS[Math.floor(rand() * CARD_METHODS.length)];
  let cost = CARD_COSTS[Math.floor(rand() * CARD_COSTS.length)];
  let attempts = 0;

  while (cost.parameter === archetype.primary && attempts < 8) {
    cost = CARD_COSTS[Math.floor(rand() * CARD_COSTS.length)];
    attempts += 1;
  }

  const mutation = CARD_MUTATIONS[Math.floor(rand() * CARD_MUTATIONS.length)];

  return {
    invocation,
    archetype,
    method,
    cost,
    mutation,
  };
}

function buildActionSummary({ effects, progress, focusNiche, focusLineage, lineageEffects, civilizationEffects, nicheBonus }) {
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

  if (focusNiche) {
    positive.push(`${focusNiche.label} 生态位活性 +${roundTo(nicheBonus, 1)}`);
  }

  if (focusLineage) {
    Object.entries(lineageEffects).forEach(([stat, amount]) => {
      if (amount > 0) {
        positive.push(summarizeLineageEffect(stat, amount, `${focusLineage.name} · `));
      }
    });
  }

  Object.entries(civilizationEffects).forEach(([stat, amount]) => {
    if (amount > 0) {
      positive.push(summarizeCivilizationEffect(stat, amount));
    }
  });

  if (!negative.length) {
    negative.push("系统代价被限制在局部扰动");
  }

  return {
    positive,
    negative,
    preview: [...positive, ...negative],
  };
}

function buildProceduralAction(seedKey, stage, slotIndex, worldModel, stageIndex) {
  const rand = createPRNG(`${seedKey}:${stage.key}:${slotIndex}`);
  const { invocation, archetype, method, cost, mutation } = chooseActionComponents(rand, stage);
  const effects = createEmptyEffects();
  const focusNiche = chooseTargetNiche(worldModel, archetype, rand);
  const focusLineage = chooseTargetLineage(worldModel, focusNiche?.key ?? "", rand);
  const primaryMagnitude = roundTo(0.7 + rand() * 0.8 + stageIndex * 0.05, 1);
  const secondaryMagnitude = roundTo(0.22 + rand() * 0.48, 1);
  const penaltyMagnitude = roundTo(0.28 + rand() * 0.78, 1);
  const mutationScale = roundTo(0.72 + rand() * 0.64, 2);
  const nicheBonus = roundTo(0.5 + rand() * 0.7 + stageIndex * 0.04, 1);
  const progressGain = roundTo(0.8 + rand() * 0.42 + archetype.progressBonus + method.progressBonus - cost.drag, 1);
  const nextStage = getNextStage(stageIndex);
  const crossStageGain = nextStage && rand() < 0.56 ? roundTo(0.12 + rand() * 0.36, 1) : 0;

  effects[archetype.primary] = roundTo(effects[archetype.primary] + primaryMagnitude, 1);
  effects[archetype.secondary] = roundTo(effects[archetype.secondary] + secondaryMagnitude * method.secondaryWeight, 1);
  effects[cost.parameter] = roundTo(effects[cost.parameter] - penaltyMagnitude * cost.weight, 1);
  effects[mutation.parameter] = roundTo(effects[mutation.parameter] + mutation.amount * mutationScale, 1);

  if (archetype.tempBias) {
    effects.temperatureC = roundTo(effects.temperatureC + archetype.tempBias * (1.2 + rand() * 2.1), 1);
  }
  if (cost.temperatureBias) {
    effects.temperatureC = roundTo(effects.temperatureC + cost.temperatureBias, 1);
  }

  const progress = {
    [stage.track]: progressGain,
  };

  if (nextStage && crossStageGain > 0) {
    progress[nextStage.track] = crossStageGain;
  }

  const lineageEffects = {
    vitality: 0,
    complexity: 0,
    cognition: 0,
    technology: 0,
    resilience: 0,
  };
  if (archetype.lineageStat) {
    lineageEffects[archetype.lineageStat] = roundTo(0.22 + rand() * 0.46 + stageIndex * 0.03, 1);
  }

  const civilizationEffects = {
    cohesion: 0,
    science: 0,
    industry: 0,
    astral: 0,
  };
  if (archetype.civilizationStat) {
    civilizationEffects[archetype.civilizationStat] = roundTo(0.18 + rand() * 0.36 + stageIndex * 0.03, 1);
  }

  const summary = buildActionSummary({
    effects,
    progress,
    focusNiche,
    focusLineage,
    lineageEffects,
    civilizationEffects,
    nicheBonus,
  });

  const focusLabel = focusLineage?.name ?? focusNiche?.label ?? archetype.title;
  const title = `${invocation.title}${focusLabel}${method.suffix}`;
  const flavorParts = [
    `${invocation.flavor}${focusLabel}，${archetype.flavor}`,
    focusNiche ? `焦点生态位锁定在${focusNiche.label}。` : "",
    focusLineage ? `目标谱系为${focusLineage.name}，其当前阶段是${focusLineage.stageLabel}。` : "",
    method.flavor,
    cost.flavor,
    mutation.flavor,
  ].filter(Boolean);

  return {
    id: `${stage.key}:${slotIndex}:${archetype.primary}:${cost.parameter}:${mutation.parameter}:${focusNiche?.key ?? "none"}`,
    title,
    cardSubtitle: focusLineage ? `${focusLineage.name} · ${focusNiche?.label ?? "无明确生态位"}` : `${focusNiche?.label ?? "全局干预"} · ${archetype.title}`,
    contextSummary: focusLineage
      ? `聚焦谱系：${focusLineage.name} · ${focusLineage.roleLabel} · ${focusLineage.nicheLabel}`
      : `聚焦生态位：${focusNiche?.label ?? "全局环境"}`,
    flavor: flavorParts.join(" "),
    effects,
    progress,
    lineageEffects,
    civilizationEffects,
    nicheBonus,
    focusNicheKey: focusNiche?.key ?? null,
    focusLineageId: focusLineage?.id ?? null,
    positiveEffects: summary.positive,
    negativeEffects: summary.negative,
    effectsPreview: summary.preview,
  };
}

export function pickThreeActions(seedKey, stage, worldModel, stageIndex) {
  return [0, 1, 2].map((slotIndex) => buildProceduralAction(seedKey, stage, slotIndex, worldModel, stageIndex));
}

export function getGeneratorSpaceLabel() {
  return formatGeneratorSpace();
}
