import { average, clamp, roundTo } from "../../core/math.js";
import { createPRNG, pick } from "../../core/random.js";
import {
  advanceEvolutionState,
  buildEvolutionTreeView,
  createInitialEvolutionState,
  evolveLineageState,
  getEvolutionBranch,
  getEvolutionNode,
  getEvolutionThreshold,
} from "./evolutionBranches.js";
import { resolveFoodWebEffects } from "./foodWeb.js";
import { deriveLineageForm } from "./lineageForms.js";
import { createSproutSeedProfiles } from "./sproutSpecies.js";

const LINEAGE_NAME_PREFIXES = ["盐", "雾", "霜", "潮", "曜", "弧", "黛", "硫", "镜", "辉", "炽", "玄"];
const LINEAGE_NAME_ROOTS = ["菌", "幕", "脉", "群", "鞭", "网", "芽", "冠", "簇", "裔", "巢", "珊"];
const LINEAGE_NAME_SUFFIXES = ["体", "群", "裔", "带", "簇", "幕", "团"];

const LINEAGE_ROLES = [
  {
    key: "chemosynthetic",
    label: "化能菌幕",
    unlockStageIndex: 1,
    nicheKeys: ["hydrothermal", "subsurface"],
    traits: ["矿物代谢", "耐压胞壁"],
    growthFocus: "resilience",
  },
  {
    key: "phototrophic",
    label: "光合浮膜",
    unlockStageIndex: 1,
    nicheKeys: ["pelagic", "littoral", "aerial"],
    traits: ["光捕获", "群落扩张"],
    growthFocus: "vitality",
  },
  {
    key: "symbiotic",
    label: "共生网群",
    unlockStageIndex: 2,
    nicheKeys: ["littoral", "continental", "subsurface"],
    traits: ["共生节点", "资源互换"],
    growthFocus: "complexity",
  },
  {
    key: "grazer",
    label: "滤食游群",
    unlockStageIndex: 2,
    nicheKeys: ["pelagic", "littoral", "continental"],
    traits: ["滤食器官", "迁徙群游"],
    growthFocus: "vitality",
  },
  {
    key: "predatory",
    label: "捕食脉系",
    unlockStageIndex: 2,
    nicheKeys: ["pelagic", "continental", "cryo"],
    traits: ["高速竞争", "器官分化"],
    growthFocus: "complexity",
  },
  {
    key: "toolbearing",
    label: "工具谱系",
    unlockStageIndex: 3,
    nicheKeys: ["continental", "littoral", "subsurface"],
    traits: ["精细操控", "长期记忆"],
    growthFocus: "cognition",
  },
  {
    key: "orbital",
    label: "轨道母群",
    unlockStageIndex: 4,
    nicheKeys: ["continental", "aerial", "littoral"],
    traits: ["系统工程", "群体叙事"],
    growthFocus: "technology",
  },
];

const ENVIRONMENT_BASELINE_KEYS = [
  { key: "temperatureC", label: "温度", unit: "°C", tolerance: 34, weight: 0.3 },
  { key: "water", label: "水量", unit: "/10", tolerance: 1.8, weight: 0.16 },
  { key: "atmosphere", label: "大气", unit: "/10", tolerance: 1.7, weight: 0.16 },
  { key: "geology", label: "地质", unit: "/10", tolerance: 1.9, weight: 0.14 },
  { key: "magneticField", label: "磁场", unit: "/10", tolerance: 1.8, weight: 0.12 },
  { key: "lifePotential", label: "生机", unit: "/10", tolerance: 1.6, weight: 0.12 },
];

const LINEAGE_ENVIRONMENT_TOLERANCE = {
  chemosynthetic: { temperatureC: 1.25, geology: 1.2, atmosphere: 0.88 },
  phototrophic: { water: 1.18, atmosphere: 1.08, magneticField: 0.92 },
  symbiotic: { water: 1.1, lifePotential: 1.08, geology: 0.92 },
  grazer: { water: 1.12, atmosphere: 1.04, lifePotential: 1.08 },
  predatory: { temperatureC: 1.08, lifePotential: 1.04, water: 0.92 },
  toolbearing: { atmosphere: 1.12, geology: 1.06, magneticField: 1.06 },
  orbital: { magneticField: 1.24, atmosphere: 1.16, water: 0.9 },
};

const LINEAGE_ROLE_BY_KEY = Object.fromEntries(LINEAGE_ROLES.map((role) => [role.key, role]));

function createName(rand) {
  return `${pick(rand, LINEAGE_NAME_PREFIXES)}${pick(rand, LINEAGE_NAME_ROOTS)}${pick(rand, LINEAGE_NAME_SUFFIXES)}`;
}

function createSproutName(index, branchGeneration = 0) {
  const prefix = branchGeneration > 0 ? "分芽" : "萌芽";
  return `${prefix}${index + 1}`;
}

function resolveLineageRole(roleKey) {
  return LINEAGE_ROLE_BY_KEY[roleKey] ?? LINEAGE_ROLE_BY_KEY.symbiotic;
}

function resolveUnlockStageIndex(lineageLike) {
  const rawValue = lineageLike?.unlockStageIndex;
  if (Number.isFinite(rawValue)) {
    return rawValue;
  }

  return resolveLineageRole(lineageLike?.roleKey).unlockStageIndex ?? 1;
}

function resolveGrowthFocus(lineageLike) {
  const rawValue = lineageLike?.growthFocus;
  if (typeof rawValue === "string" && rawValue && rawValue !== "undefined") {
    return rawValue;
  }

  return resolveLineageRole(lineageLike?.roleKey).growthFocus ?? "vitality";
}

function stageLabelFromStats(lineage) {
  if ((lineage.evolutionLevel ?? 0) <= 0 && (lineage.complexity ?? 0) < 2.2) {
    return "生命萌芽";
  }
  if (lineage.technology >= 7) {
    return "星海生命";
  }
  if (lineage.technology >= 5) {
    return "轨道物种";
  }
  if (lineage.cognition >= 6) {
    return "智慧物种";
  }
  if (lineage.complexity >= 5) {
    return "大型动物";
  }
  if (lineage.vitality >= 4) {
    return "原始动物";
  }
  return "微生物群";
}

function statusLabel(active, score) {
  if (!active) {
    return "潜伏";
  }
  if (score >= 7) {
    return "主导";
  }
  if (score >= 4.5) {
    return "扩张";
  }
  return "保种";
}

function populationTrendLabel(delta) {
  if (delta >= 8) {
    return "爆发增长";
  }
  if (delta >= 3) {
    return "稳步扩张";
  }
  if (delta >= 0) {
    return "基本持平";
  }
  if (delta > -6) {
    return "缓慢衰退";
  }
  return "急剧萎缩";
}

