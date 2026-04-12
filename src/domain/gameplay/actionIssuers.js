import { roundTo } from "../../core/math.js";
import { PARAMETER_GUIDES, getGuideStatus } from "./parameterGuides.js";
import { deriveLineageCardProfile } from "./lineageCardProfiles.js";

export const ISSUER_TYPE_LABELS = {
  planet: "星球",
  environment: "环境",
  lineage: "生物",
  evolution: "生命进化",
  civilization: "文明",
};

const PARAMETER_CONTEXT = {
  temperatureC: {
    lowLabel: "严寒气候",
    highLabel: "过热气候",
    lowReason: "地表整体偏冷，海洋和代谢链都在收缩。",
    highReason: "热压正在堆积，海洋和大气都承受着额外蒸发负担。",
    planetSystemLabel: "大气与热循环",
    planetShortLabel: "热循环",
    secondaryKey: "water",
  },
  water: {
    lowLabel: "干涸水圈",
    highLabel: "泛滥水圈",
    lowReason: "液态水不足，生态边界和海陆循环都在断裂。",
    highReason: "海洋覆盖过高，陆地生态位和复杂边界带正在缩水。",
    planetSystemLabel: "全球水圈",
    planetShortLabel: "水圈",
    secondaryKey: "lifePotential",
  },
  atmosphere: {
    lowLabel: "稀薄大气",
    highLabel: "厚重大气",
    lowReason: "大气缓冲不足，恒星风和昼夜温差都在扩大破坏。",
    highReason: "高压与温室效应正在累积，环境开始变钝又失控。",
    planetSystemLabel: "大气护层",
    planetShortLabel: "大气层",
    secondaryKey: "temperatureC",
  },
  geology: {
    lowLabel: "沉寂地幔",
    highLabel: "躁动地幔",
    lowReason: "内部热流不足，板块、碳循环和地核驱动都在减弱。",
    highReason: "火山和板块过于频繁，生态位正在被反复打断。",
    planetSystemLabel: "地核与地幔",
    planetShortLabel: "地核",
    secondaryKey: "magneticField",
  },
  magneticField: {
    lowLabel: "脆弱磁层",
    highLabel: "激烈磁暴层",
    lowReason: "磁层保护不足，大气剥离和表面辐射都在上升。",
    highReason: "磁场活动过猛，全球扰动开始影响高空与极区环境。",
    planetSystemLabel: "磁层穹幕",
    planetShortLabel: "磁层",
    secondaryKey: "atmosphere",
  },
  lifePotential: {
    lowLabel: "生机塌陷带",
    highLabel: "生机爆发带",
    lowReason: "生命窗口正在收缩，谱系只能艰难保种。",
    highReason: "生物量增长过快，收益和失衡正在一起放大。",
    planetSystemLabel: "全球生境",
    planetShortLabel: "生境",
    secondaryKey: "water",
  },
};

const LINEAGE_PARAMETER_MAP = {
  chemosynthetic: { primaryKey: "geology", secondaryKey: "lifePotential", nicheKey: "hydrothermal", civilizationStat: null },
  phototrophic: { primaryKey: "atmosphere", secondaryKey: "water", nicheKey: "pelagic", civilizationStat: null },
  symbiotic: { primaryKey: "lifePotential", secondaryKey: "water", nicheKey: "littoral", civilizationStat: null },
  grazer: { primaryKey: "water", secondaryKey: "lifePotential", nicheKey: "pelagic", civilizationStat: null },
  predatory: { primaryKey: "lifePotential", secondaryKey: "temperatureC", nicheKey: "continental", civilizationStat: null },
  toolbearing: { primaryKey: "geology", secondaryKey: "atmosphere", nicheKey: "continental", civilizationStat: "cohesion" },
  orbital: { primaryKey: "magneticField", secondaryKey: "atmosphere", nicheKey: "aerial", civilizationStat: "astral" },
};

