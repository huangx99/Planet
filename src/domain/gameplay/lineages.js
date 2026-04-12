import { clamp, roundTo } from "../../core/math.js";
import { createPRNG, pick } from "../../core/random.js";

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
  predatory: { temperatureC: 1.08, lifePotential: 1.04, water: 0.92 },
  toolbearing: { atmosphere: 1.12, geology: 1.06, magneticField: 1.06 },
  orbital: { magneticField: 1.24, atmosphere: 1.16, water: 0.9 },
};

function createName(rand) {
  return `${pick(rand, LINEAGE_NAME_PREFIXES)}${pick(rand, LINEAGE_NAME_ROOTS)}${pick(rand, LINEAGE_NAME_SUFFIXES)}`;
}

function stageLabelFromStats(lineage) {
  if (lineage.technology >= 7) {
    return "星际母体";
  }
  if (lineage.technology >= 5) {
    return "轨道文明";
  }
  if (lineage.cognition >= 6) {
    return "工具文明";
  }
  if (lineage.complexity >= 5) {
    return "复杂多细胞";
  }
  if (lineage.vitality >= 4) {
    return "优势微生物";
  }
  return "潜伏谱系";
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

function environmentTolerance(lineage, key, baseTolerance) {
  const lineageModifier = LINEAGE_ENVIRONMENT_TOLERANCE[lineage.roleKey]?.[key] ?? 1;
  const resilienceModifier = 1 + clamp(((lineage.resilience ?? 0) - 4) * 0.045, -0.18, 0.22);
  return baseTolerance * lineageModifier * resilienceModifier;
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

export function createInitialLineages(seedKey, ecosystem) {
  const preferredNiches = ecosystem.niches.slice(0, 4).map((niche) => niche.key);

  return LINEAGE_ROLES.map((role, index) => {
    const rand = createPRNG(`${seedKey}:lineage:${role.key}:${index}`);
    const fallbackNiche = preferredNiches[index % preferredNiches.length] ?? role.nicheKeys[0];
    const nicheKey = role.nicheKeys.find((key) => preferredNiches.includes(key)) ?? fallbackNiche;

    return {
      id: `lineage:${role.key}:${index}`,
      name: createName(rand),
      roleKey: role.key,
      roleLabel: role.label,
      nicheKey,
      traits: [...role.traits],
      unlockStageIndex: role.unlockStageIndex,
      growthFocus: role.growthFocus,
      vitality: roundTo(0.9 + rand() * 1.2, 1),
      complexity: roundTo(rand() * 0.8, 1),
      cognition: 0,
      technology: 0,
      resilience: roundTo(1 + rand() * 1.4, 1),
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
    };
  });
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
  return Math.max(8, Math.round(6 + nicheScore * 1.4 + lineage.vitality * 1.8 + lineage.resilience));
}

export function advanceLineages(lineages, { stageIndex, action, ecosystem, environment, turn, stageLabel }) {
  const nichesByKey = Object.fromEntries(ecosystem.niches.map((niche) => [niche.key, niche]));

  return lineages.map((lineage) => {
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
    const stageReady = stageIndex >= lineage.unlockStageIndex;
    const focusBoost = boostForLineage(action, lineage);
    const lineageEffects = action?.lineageEffects ?? {};
    const nicheBonus = action?.focusNicheKey === lineage.nicheKey ? (action.nicheBonus ?? 0) * 0.12 : 0;
    const emergenceReady = stageReady && nicheScore >= 3;
    const birthEnvironment = lineage.birthEnvironment ?? (emergenceReady ? captureBirthEnvironment(environment) : null);
    const emerged = lineage.emerged || Boolean(birthEnvironment);
    const environmentDrift = calculateEnvironmentDrift(lineage, environment, birthEnvironment);
    const driftPenalty = stageReady ? environmentDrift.penaltyScore : 0;
    const vitalityDelta = stageReady ? (nicheScore - 4.4) * 0.16 + (lineageEffects.vitality ?? 0) * focusBoost + nicheBonus - driftPenalty * 0.34 : 0;
    const complexityDelta =
      stageReady && stageIndex >= 2
        ? Math.max(-0.12, (lineage.vitality - 4.2) * 0.08 + (lineageEffects.complexity ?? 0) * focusBoost + nicheBonus * 0.3 - driftPenalty * 0.12)
        : 0;
    const cognitionDelta =
      stageReady && stageIndex >= 3
        ? Math.max(-0.1, (lineage.complexity - 4.6) * 0.08 + (lineageEffects.cognition ?? 0) * focusBoost - driftPenalty * 0.08)
        : 0;
    const technologyDelta =
      stageReady && stageIndex >= 4
        ? Math.max(-0.1, (lineage.cognition - 5) * 0.08 + (lineageEffects.technology ?? 0) * focusBoost - driftPenalty * 0.08)
        : 0;
    const resilienceDelta = stageReady ? (lineageEffects.resilience ?? 0) * focusBoost + (environment.magneticField - 4.5) * 0.03 - driftPenalty * 0.1 : 0;

    const vitality = roundTo(clamp(lineage.vitality + vitalityDelta, 0, 10), 1);
    const complexity = roundTo(clamp(lineage.complexity + complexityDelta, 0, 10), 1);
    const cognition = roundTo(clamp(lineage.cognition + cognitionDelta, 0, 10), 1);
    const technology = roundTo(clamp(lineage.technology + technologyDelta, 0, 10), 1);
    const resilience = roundTo(clamp(lineage.resilience + resilienceDelta, 0, 10), 1);
    const previousPopulation = lineage.population ?? 0;
    const seededPopulation = emerged && !lineage.emerged ? initialPopulation({ ...lineage, vitality, resilience }, nicheScore) : previousPopulation;
    const populationChange = emerged
      ? Math.round(
          (nicheScore - 4.8) * 2.3 +
            (vitality - 4) * 1.4 +
            (resilience - 4) * 0.9 +
            (complexity - 3.8) * 0.5 +
            (action?.focusLineageId === lineage.id ? 5 : action?.focusNicheKey === lineage.nicheKey ? 2 : 0) -
            driftPenalty * 7.8 -
            (environment.lifePotential <= 3.8 ? 4 : 0) -
            (environment.atmosphere <= 2.5 ? 3 : 0)
        )
      : 0;
    const populationDelta = emerged ? clamp(populationChange, -14, 14) : 0;
    const population = emerged ? Math.max(0, seededPopulation + populationDelta) : 0;
    const extinct = emerged && population <= 0;
    const score = roundTo((extinct ? 0 : vitality * 0.34 + complexity * 0.24 + cognition * 0.22 + technology * 0.2), 1);
    const active = !extinct && stageReady && nicheScore >= 3 && vitality >= 1.4 && population > 0;
    const nextStatusLabel = extinct ? "灭绝" : statusLabel(active, score);

    return {
      ...lineage,
      vitality,
      complexity,
      cognition,
      technology,
      resilience,
      score,
      active,
      population,
      populationDelta,
      populationTrendLabel: populationTrendLabel(populationDelta),
      extinctionRiskLabel: extinctionRiskLabel(population, populationDelta),
      emerged,
      extinct,
      extinctTurn: extinct ? turn : lineage.extinctTurn ?? null,
      birthEnvironment,
      birthEnvironmentLabel: birthEnvironment ? formatBirthEnvironmentLabel(birthEnvironment) : "",
      birthTurn: lineage.birthTurn ?? (birthEnvironment ? turn : null),
      birthStageLabel: lineage.birthStageLabel || (birthEnvironment ? stageLabel : ""),
      environmentDrift,
      driftPenalty: roundTo(driftPenalty, 2),
      nicheLabel: nichesByKey[lineage.nicheKey]?.label ?? lineage.nicheKey,
      stageLabel: stageLabelFromStats({ vitality, complexity, cognition, technology }),
      statusLabel: nextStatusLabel,
      traitsLabel: lineage.traits.join(" / "),
      summary: `${nichesByKey[lineage.nicheKey]?.label ?? "未知生态位"} · ${lineage.roleLabel}`,
      driftLabel: extinct ? "谱系断绝" : environmentDrift.stateLabel,
      driftSummary: extinct ? "环境与生境压力已经把这条谱系压到归零。" : environmentDrift.summary,
    };
  });
}

export function summarizeLineages(lineages) {
  const ranked = [...lineages].sort((left, right) => (right.score ?? 0) - (left.score ?? 0));
  const activeLineages = ranked.filter((lineage) => lineage.active);
  const dominant = activeLineages.slice(0, 3);
  const totalPopulation = activeLineages.reduce((sum, lineage) => sum + (lineage.population ?? 0), 0);
  const extinctCount = lineages.filter((lineage) => lineage.extinct).length;

  if (!dominant.length) {
    return {
      activeCount: 0,
      dominantLineages: [],
      headline: extinctCount ? `全部活跃谱系已经灭绝，世界只剩环境回声。` : "生命谱系尚未站稳，当前仍以环境塑形为主。",
      detail: extinctCount ? `本轮已有 ${extinctCount} 条谱系归零灭绝。` : "微生物代谢路线还在试探能量来源和稳定宿主。",
    };
  }

  return {
    activeCount: activeLineages.length,
    dominantLineages: dominant,
    headline: `${dominant[0].name} 正在领跑当前演化分支，共有 ${activeLineages.length} 条活跃谱系，种群总量 ${totalPopulation}。`,
    detail: `${dominant[0].name} 已成长为 ${dominant[0].stageLabel}，其核心生态位是 ${dominant[0].nicheLabel}。${extinctCount ? ` 另有 ${extinctCount} 条谱系已灭绝。` : ""}`,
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
    const thresholds = [
      {
        key: "vitality",
        threshold: 5,
        tag: `${lineage.id}:bloom`,
        title: `${lineage.name} 覆盖主生境`,
        detail: `${lineage.name} 在 ${lineage.nicheLabel} 中形成了高密度生命幕。`,
      },
      {
        key: "complexity",
        threshold: 5,
        tag: `${lineage.id}:complex`,
        title: `${lineage.name} 完成复杂分化`,
        detail: `${lineage.name} 开始出现稳定分工和复杂器官结构。`,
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