function extinctionRiskLabel(population, delta) {
  if (population <= 0) {
    return "已灭绝";
  }
  if (population <= 6 || population + delta <= 3) {
    return "灭绝警报";
  }
  if (population <= 14 || delta < 0) {
    return "高压生存";
  }
  return "种群稳定";
}

function formatEnvironmentValue(key, value) {
  const normalized = roundTo(value, 1);
  return key === "temperatureC" ? `${normalized}°C` : `${normalized}/10`;
}

function captureBirthEnvironment(environment) {
  return ENVIRONMENT_BASELINE_KEYS.reduce((snapshot, entry) => {
    snapshot[entry.key] = roundTo(environment[entry.key] ?? 0, 1);
    return snapshot;
  }, {});
}

function formatBirthEnvironmentLabel(snapshot) {
  return ENVIRONMENT_BASELINE_KEYS
    .slice(0, 5)
    .map((entry) => `${entry.label} ${formatEnvironmentValue(entry.key, snapshot[entry.key] ?? 0)}`)
    .join(" · ");
}

function evolutionStatusLabel(lineage) {
  const maxDepth = lineage.evolutionMaxDepth ?? 5;
  if ((lineage.evolutionLevel ?? 0) >= maxDepth) {
    return "终阶定型";
  }
  if ((lineage.evolutionLevel ?? 0) >= Math.max(4, maxDepth - 1)) {
    return "高阶跃迁";
  }
  if ((lineage.evolutionLevel ?? 0) >= Math.max(3, maxDepth - 2)) {
    return "中阶演化";
  }
  if ((lineage.evolutionLevel ?? 0) >= 1) {
    return "初阶分化";
  }
  return "原生型";
}

function evolutionProgressLabel(lineage) {
  if ((lineage.evolutionLevel ?? 0) >= (lineage.evolutionMaxDepth ?? 5)) {
    return "终阶完成";
  }
  return `下一阶 ${Math.round((lineage.evolutionProgressRatio ?? 0) * 100)}%`;
}

function evolutionSummary(lineage, branch) {
  if (!branch || (lineage.evolutionLevel ?? 0) <= 0) {
    return `仍处于生命萌芽阶段，当前环境大约允许它朝 ${lineage.evolutionBranchOptions ?? 1} 条候选路线试探分化。`;
  }

  const currentNode = lineage.evolutionCurrentNode;
  return `${branch.summary} 当前形态为${currentNode?.formLabel ?? lineage.formLabel ?? "未知形态"}，名称已进化为${currentNode?.name ?? lineage.name}，当前已进化到 L${lineage.evolutionLevel}，${evolutionProgressLabel(lineage)}。`;
}

function branchOptionCount(lineage, ecosystem, environment) {
  const stabilityBoost = ecosystem.stabilityScore >= 6 ? 1 : 0;
  const abundanceBoost = (environment.lifePotential ?? 0) >= 5.4 && (lineage.population ?? 0) >= 28 ? 1 : 0;
  const complexityBoost = (lineage.complexity ?? 0) >= 3.8 ? 1 : 0;
  const orbitalBoost = (lineage.technology ?? 0) >= 3.4 ? 1 : 0;
  const evolutionBoost = (lineage.evolutionLevel ?? 0) >= 2 ? 1 : 0;
  const matureBoost = (lineage.evolutionLevel ?? 0) >= 4 ? 1 : 0;
  return Math.max(1, Math.min(6, 1 + stabilityBoost + abundanceBoost + complexityBoost + orbitalBoost + evolutionBoost + matureBoost));
}

function summarizeFoodWeb(activeLineages, totalPopulation) {
  if (!activeLineages.length || totalPopulation <= 0) {
    return {
      label: "空白生态",
      detail: "当前还没有足够的活跃种群形成完整食物链。",
      imbalanceScore: 0,
      alertEntry: null,
    };
  }

  const producerShare =
    activeLineages
      .filter((lineage) => ["producer", "symbiont"].includes(lineage.trophicRoleKey))
      .reduce((sum, lineage) => sum + (lineage.population ?? 0), 0) / totalPopulation;
  const predatorShare =
    activeLineages
      .filter((lineage) => ["predator", "apex", "sapient"].includes(lineage.trophicRoleKey))
      .reduce((sum, lineage) => sum + (lineage.population ?? 0), 0) / totalPopulation;
  const topShare = Math.max(...activeLineages.map((lineage) => (lineage.population ?? 0) / totalPopulation));
  const imbalanceScore = roundTo(average(activeLineages.map((lineage) => lineage.ecologyImbalance ?? 0)), 2);

  let label = "食物网稳定";
  let detail = "生产者、植食者和捕食者暂时维持了可持续比例。";

  if (producerShare < 0.18) {
    label = "生产者短缺";
    detail = "基础生物量不够，后续所有高阶消费者都会持续掉血。";
  } else if (predatorShare > 0.42) {
    label = "捕食过载";
    detail = "捕食者增长过快，猎物恢复速度跟不上，系统会反咬高阶谱系。";
  } else if (topShare > 0.58) {
    label = "单一霸权";
    detail = `${activeLineages[0]?.name ?? "主导谱系"} 独占过多生物量，任何崩口都会被放大。`;
  } else if (imbalanceScore >= 0.42) {
    label = "食物网偏斜";
    detail = "生态层级开始错位，局部崩口会往整张食物网扩散。";
  }

  return {
    label,
    detail,
    imbalanceScore,
    alertEntry:
      imbalanceScore >= 0.42
        ? {
            title: label,
            detail,
            state: "warning",
          }
        : null,
  };
}

function environmentTolerance(lineage, key, baseTolerance) {
  const lineageModifier = LINEAGE_ENVIRONMENT_TOLERANCE[lineage.roleKey]?.[key] ?? 1;
  const resilienceModifier = 1 + clamp(((lineage.resilience ?? 0) - 4) * 0.045, -0.18, 0.22);
  const adaptationLevel = lineage.adaptationProfile?.[key] ?? 0;
  const adaptationModifier = 1 + adaptationLevel * 0.12;
  return baseTolerance * lineageModifier * resilienceModifier * adaptationModifier;
}