const CIVILIZATION_CARD_PROFILES = {
  hydrology: {
    shortLabel: "水圈局",
    titleTokens: ["潮", "海", "云", "渠", "汐", "湾", "闸", "湖"],
    primaryKey: "water",
    secondaryKey: "atmosphere",
    costKey: "geology",
    lineageStat: "resilience",
    civilizationStat: "industry",
    operationKeys: ["repair", "ration", "uplift"],
    operationTitles: {
      repair: ["回灌", "稳潮", "补海"],
      ration: ["限流", "蓄雨", "分汐"],
      uplift: ["引潮", "海渠", "云塔"],
      launch: ["潮港", "穹渠", "天闸"],
    },
    operationWeights: { repair: 1.12, ration: 0.94, uplift: 1.18, launch: 0.76 },
    flavor: "文明开始直接经营海陆循环、降水带和巨型调水工程。",
  },
  orbital: {
    shortLabel: "轨道署",
    titleTokens: ["轨", "环", "帆", "舱", "星", "港", "锚", "塔"],
    primaryKey: "magneticField",
    secondaryKey: "atmosphere",
    costKey: "geology",
    lineageStat: "technology",
    civilizationStat: "astral",
    operationKeys: ["repair", "ration", "uplift", "launch"],
    operationTitles: {
      repair: ["补轨", "稳舱", "校环"],
      ration: ["省燃", "封站", "护轨"],
      uplift: ["升轨", "列星", "铺环"],
      launch: ["星港", "天索", "远帆"],
    },
    operationWeights: { repair: 0.96, ration: 0.9, uplift: 1.1, launch: 1.28 },
    flavor: "文明把行星问题外推到轨道层，开始经营卫星、船坞和长期近地设施。",
  },
};

function parameterDeviation(key, value, guideSet = PARAMETER_GUIDES) {
  const guide = guideSet[key] ?? PARAMETER_GUIDES[key];
  if (!guide) {
    return {
      key,
      status: "ideal",
      severity: 0,
      direction: 0,
      value,
    };
  }

  const status = getGuideStatus(value, guide);
  if (status === "ideal") {
    const center = (guide.idealMin + guide.idealMax) / 2;
    const halfSpan = (guide.idealMax - guide.idealMin) / 2 || 1;
    const comfort = Math.max(0, 1 - Math.abs(value - center) / halfSpan);
    return {
      key,
      status,
      severity: roundTo(comfort * 0.28, 2),
      direction: 0,
      value,
    };
  }

  if (status === "low") {
    return {
      key,
      status,
      severity: roundTo((guide.idealMin - value) / Math.max(guide.idealMin - guide.scaleMin, 1), 2),
      direction: 1,
      value,
    };
  }

  return {
    key,
    status,
    severity: roundTo((value - guide.idealMax) / Math.max(guide.scaleMax - guide.idealMax, 1), 2),
    direction: -1,
    value,
  };
}

function describeParameterReason(key, status, value, guideSet = PARAMETER_GUIDES) {
  const context = PARAMETER_CONTEXT[key];
  const guide = guideSet[key] ?? PARAMETER_GUIDES[key];
  if (!context || !guide) {
    return "";
  }

  const valueLabel = key === "temperatureC" ? `${roundTo(value, 1)}${guide.unit}` : `${roundTo(value, 1)} ${guide.unit}`;
  if (status === "low") {
    return `${context.lowReason} 当前 ${guide.label} 为 ${valueLabel}。`;
  }
  if (status === "high") {
    return `${context.highReason} 当前 ${guide.label} 为 ${valueLabel}。`;
  }
  return `${guide.label} 处于平衡带，当前有机会把稳态转换成更大的生态红利。`;
}

function createPlanetIssuer(targetPlanetName, key, environment, guideSet) {
  const deviation = parameterDeviation(key, environment[key] ?? 0, guideSet);
  const context = PARAMETER_CONTEXT[key];
  const guide = guideSet[key] ?? PARAMETER_GUIDES[key];
  const center = guide ? (guide.idealMin + guide.idealMax) / 2 : 0;
  const idealDirection = (environment[key] ?? 0) <= center ? 1 : -1;

  return {
    key: `planet:${key}`,
    type: "planet",
    label: `${targetPlanetName}${context.planetSystemLabel}`,
    shortLabel: context.planetShortLabel,
    reason: describeParameterReason(key, deviation.status, deviation.value, guideSet),
    weight: roundTo(0.55 + deviation.severity * 1.35, 2),
    primaryKey: key,
    secondaryKey: context.secondaryKey,
    direction: deviation.direction === 0 ? idealDirection : deviation.direction,
    pressure: deviation.status === "ideal" ? "window" : "pressure",
    pressureValue: deviation.status === "ideal" ? 0 : roundTo(Math.max(0.18, deviation.severity), 2),
    focusNicheKey: null,
    focusNicheLabel: null,
    focusLineageId: null,
    focusLineageLabel: null,
    lineageStat: key === "lifePotential" ? "vitality" : "resilience",
    civilizationStat: key === "magneticField" ? "science" : null,
  };
}

function createEnvironmentIssuer(key, environment, guideSet) {
  const deviation = parameterDeviation(key, environment[key] ?? 0, guideSet);
  const context = PARAMETER_CONTEXT[key];

  if (deviation.status === "ideal") {
    return null;
  }

  return {
    key: `environment:${key}:${deviation.status}`,
    type: "environment",
    label: deviation.status === "low" ? context.lowLabel : context.highLabel,
    shortLabel: deviation.status === "low" ? context.lowLabel : context.highLabel,
    reason: describeParameterReason(key, deviation.status, deviation.value, guideSet),
    weight: roundTo(0.72 + deviation.severity * 1.6, 2),
    primaryKey: key,
    secondaryKey: context.secondaryKey,
    direction: deviation.direction,
    pressure: "pressure",
    pressureValue: roundTo(Math.max(0.24, deviation.severity), 2),
    focusNicheKey: null,
    focusNicheLabel: null,
    focusLineageId: null,
    focusLineageLabel: null,
    lineageStat: key === "lifePotential" ? "vitality" : "resilience",
    civilizationStat: key === "magneticField" ? "science" : null,
  };
}

function createOpportunityIssuer(environment, worldModel) {
  const dominantNiche = worldModel.ecosystem.dominantNiche;
  if (!dominantNiche) {
    return null;
  }

  const guideSet = PARAMETER_GUIDES;
  const waterDeviation = parameterDeviation("water", environment.water ?? 0, guideSet);
  const atmosphereDeviation = parameterDeviation("atmosphere", environment.atmosphere ?? 0, guideSet);
  const lifeDeviation = parameterDeviation("lifePotential", environment.lifePotential ?? 0, guideSet);
  const comfort = roundTo(Math.max(0.18, 0.9 - waterDeviation.severity - atmosphereDeviation.severity - lifeDeviation.severity), 2);

  return {
    key: `environment:opportunity:${dominantNiche.key}`,
    type: "environment",
    label: `${dominantNiche.label}扩张窗口`,
    shortLabel: dominantNiche.label,
    reason: `${dominantNiche.label} 当前 ${dominantNiche.statusLabel}，生态边界已经有条件向外扩张。`,
    weight: roundTo(0.66 + comfort, 2),
    primaryKey: "lifePotential",
    secondaryKey:
      dominantNiche.key === "hydrothermal"
        ? "geology"
        : dominantNiche.key === "continental"
          ? "atmosphere"
          : dominantNiche.key === "aerial"
            ? "magneticField"
            : "water",
    direction: 1,
    pressure: "window",
    pressureValue: 0,
    focusNicheKey: dominantNiche.key,
    focusNicheLabel: dominantNiche.label,
    focusLineageId: null,
    focusLineageLabel: null,
    lineageStat: worldModel.ecosystem.activeCount >= 3 ? "complexity" : "vitality",
    civilizationStat: worldModel.civilization.statusLabel.includes("文明") ? "cohesion" : null,
  };
}

function metricValue(civilization, key) {
  return Number(civilization?.[key] ?? 0);
}