function harshWorldPressure(lineage, environment) {
  const nicheKey = lineage.nicheKey;
  const subterranean = ["subsurface", "hydrothermal"].includes(nicheKey);
  const cryo = nicheKey === "cryo";
  const extremophile = subterranean || cryo || lineage.roleKey === "chemosynthetic";
  const aerial = nicheKey === "aerial";
  const aquatic = ["pelagic", "littoral"].includes(nicheKey);
  const pressure = {
    life: 0,
    atmosphere: 0,
    water: 0,
    thermalBonus: 0,
  };

  if ((environment.lifePotential ?? 0) <= 1.2) {
    pressure.life = extremophile ? 0.8 : aquatic ? 4.8 : 3.8;
  } else if ((environment.lifePotential ?? 0) <= 3.8) {
    pressure.life = extremophile ? 0.4 : aquatic ? 3.2 : 2.2;
  }

  if ((environment.atmosphere ?? 0) <= 0.8) {
    pressure.atmosphere = subterranean ? 0.2 : cryo ? 0.6 : aquatic ? 1.8 : aerial ? 4.6 : 3.2;
  } else if ((environment.atmosphere ?? 0) <= 2.5) {
    pressure.atmosphere = subterranean ? 0.1 : cryo ? 0.4 : aquatic ? 1.2 : aerial ? 3.2 : 2.4;
  }

  if ((environment.water ?? 0) <= 0.8) {
    pressure.water = subterranean ? 0.3 : cryo ? 0.6 : lineage.roleKey === "phototrophic" ? 4.4 : aquatic ? 4.8 : 2.2;
  } else if ((environment.water ?? 0) <= 2.2) {
    pressure.water = subterranean ? 0.1 : cryo ? 0.3 : lineage.roleKey === "phototrophic" ? 2.8 : aquatic ? 3.1 : 1.2;
  }

  if ((environment.temperatureC ?? 0) <= -80) {
    pressure.thermalBonus = cryo ? 2.2 : extremophile ? 1.1 : 0;
  } else if ((environment.temperatureC ?? 0) >= 95) {
    pressure.thermalBonus = subterranean || lineage.roleKey === "chemosynthetic" ? 1.8 : 0;
  }

  const adaptation = lineage.adaptationProfile ?? {};
  const waterShield = 1 - clamp((adaptation.water ?? 0) * 0.12 + (adaptation.geology ?? 0) * 0.03, 0, 0.58);
  const atmosphereShield = 1 - clamp((adaptation.atmosphere ?? 0) * 0.12 + (adaptation.magneticField ?? 0) * 0.04, 0, 0.58);
  const lifeShield = 1 - clamp((adaptation.lifePotential ?? 0) * 0.14 + (adaptation.geology ?? 0) * 0.03, 0, 0.62);
  const thermalGain = clamp((adaptation.temperatureC ?? 0) * 0.18 + (adaptation.geology ?? 0) * 0.04, 0, 1.2);

  pressure.water = roundTo(pressure.water * waterShield, 2);
  pressure.atmosphere = roundTo(pressure.atmosphere * atmosphereShield, 2);
  pressure.life = roundTo(pressure.life * lifeShield, 2);
  pressure.thermalBonus = roundTo(pressure.thermalBonus + thermalGain, 2);

  return pressure;
}

function adaptationSummary(lineage) {
  const topEntries = Object.entries(lineage.adaptationProfile ?? {})
    .filter(([, value]) => value > 0)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3);

  if (!topEntries.length) {
    return "尚未形成明确环境适应。";
  }

  const labels = {
    temperatureC: "温度",
    water: "水域",
    atmosphere: "大气",
    geology: "地质",
    magneticField: "磁场",
    lifePotential: "生境",
  };

  return `主适应：${topEntries.map(([key, value]) => `${labels[key] ?? key} ${value} 级`).join(" / ")}。`;
}

function recentAdaptationSummary(lineage) {
  const recent = [...(lineage.adaptationHistory ?? [])].slice(-3).reverse();
  if (!recent.length) {
    return "最近尚未发生定向适应跃迁。";
  }

  return recent.map((entry) => `L${entry.level} 获得${entry.label}`).join(" · ");
}

function describeDriftState(score) {
  if (score >= 0.85) {
    return "重度失配";
  }
  if (score >= 0.5) {
    return "中度失配";
  }
  if (score >= 0.22) {
    return "轻度偏移";
  }
  return "环境匹配";
}

function summarizeDrift(entries) {
  if (!entries.length) {
    return "当前环境仍接近孕育时的生境。";
  }

  const topEntries = entries
    .filter((entry) => entry.strain >= 0.08)
    .sort((left, right) => right.strain - left.strain)
    .slice(0, 2);

  if (!topEntries.length) {
    return "环境有轻微波动，但仍在可适应范围内。";
  }

  return `当前比孕育期更${topEntries.map((entry) => entry.trend).join("，")}。`;
}

function evolutionRamp(level, startLevel, step, cap = 10) {
  if ((level ?? 0) < startLevel) {
    return 0;
  }

  return roundTo(Math.min(cap, 1 + (level - startLevel) * step), 2);
}

function calculateEnvironmentDrift(lineage, environment, birthEnvironment) {
  if (!birthEnvironment) {
    return {
      penaltyScore: 0,
      stateLabel: "尚未孕育",
      summary: "该谱系仍未形成稳定孕育环境。",
      dominantChanges: [],
    };
  }

  const entries = ENVIRONMENT_BASELINE_KEYS.map((entry) => {
    const current = environment[entry.key] ?? 0;
    const baseline = birthEnvironment[entry.key] ?? 0;
    const delta = roundTo(current - baseline, 1);
    const tolerance = environmentTolerance(lineage, entry.key, entry.tolerance);
    const strain = clamp(Math.max(Math.abs(delta) - tolerance * 0.18, 0) / tolerance, 0, 1.6);
    const trend =
      entry.key === "temperatureC"
        ? delta > 0
          ? "炎热"
          : "寒冷"
        : delta > 0
          ? `${entry.label}更高`
          : `${entry.label}更低`;

    return {
      ...entry,
      current,
      baseline,
      delta,
      tolerance,
      strain,
      trend,
    };
  });

  const penaltyScore = roundTo(entries.reduce((sum, entry) => sum + entry.strain * entry.weight, 0), 2);

  return {
    penaltyScore,
    stateLabel: describeDriftState(penaltyScore),
    summary: summarizeDrift(entries),
    dominantChanges: entries
      .filter((entry) => entry.strain >= 0.08)
      .sort((left, right) => right.strain - left.strain)
      .slice(0, 3),
  };
}