function createCivilizationIssuer(profileKey, worldModel, civilization, environment) {
  const profile = CIVILIZATION_CARD_PROFILES[profileKey];
  if (!profile) {
    return null;
  }

  const statusLabel = worldModel.civilization.statusLabel ?? "文明雏形";
  const metric = metricValue(civilization, profile.civilizationStat);
  const pressure =
    profileKey === "hydrology"
      ? environment.water < 4.4 || environment.atmosphere < 4.4 || metric < 3.2
      : environment.magneticField < 4.6 || environment.atmosphere < 4.2 || metric < 3.8;
  const reason =
    profileKey === "hydrology"
      ? `${statusLabel} 已开始经营母星水圈。当前水量 ${environment.water}/10、大气 ${environment.atmosphere}/10，文明工业为 ${metricValue(civilization, "industry")}/10。水圈工程会直接决定海陆边界和生态承载。`
      : `${statusLabel} 已把视线推到近地轨道。当前磁场 ${environment.magneticField}/10、大气 ${environment.atmosphere}/10，文明远航为 ${metricValue(civilization, "astral")}/10。轨道设施能否站稳，取决于近空环境和工程连续性。`;
  const pressureValue =
    profileKey === "hydrology"
      ? roundTo(Math.max(0.24, (4.8 - environment.water) * 0.12 + (4.8 - environment.atmosphere) * 0.08), 2)
      : roundTo(Math.max(0.24, (5 - environment.magneticField) * 0.1 + (4.6 - environment.atmosphere) * 0.08), 2);

  return {
    key: `civilization:${profileKey}`,
    type: "civilization",
    label: `${statusLabel}${profile.shortLabel}`,
    shortLabel: profile.shortLabel,
    reason,
    weight: roundTo(0.94 + metric * 0.14 + (pressure ? 0.24 : 0.46), 2),
    primaryKey: profile.primaryKey,
    secondaryKey: profile.secondaryKey,
    direction: 1,
    pressure: pressure ? "pressure" : "growth",
    pressureValue: pressure ? pressureValue : 0,
    focusNicheKey: worldModel.ecosystem.dominantNiche?.key ?? null,
    focusNicheLabel: worldModel.ecosystem.dominantNiche?.label ?? null,
    focusLineageId: null,
    focusLineageLabel: worldModel.lineages.dominantLineages?.[0]?.name
      ? `${worldModel.lineages.dominantLineages[0].name} · ${statusLabel}`
      : null,
    lineageStat: profile.lineageStat,
    civilizationStat: profile.civilizationStat,
    civilizationProfile: profile,
  };
}

function lineageCivilizationStat(lineage) {
  if ((lineage.technology ?? 0) >= 5) {
    return "astral";
  }
  if ((lineage.cognition ?? 0) >= 5.5) {
    return "science";
  }
  if ((lineage.complexity ?? 0) >= 5) {
    return "cohesion";
  }
  return null;
}

function lineageEvolutionContext(lineage) {
  if ((lineage.evolutionLevel ?? 0) <= 0 || !lineage.evolutionBranchLabel || lineage.evolutionBranchLabel === "原生型") {
    return "仍处于原生型，发牌主要受初始代谢路线驱动。";
  }

  return `当前已转入 ${lineage.evolutionBranchLabel} L${lineage.evolutionLevel}，${lineage.evolutionProgressLabel ?? "进化仍在继续"}。`;
}

function lineageFoodContext(lineage) {
  if (!lineage.trophicRoleLabel) {
    return "";
  }

  return `${lineage.formLabel ?? lineage.roleLabel} 当前处于${lineage.trophicRoleLabel}位阶，食物链状态为${lineage.foodChainLabel ?? "基本平衡"}。`;
}