export function createInitialLineages(seedKey, ecosystem, sproutContext = {}) {
  const { environment = {}, system = null, planet = null } = sproutContext;
  const sproutProfiles = createSproutSeedProfiles({
    seedKey,
    environment,
    ecosystem,
    star: system?.star ?? null,
    planet,
  });

  return sproutProfiles.map((profile, index) => {
    const rand = createPRNG(`${seedKey}:lineage:${profile.key}:${index}`);
    const sproutName = createSproutName(index, 0);

    return {
      id: `lineage:${profile.key}:${index}`,
      name: sproutName,
      baseName: profile.label,
      sproutName,
      speciesKey: profile.key,
      speciesLabel: profile.label,
      speciesSummary: profile.summary ?? "",
      roleKey: profile.roleKey,
      roleLabel: profile.roleLabel ?? "生命萌芽",
      nicheKey: profile.nicheKey,
      traits: [...(profile.traits ?? [])],
      unlockStageIndex: resolveUnlockStageIndex(profile),
      growthFocus: resolveGrowthFocus(profile),
      vitality: roundTo((profile.statBase?.vitality ?? 1) + rand() * 0.6, 1),
      complexity: roundTo((profile.statBase?.complexity ?? 0.4) + rand() * 0.4, 1),
      cognition: 0,
      technology: 0,
      resilience: roundTo((profile.statBase?.resilience ?? 1.2) + rand() * 0.6, 1),
      population: 0,
      populationDelta: 0,
      populationTrendLabel: "尚未出现",
      extinctionRiskLabel: "尚未出现",
      emerged: false,
      extinct: false,
      extinctTurn: null,
      birthEnvironment: null,
      birthEnvironmentLabel: "",
      birthTurn: null,
      birthStageLabel: "",
      environmentDrift: null,
      driftPenalty: 0,
      lineageDepth: 0,
      daughterCount: 0,
      lastSpeciationTurn: null,
      ancestorId: null,
      ancestorName: null,
      evolutionBranchOptions: 1,
      evolution: profile.evolution ?? { families: [], maxDepth: 5 },
      ...createInitialEvolutionState(profile.evolution),
    };
  });
}

function spawnBranchingLineages(lineages, { stageIndex, turn, stageLabel, ecosystem, environment }) {
  if (stageIndex < 1 || lineages.length >= 128) {
    return lineages;
  }

  const nextLineages = [...lineages];
  const availableSlots = Math.max(0, 128 - nextLineages.length);
  let createdCount = 0;

  for (let index = 0; index < nextLineages.length && createdCount < availableSlots; index += 1) {
    const lineage = nextLineages[index];
    if (
      lineage.extinct ||
      !lineage.emerged ||
      (lineage.population ?? 0) < 36 ||
      (lineage.daughterCount ?? 0) >= 8 ||
      (lineage.lastSpeciationTurn ?? -999) >= turn - 5 ||
      (lineage.driftPenalty ?? 0) >= 0.9 ||
      lineage.extinctionRiskLabel === "灭绝警报" ||
      (lineage.evolutionLevel ?? 0) >= (lineage.evolutionMaxDepth ?? 10)
    ) {
      continue;
    }

    const threshold = lineage.nextEvolutionThreshold ?? getEvolutionThreshold(lineage.evolutionLevel ?? 0);
    if ((lineage.evolutionProgress ?? 0) < threshold) {
      continue;
    }

    const rand = createPRNG(`${lineage.id}:branch:${turn}:${stageIndex}`);
    const progressOverflow = Math.max((lineage.evolutionProgress ?? 0) - threshold, 0);
    const branchChance = clamp(
      0.24 +
        (ecosystem.stabilityScore - 4.8) * 0.1 +
        ((environment.lifePotential ?? 0) - 4.8) * 0.08 +
        ((lineage.population ?? 0) - 40) * 0.003 +
        Math.max((lineage.evolutionLevel ?? 0) - 1, 0) * 0.05 +
        progressOverflow * 0.05,
      0.14,
      0.96,
    );
    if (rand() > branchChance) {
      continue;
    }

    const fullEvolutionChance = clamp(
      0.0015 +
        Math.max((lineage.evolutionLevel ?? 0) - 4, 0) * 0.0012 +
        Math.max((lineage.population ?? 0) - 120, 0) * 0.00004 +
        progressOverflow * 0.004,
      0.0015,
      0.018,
    );
    const fullEvolution = rand() < fullEvolutionChance;

    const maxBranches = Math.min(
      availableSlots - createdCount,
      2,
      fullEvolution ? 1 : Math.max(1, Math.floor((lineage.evolutionProgress ?? 0) / Math.max(threshold, 0.1))),
    );
    if (maxBranches <= 0) {
      continue;
    }

    const branchCount =
      fullEvolution || maxBranches === 1
        ? 1
        : rand() < clamp(0.28 + progressOverflow * 0.08 + ((lineage.population ?? 0) - 72) * 0.002, 0.18, 0.72)
          ? 2
          : 1;

    const transferRatio = fullEvolution
      ? 1
      : clamp(
          0.12 +
            ((lineage.population ?? 0) - 36) * 0.0012 +
            Math.max((lineage.evolutionLevel ?? 0) - 1, 0) * 0.015 +
            progressOverflow * 0.03,
          0.12,
          0.36,
        );
    const totalTransfer = fullEvolution
      ? lineage.population ?? 0
      : Math.min((lineage.population ?? 0) - 18, Math.round((lineage.population ?? 0) * transferRatio));
    if (totalTransfer <= 0) {
      continue;
    }

    const thresholdCost = threshold * branchCount;
    const remainingProgress = Math.max(0, roundTo((lineage.evolutionProgress ?? 0) - thresholdCost, 2));
    const remainingPopulation = fullEvolution ? 0 : Math.max(6, (lineage.population ?? 0) - totalTransfer);
    nextLineages[index] = {
      ...lineage,
      population: remainingPopulation,
      populationDelta: (lineage.populationDelta ?? 0) - totalTransfer,
      daughterCount: (lineage.daughterCount ?? 0) + branchCount,
      lastSpeciationTurn: turn,
      evolutionProgress: remainingProgress,
      evolutionProgressRatio: roundTo(Math.min(remainingProgress / Math.max(threshold, 0.1), 1), 2),
      fullEvolution,
    };

    const directionPlan = branchCount === 2 ? ["left", "right"] : [rand() > 0.5 ? "right" : "left"];
    const splitPopulation = Math.max(8, Math.round(totalTransfer / branchCount));
    for (let childIndex = 0; childIndex < branchCount; childIndex += 1) {
      const preferredDirection = directionPlan[Math.min(childIndex, directionPlan.length - 1)];
      const childEvolution = evolveLineageState(
        {
          ...lineage,
          evolutionProgress: Math.max(lineage.evolutionProgress ?? 0, threshold),
        },
        {
          environment,
          stageIndex,
          turn,
          forceFullEvolution: fullEvolution,
        },
        {
          levels: 1,
          preferredDirection,
          fullEvolution,
        },
      );
      const childNode = getEvolutionNode(childEvolution, childEvolution.evolutionLevel);
      if (!childNode || (childEvolution.evolutionLevel ?? 0) <= (lineage.evolutionLevel ?? 0)) {
        continue;
      }

      const childNiche = ecosystem.niches[(childIndex + index) % Math.min(ecosystem.niches.length, 4)]?.key ?? lineage.nicheKey;
      const childNicheLabel = ecosystem.niches.find((niche) => niche.key === childNiche)?.label ?? lineage.nicheLabel;
      const childId = `${lineage.id}:branch:${turn}:${childIndex + 1}`;
      const childDepth = (lineage.lineageDepth ?? 0) + 1;
      const childPopulation =
        childIndex + 1 === branchCount ? Math.max(8, totalTransfer - splitPopulation * childIndex) : splitPopulation;
      const statBias = childNode.statWeights ?? {};
      const focusStat = childNode.preferredStat ?? null;
      const boostValue = 0.25 + rand() * 0.22;
      const childVitality = roundTo(clamp((lineage.vitality ?? 0) + (focusStat === "vitality" ? boostValue : 0) + (statBias.vitality ?? 0) * 0.5, 0, 10), 1);
      const childComplexity = roundTo(clamp((lineage.complexity ?? 0) + (focusStat === "complexity" ? boostValue : 0) + (statBias.complexity ?? 0) * 0.5, 0, 10), 1);
      const childCognition = roundTo(clamp((lineage.cognition ?? 0) + (focusStat === "cognition" ? boostValue : 0) + (statBias.cognition ?? 0) * 0.5, 0, 10), 1);
      const childTechnology = roundTo(clamp((lineage.technology ?? 0) + (focusStat === "technology" ? boostValue : 0) + (statBias.technology ?? 0) * 0.5, 0, 10), 1);
      const childResilience = roundTo(clamp((lineage.resilience ?? 0) + (focusStat === "resilience" ? boostValue : 0) + (statBias.resilience ?? 0) * 0.5, 0, 10), 1);
      const childBirthEnvironment = captureBirthEnvironment(environment);

      nextLineages.push({
        ...lineage,
        ...childEvolution,
        id: childId,
        name: childNode.name,
        sproutName: lineage.sproutName,
        population: childPopulation,
        populationDelta: childPopulation,
        populationTrendLabel: fullEvolution ? "整支跃迁" : "分化诞生",
        extinctionRiskLabel: "高压生存",
        emerged: true,
        active: true,
        extinct: false,
        extinctTurn: null,
        nicheKey: childNiche,
        nicheLabel: childNicheLabel,
        vitality: childVitality,
        complexity: childComplexity,
        cognition: childCognition,
        technology: childTechnology,
        resilience: childResilience,
        birthEnvironment: childBirthEnvironment,
        birthEnvironmentLabel: formatBirthEnvironmentLabel(childBirthEnvironment),
        birthTurn: turn,
        birthStageLabel: stageLabel,
        lineageDepth: childDepth,
        daughterCount: 0,
        lastSpeciationTurn: turn,
        ancestorId: lineage.id,
        ancestorName: lineage.name,
        driftPenalty: 0,
        environmentDrift: null,
        driftLabel: "环境匹配",
        driftSummary: fullEvolution
          ? `${lineage.name} 在 ${stageLabel} 中发生罕见整支跃迁，整群几乎同时跨入新形态。`
          : `${lineage.name} 在 ${stageLabel} 中分流出一支更高阶的新物种，母种仍然保留。`,
        trophicRoleKey: childNode.trophicRoleKey ?? lineage.trophicRoleKey ?? "microbe",
        trophicRoleLabel: childNode.formLabel ?? "进化支系",
        foodChainLabel: fullEvolution ? "整支跃迁" : "新生分化",
        foodChainSummary: fullEvolution
          ? `${lineage.name} 的种群几乎整体跨入了 ${childNode.formLabel}。`
          : `${lineage.name} 有一部分种群分化成 ${childNode.formLabel}，母种和子种会并行竞争与共存。`,
        score: 0,
        summary: `${childNicheLabel} · ${childNode.formLabel}`,
        formKey: childNode.formKey ?? "microbe",
        formLabel: childNode.formLabel ?? "进化支系",
        formSummary: childNode.formSummary ?? `${lineage.name} 分化出的高阶子种，已经获得新的形态和环境适应。`,
        stageLabel: stageLabelFromStats({
          vitality: childVitality,
          complexity: childComplexity,
          cognition: childCognition,
          technology: childTechnology,
        }),
        statusLabel: "分化中",
        evolutionCurrentNode: childNode,
        evolutionTrophicRoleKey: childNode.trophicRoleKey ?? null,
        evolutionBranchOptions: branchOptionCount({ ...lineage, population: childPopulation, complexity: childComplexity, cognition: childCognition, technology: childTechnology }, ecosystem, environment),
      });
      createdCount += 1;
      if (createdCount >= availableSlots) {
        break;
      }
    }
  }

  return nextLineages;
}

function boostForLineage(action, lineage) {
  if (!action) {
    return 0.12;
  }
  if (action.focusLineageId === lineage.id) {
    return 1;
  }
  if (action.focusNicheKey === lineage.nicheKey) {
    return 0.52;
  }
  return 0.18;
}

function initialPopulation(lineage, nicheScore) {
  return Math.max(8, Math.round(8 + nicheScore * 1.6 + lineage.vitality * 2 + lineage.resilience * 1.1));
}

export function advanceLineages(lineages, { stageIndex, action, ecosystem, environment, turn, stageLabel }) {
  const nichesByKey = Object.fromEntries(ecosystem.niches.map((niche) => [niche.key, niche]));
  const baselineLineages = lineages.map((lineage) => {
    if (lineage.extinct) {
      return {
        ...lineage,
        active: false,
        score: 0,
        population: 0,
        populationDelta: 0,
        populationTrendLabel: "已灭绝",
        extinctionRiskLabel: "已灭绝",
        driftLabel: "谱系断绝",
        driftSummary: "这条谱系已经归零，不再参与后续演化。",
        statusLabel: "灭绝",
      };
    }

    const nicheScore = nichesByKey[lineage.nicheKey]?.score ?? 0;
    const unlockStageIndex = resolveUnlockStageIndex(lineage);
    const growthFocus = resolveGrowthFocus(lineage);
    const stageReady = stageIndex >= unlockStageIndex;
    const focusBoost = boostForLineage(action, lineage);
    const lineageEffects = action?.lineageEffects ?? {};
    const nicheBonus = action?.focusNicheKey === lineage.nicheKey ? (action.nicheBonus ?? 0) * 0.12 : 0;
    const emergenceReady =
      stageReady &&
      ((lineage.emerged && (lineage.population ?? 0) > 0) ||
        (lineage.birthTurn != null) ||
        nicheScore >= (stageIndex <= 1 ? 1.2 : 2.4));
    const birthEnvironment = lineage.birthEnvironment ?? (emergenceReady ? captureBirthEnvironment(environment) : null);
    const emerged = lineage.emerged || Boolean(birthEnvironment);
    const environmentDrift = calculateEnvironmentDrift(lineage, environment, birthEnvironment);
    const lineageAge = birthEnvironment ? Math.max(0, turn - (lineage.birthTurn ?? turn)) : 0;
    const pioneerGrace = emerged && lineageAge <= 6;
    const driftPenalty = stageReady ? environmentDrift.penaltyScore * (pioneerGrace ? 0.45 : 1) : 0;
    const evolutionLevel = lineage.evolutionLevel ?? 0;
    const complexityUnlocked = stageReady && (stageIndex >= 2 || evolutionLevel >= 2 || (lineage.vitality ?? 0) >= 4.8);
    const cognitionUnlocked = stageReady && (stageIndex >= 3 || evolutionLevel >= 5 || (lineage.complexity ?? 0) >= 5.4);
    const technologyUnlocked = stageReady && (stageIndex >= 4 || evolutionLevel >= 8 || (lineage.cognition ?? 0) >= 4.8);
    const evolutionComplexityBonus = evolutionRamp(evolutionLevel, 2, 0.18) * 0.05;
    const evolutionCognitionBonus = evolutionRamp(evolutionLevel, 5, 0.22) * 0.05;
    const evolutionTechnologyBonus = evolutionRamp(evolutionLevel, 8, 0.26) * 0.05;
    const worldPressure = harshWorldPressure(lineage, environment);
    const ecologyPenalty = Math.max(0, (lineage.ecologyImbalance ?? 0) - 0.22) * (pioneerGrace ? 0.55 : 1);
    const starvationPenalty = (["失衡", "崩解"].includes(lineage.foodChainLabel) ? 0.08 : 0) * (pioneerGrace ? 0.45 : 1);
    const collapsePenalty = (lineage.foodChainLabel === "崩解" ? 0.12 : 0) * (pioneerGrace ? 0.35 : 1);
    const populationStress =
      ((lineage.population ?? 0) <= 12 ? 0.08 : (lineage.population ?? 0) <= 24 ? 0.04 : 0) * (pioneerGrace ? 0.5 : 1);
    const upkeepPenalty = ecologyPenalty + starvationPenalty + populationStress;
    const vitalityDelta = stageReady
      ? (nicheScore - 4.4) * 0.16 +
        (lineageEffects.vitality ?? 0) * focusBoost +
        nicheBonus +
        worldPressure.thermalBonus * 0.05 -
        driftPenalty * 0.34 -
        upkeepPenalty * 0.7 -
        worldPressure.life * 0.05 -
        worldPressure.atmosphere * 0.04 -
        worldPressure.water * 0.04
      : 0;
    const complexityDelta =
      complexityUnlocked
        ? Math.max(
            -0.16,
            (lineage.vitality - 4.2) * 0.08 +
              (lineageEffects.complexity ?? 0) * focusBoost +
              nicheBonus * 0.3 +
              evolutionComplexityBonus -
              driftPenalty * 0.12 -
              upkeepPenalty * 0.24,
          )
        : 0;
    const cognitionDelta =
      cognitionUnlocked
        ? Math.max(
            -0.14,
            (lineage.complexity - 4.4) * 0.08 +
              (lineageEffects.cognition ?? 0) * focusBoost +
              evolutionCognitionBonus -
              driftPenalty * 0.08 -
              (upkeepPenalty + collapsePenalty) * 0.2,
          )
        : 0;
    const technologyDelta =
      technologyUnlocked
        ? Math.max(
            -0.16,
            (lineage.cognition - 4.4) * 0.08 +
              (lineageEffects.technology ?? 0) * focusBoost +
              evolutionTechnologyBonus -
              driftPenalty * 0.08 -
              (upkeepPenalty + collapsePenalty) * 0.22,
          )
        : 0;
    const resilienceDelta = stageReady
      ? (lineageEffects.resilience ?? 0) * focusBoost +
        (environment.magneticField - 4.5) * 0.03 -
        driftPenalty * 0.1 -
        (ecologyPenalty + collapsePenalty) * 0.18 +
        worldPressure.thermalBonus * 0.04
      : 0;

    const vitality = roundTo(clamp(lineage.vitality + vitalityDelta, 0, 10), 1);
    const complexity = roundTo(clamp(lineage.complexity + complexityDelta, 0, 10), 1);
    const cognition = roundTo(clamp(lineage.cognition + cognitionDelta, 0, 10), 1);
    const technology = roundTo(clamp(lineage.technology + technologyDelta, 0, 10), 1);
    const resilience = roundTo(clamp(lineage.resilience + resilienceDelta, 0, 10), 1);
    const previousPopulation = lineage.population ?? 0;
    const seededPopulation = emerged && !lineage.emerged ? initialPopulation({ ...lineage, vitality, resilience }, nicheScore) : previousPopulation;
    const earlyMicrobeStage = stageIndex <= 1;
    const nicheAnchor = earlyMicrobeStage ? 3 : 4.8;
    const vitalityAnchor = earlyMicrobeStage ? 1.2 : 4;
    const resilienceAnchor = earlyMicrobeStage ? 2 : 4;
    const complexityAnchor = earlyMicrobeStage ? 0.6 : 3.8;
    const pioneerBonus = earlyMicrobeStage ? (pioneerGrace ? 7 : 4) : pioneerGrace ? 2 : 0;
    const populationChange = emerged
      ? Math.round(
          (nicheScore - nicheAnchor) * 2.3 +
            (vitality - vitalityAnchor) * (earlyMicrobeStage ? 1.6 : 1.4) +
            (resilience - resilienceAnchor) * (earlyMicrobeStage ? 1.2 : 0.9) +
            (complexity - complexityAnchor) * 0.5 +
            pioneerBonus +
            worldPressure.thermalBonus +
            (action?.focusLineageId === lineage.id ? 5 : action?.focusNicheKey === lineage.nicheKey ? 2 : 0) -
            driftPenalty * 7.8 -
            (worldPressure.life * (pioneerGrace ? 0.45 : 1)) -
            (worldPressure.atmosphere * (pioneerGrace ? 0.35 : 1)) -
            (worldPressure.water * (pioneerGrace ? 0.4 : 1))
        )
      : 0;
    const populationDelta = emerged ? clamp(populationChange, -14, 14) : 0;
    const emergenceFloor = emerged && !lineage.emerged ? 6 : pioneerGrace ? 4 : 0;
    const population = emerged ? Math.max(emergenceFloor, seededPopulation + populationDelta) : 0;
    const extinct = emerged && lineage.emerged && population <= 0;
    const score = roundTo((extinct ? 0 : vitality * 0.34 + complexity * 0.24 + cognition * 0.22 + technology * 0.2), 1);
    const nextExtinctionRiskLabel = extinctionRiskLabel(population, populationDelta);
    const evolutionState =
      stageReady && emerged && !extinct
        ? advanceEvolutionState(
            {
              ...lineage,
              vitality,
              complexity,
              cognition,
              technology,
              resilience,
              population,
              populationDelta,
              extinctionRiskLabel: nextExtinctionRiskLabel,
            },
            {
              environment,
              action,
              stageIndex,
              turn,
              progressOnly: true,
            },
          )
        : {
            evolutionBranchKey: lineage.evolutionBranchKey ?? null,
            evolutionBranchLabel: lineage.evolutionBranchLabel ?? "原生型",
            evolutionBranchSummary: lineage.evolutionBranchSummary ?? "这条谱系还没有形成稳定的定向进化路径。",
            evolutionLevel: lineage.evolutionLevel ?? 0,
            evolutionProgress: lineage.evolutionProgress ?? 0,
            nextEvolutionThreshold: lineage.nextEvolutionThreshold ?? 0.8,
            evolutionProgressRatio: lineage.evolutionProgressRatio ?? 0,
            evolutionLevels: [...(lineage.evolutionLevels ?? [])],
            evolutionPath: [...(lineage.evolutionPath ?? [])],
          };
    return {
      ...lineage,
      unlockStageIndex,
      growthFocus,
      ...evolutionState,
      vitality,
      complexity,
      cognition,
      technology,
      resilience,
      score,
      population,
      populationDelta,
      emerged,
      birthEnvironment,
      birthEnvironmentLabel: birthEnvironment ? formatBirthEnvironmentLabel(birthEnvironment) : "",
      birthTurn: lineage.birthTurn ?? (birthEnvironment ? turn : null),
      birthStageLabel: lineage.birthStageLabel || (birthEnvironment ? stageLabel : ""),
      evolutionBranchOptions: branchOptionCount({ ...lineage, population, complexity, cognition, technology, unlockStageIndex }, ecosystem, environment),
      environmentDrift,
      driftPenalty: roundTo(driftPenalty, 2),
      nicheLabel: nichesByKey[lineage.nicheKey]?.label ?? lineage.nicheKey,
      stageLabel: stageLabelFromStats({ vitality, complexity, cognition, technology }),
      traitsLabel: lineage.traits.join(" / "),
      driftLabel: extinct ? "谱系断绝" : environmentDrift.stateLabel,
      driftSummary: extinct ? "环境与生境压力已经把这条谱系压到归零。" : environmentDrift.summary,
      extinct,
      extinctTurn: extinct ? turn : lineage.extinctTurn ?? null,
      extinctionRiskLabel: nextExtinctionRiskLabel,
      populationTrendLabel: populationTrendLabel(populationDelta),
    };
  });

  const branchedLineages = spawnBranchingLineages(baselineLineages, {
    stageIndex,
    turn,
    stageLabel,
    ecosystem,
    environment,
  });

  const { lineages: foodAdjustedLineages } = resolveFoodWebEffects(branchedLineages, {
    ecosystem,
    environment,
  });

  return foodAdjustedLineages.map((lineage) => {
    const nicheScore = nichesByKey[lineage.nicheKey]?.score ?? 0;
    const unlockStageIndex = resolveUnlockStageIndex(lineage);
    const finalPopulation = Math.max(0, lineage.population ?? 0);
    const finalPopulationDelta = lineage.populationDelta ?? 0;
    const finalExtinct = lineage.extinct || (lineage.emerged && finalPopulation <= 0);
    const notYetEmerged = !lineage.emerged;
    const active = !finalExtinct && stageIndex >= unlockStageIndex && lineage.emerged && finalPopulation > 0;
    const finalScore = roundTo((finalExtinct ? 0 : (lineage.vitality ?? 0) * 0.34 + (lineage.complexity ?? 0) * 0.24 + (lineage.cognition ?? 0) * 0.22 + (lineage.technology ?? 0) * 0.2), 1);
    const branch = getEvolutionBranch(lineage, lineage.evolutionBranchKey);
    const currentNode = getEvolutionNode(lineage);
    const form = deriveLineageForm(lineage);
    const displayName =
      (lineage.evolutionLevel ?? 0) <= 0
        ? lineage.sproutName ?? lineage.name
        : currentNode?.name ?? lineage.baseName ?? lineage.name;
    const finalized = {
      ...lineage,
      unlockStageIndex,
      growthFocus: resolveGrowthFocus(lineage),
      name: displayName,
      score: finalScore,
      active,
      population: finalPopulation,
      populationDelta: finalPopulationDelta,
      populationTrendLabel: finalExtinct ? "已灭绝" : notYetEmerged ? "尚未出现" : populationTrendLabel(finalPopulationDelta),
      extinctionRiskLabel: finalExtinct ? "已灭绝" : notYetEmerged ? "尚未出现" : extinctionRiskLabel(finalPopulation, finalPopulationDelta),
      extinct: finalExtinct,
      extinctTurn: finalExtinct ? turn : lineage.extinctTurn ?? null,
      statusLabel: finalExtinct ? "灭绝" : statusLabel(active, finalScore),
      driftLabel: finalExtinct ? "谱系断绝" : lineage.driftLabel,
      driftSummary: finalExtinct ? "环境、食物链和竞争压力已经把这条谱系压到归零。" : lineage.driftSummary,
      formKey: form.key,
      formLabel: form.label,
      formSummary: form.summary,
      evolutionCurrentNode: currentNode,
      evolutionTrophicRoleKey: currentNode?.trophicRoleKey ?? branch?.trophicRoleKey ?? null,
      evolutionTree: buildEvolutionTreeView(lineage),
      evolutionBranchOptions: lineage.evolutionBranchOptions ?? branchOptionCount(lineage, ecosystem, environment),
      adaptationSummary: adaptationSummary(lineage),
      adaptationRecentSummary: recentAdaptationSummary(lineage),
      adaptationTopEntries: Object.entries(lineage.adaptationProfile ?? {})
        .filter(([, value]) => value > 0)
        .sort((left, right) => right[1] - left[1])
        .slice(0, 3)
        .map(([key, value]) => ({
          key,
          value,
        })),
    };

    return {
      ...finalized,
      summary: `${finalized.nicheLabel ?? "未知生态位"} · ${finalized.formLabel}${(finalized.evolutionLevel ?? 0) > 0 ? ` · ${finalized.evolutionBranchLabel} L${finalized.evolutionLevel}` : ""}`,
      evolutionStatusLabel: evolutionStatusLabel(finalized),
      evolutionProgressLabel: evolutionProgressLabel(finalized),
      evolutionSummary: evolutionSummary(finalized, branch),
    };
  });
}