function createLineageIssuer(lineage) {
  const profile = LINEAGE_PARAMETER_MAP[lineage.roleKey] ?? LINEAGE_PARAMETER_MAP.symbiotic;
  const lineageProfile = deriveLineageCardProfile(lineage);
  const underPressure = lineage.extinctionRiskLabel === "灭绝警报" || (lineage.driftPenalty ?? 0) >= 0.5 || (lineage.populationDelta ?? 0) < 0;
  const populationWeight = Math.min((lineage.population ?? 0) / 40, 1.2);
  const advancedLineage =
    ["sapient", "starfaring"].includes(lineage.formKey) ||
    (lineage.cognition ?? 0) >= 5 ||
    (lineage.technology ?? 0) >= 4.5;
  const issuerSourceLabel = advancedLineage ? ISSUER_TYPE_LABELS.lineage : ISSUER_TYPE_LABELS.evolution;
  const issuerReason = advancedLineage
    ? `${lineage.name} 正在以${lineage.formLabel ?? lineage.roleLabel}在 ${lineage.nicheLabel} 活动，种群 ${lineage.population ?? 0}，当前${lineage.populationTrendLabel}。${lineageEvolutionContext(lineage)} ${lineageFoodContext(lineage)} ${lineage.driftSummary ?? ""}`.trim()
    : `${lineage.name} 仍处于${lineage.formLabel ?? "生命萌芽"}阶段，当前种群 ${lineage.population ?? 0}，可试探 ${lineage.evolutionBranchOptions ?? 1} 条分化路线。环境会决定它能往哪条路继续活下来。${lineageFoodContext(lineage)} ${lineage.driftSummary ?? ""}`.trim();

  return {
    key: `lineage:${lineage.id}`,
    type: "lineage",
    label: lineage.name,
    shortLabel: lineage.name,
    sourceLabel: issuerSourceLabel,
    issuerMode: advancedLineage ? "lineage" : "evolution",
    reason: issuerReason,
    weight: roundTo(0.82 + populationWeight + (underPressure ? 0.44 : 0.24) + Math.min((lineage.evolutionLevel ?? 0) * 0.04, 0.8), 2),
    primaryKey: lineageProfile.primaryKey ?? profile.primaryKey,
    secondaryKey: lineageProfile.secondaryKey ?? profile.secondaryKey,
    direction: 1,
    pressure: underPressure ? "pressure" : "growth",
    pressureValue: underPressure ? roundTo(Math.max(0.24, (lineage.driftPenalty ?? 0) + 0.18), 2) : 0,
    focusNicheKey: lineage.nicheKey ?? profile.nicheKey,
    focusNicheLabel: lineage.nicheLabel ?? profile.nicheKey,
    focusLineageId: lineage.id,
    formLabel: lineage.formLabel ?? lineage.roleLabel,
    focusLineageLabel:
      (lineage.evolutionLevel ?? 0) > 0
        ? `${lineage.name} · ${lineage.formLabel ?? lineage.roleLabel} · ${lineage.evolutionBranchLabel} L${lineage.evolutionLevel}`
        : `${lineage.name} · ${lineage.formLabel ?? lineage.roleLabel}`,
    lineageStat: underPressure ? "resilience" : lineageProfile.preferredStat ?? lineage.growthFocus ?? "vitality",
    civilizationStat: lineageProfile.civilizationStat ?? lineageCivilizationStat(lineage) ?? profile.civilizationStat,
    evolutionBranchLabel: lineage.evolutionBranchLabel,
    evolutionLevel: lineage.evolutionLevel ?? 0,
    lineageProfile,
  };
}

export function scanActionIssuers({ targetPlanetName, environment, worldModel, lineages, civilization, stageIndex, guideSet = PARAMETER_GUIDES }) {
  const issuers = [];

  const planetKeys = ["temperatureC", "water", "atmosphere", "geology", "magneticField"];
  planetKeys.forEach((key) => {
    issuers.push(createPlanetIssuer(targetPlanetName, key, environment, guideSet));
  });

  Object.keys(guideSet)
    .map((key) => createEnvironmentIssuer(key, environment, guideSet))
    .filter(Boolean)
    .sort((left, right) => right.weight - left.weight)
    .slice(0, 3)
    .forEach((issuer) => issuers.push(issuer));

  const opportunityIssuer = createOpportunityIssuer(environment, worldModel);
  if (opportunityIssuer) {
    issuers.push(opportunityIssuer);
  }

  lineages
    .filter((lineage) => !lineage.extinct && ((lineage.population ?? 0) > 0 || lineage.emerged))
    .sort((left, right) => (right.population ?? 0) - (left.population ?? 0) || (right.score ?? 0) - (left.score ?? 0))
    .slice(0, 10)
    .forEach((lineage) => issuers.push(createLineageIssuer(lineage)));

  if (stageIndex >= 3) {
    const hydrologyIssuer = createCivilizationIssuer("hydrology", worldModel, civilization, environment);
    if (hydrologyIssuer) {
      issuers.push(hydrologyIssuer);
    }
  }

  if (stageIndex >= 4 && ((civilization?.astral ?? 0) >= 1.8 || (civilization?.science ?? 0) >= 4.2 || (civilization?.industry ?? 0) >= 4.4)) {
    const orbitalIssuer = createCivilizationIssuer("orbital", worldModel, civilization, environment);
    if (orbitalIssuer) {
      issuers.push(orbitalIssuer);
    }
  }

  return issuers;
}