export function summarizeLineages(lineages) {
  const ranked = [...lineages].sort((left, right) => (right.score ?? 0) - (left.score ?? 0));
  const activeLineages = ranked.filter((lineage) => lineage.active);
  const dominant = activeLineages.slice(0, 12);
  const totalPopulation = activeLineages.reduce((sum, lineage) => sum + (lineage.population ?? 0), 0);
  const extinctCount = lineages.filter((lineage) => lineage.extinct).length;
  const foodWeb = summarizeFoodWeb(activeLineages, totalPopulation);

  if (!dominant.length) {
    return {
      activeCount: 0,
      dominantLineages: [],
      headline: extinctCount ? `全部活跃谱系已经灭绝，世界只剩环境回声。` : "生命谱系尚未站稳，当前仍以环境塑形为主。",
      detail: extinctCount ? `本轮已有 ${extinctCount} 条谱系归零灭绝。` : "微生物代谢路线还在试探能量来源和稳定宿主。",
      foodWeb,
    };
  }

  return {
    activeCount: activeLineages.length,
    dominantLineages: dominant,
    headline: `${dominant[0].name}${(dominant[0].evolutionLevel ?? 0) > 0 ? ` 的${dominant[0].evolutionBranchLabel}` : ""}正在领跑当前演化分支，当前星球共有 ${activeLineages.length} 个现存物种，种群总量 ${totalPopulation}。`,
    detail: `${dominant[0].name} 已成长为 ${dominant[0].formLabel}${(dominant[0].evolutionLevel ?? 0) > 0 ? ` · ${dominant[0].evolutionBranchLabel} L${dominant[0].evolutionLevel}` : ""}，其核心生态位是 ${dominant[0].nicheLabel}。${extinctCount ? ` 另有 ${extinctCount} 条谱系已灭绝。` : ""} ${foodWeb.detail}`,
    foodWeb,
  };
}

export function collectLineageMilestones(previousLineages, nextLineages, knownTags, turn, stageLabel) {
  const previousById = Object.fromEntries(previousLineages.map((lineage) => [lineage.id, lineage]));
  const events = [];

  nextLineages.forEach((lineage) => {
    const previous = previousById[lineage.id] ?? {};
    if (!previous.birthEnvironment && lineage.birthEnvironment && !knownTags.includes(`${lineage.id}:origin`)) {
      events.push({
        tag: `${lineage.id}:origin`,
        entry: {
          id: `history:${lineage.id}:origin:${turn}`,
          turn,
          era: stageLabel,
          title: `${lineage.name} 孕育成形`,
          detail: `孕育环境记录：${lineage.birthEnvironmentLabel}。`,
        },
      });
    }
    if (!previous.extinct && lineage.extinct && !knownTags.includes(`${lineage.id}:extinct`)) {
      events.push({
        tag: `${lineage.id}:extinct`,
        entry: {
          id: `history:${lineage.id}:extinct:${turn}`,
          turn,
          era: stageLabel,
          title: `${lineage.name} 灭绝`,
          detail: `${lineage.name} 的种群数量归零，当前环境已无法继续托住这条谱系。`,
        },
      });
    }
    if ((previous.evolutionLevel ?? 0) < 1 && (lineage.evolutionLevel ?? 0) >= 1 && !knownTags.includes(`${lineage.id}:branch:start`)) {
      events.push({
        tag: `${lineage.id}:branch:start`,
        entry: {
          id: `history:${lineage.id}:branch:start:${turn}`,
          turn,
          era: stageLabel,
          title: `${lineage.name} 迈出首次分化`,
          detail: `${lineage.name} 的演化树第一次发生分叉，当前走向 ${lineage.evolutionBranchLabel}。`,
        },
      });
    }
    [1, 4, 7, 10].forEach((level) => {
      const tag = `${lineage.id}:evolution:${level}`;
      if ((previous.evolutionLevel ?? 0) < level && (lineage.evolutionLevel ?? 0) >= level && !knownTags.includes(tag)) {
        events.push({
          tag,
          entry: {
            id: `history:${lineage.id}:evolution:${level}:${turn}`,
            turn,
            era: stageLabel,
            title: `${lineage.name} 进化至 L${level}`,
            detail:
              level >= 10
                ? `${lineage.name} 完成了 ${lineage.evolutionBranchLabel} 的终阶定型，后续会以终阶生存逻辑持续发牌。`
                : `${lineage.name} 在 ${lineage.evolutionBranchLabel} 上完成了第 ${level} 次累计进化，后续卡牌会继续朝这条路线偏转。`,
          },
        });
      }
    });
    if (previous.formKey !== lineage.formKey && lineage.formKey && !knownTags.includes(`${lineage.id}:form:${lineage.formKey}`)) {
      const formTitle =
        lineage.formKey === "fauna"
          ? `${lineage.name} 长成大型生物`
          : lineage.formKey === "sapient"
            ? `${lineage.name} 进化出智慧种`
            : lineage.formKey === "starfaring"
              ? `${lineage.name} 踏入外星生命阶段`
              : null;
      if (formTitle) {
        events.push({
          tag: `${lineage.id}:form:${lineage.formKey}`,
          entry: {
            id: `history:${lineage.id}:form:${lineage.formKey}:${turn}`,
            turn,
            era: stageLabel,
            title: formTitle,
            detail: `${lineage.name} 现在以 ${lineage.formLabel} 的形态活动。${lineage.formSummary ?? ""}`,
          },
        });
      }
    }
    const thresholds = [
      {
        key: "vitality",
        threshold: 5,
        tag: `${lineage.id}:bloom`,
        title: `${lineage.name} 覆盖主生境`,
        detail: `${lineage.name} 在 ${lineage.nicheLabel} 中形成了高密度大型种群，开始真正占据主生境。`,
      },
      {
        key: "complexity",
        threshold: 5,
        tag: `${lineage.id}:complex`,
        title: `${lineage.name} 完成复杂分化`,
        detail: `${lineage.name} 已经出现稳定分工、器官结构和完整食物链位阶。`,
      },
      {
        key: "cognition",
        threshold: 6,
        tag: `${lineage.id}:mind`,
        title: `${lineage.name} 形成工具心智`,
        detail: `${lineage.name} 开始积累可跨代传递的经验与工具行为。`,
      },
      {
        key: "technology",
        threshold: 6,
        tag: `${lineage.id}:orbital`,
        title: `${lineage.name} 触及轨道技术`,
        detail: `${lineage.name} 已经把文明触角伸向母星轨道空间。`,
      },
    ];

    thresholds.forEach((milestone) => {
      if ((previous[milestone.key] ?? 0) < milestone.threshold && lineage[milestone.key] >= milestone.threshold && !knownTags.includes(milestone.tag)) {
        events.push({
          tag: milestone.tag,
          entry: {
            id: `history:${milestone.tag}:${turn}`,
            turn,
            era: stageLabel,
            title: milestone.title,
            detail: milestone.detail,
          },
        });
      }
    });
  });

  return events;
}
