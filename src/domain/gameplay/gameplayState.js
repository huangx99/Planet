import { clamp, roundTo } from "../../core/math.js";
import { createPRNG } from "../../core/random.js";
import {
  advanceShopRefreshState,
  buildActionMarket,
  canRefreshMarket,
  createInitialShopState,
  describeUnlockNode,
  getActionMarketLabel,
  getLockedOffers,
  resetShopRefreshState,
  toggleActionMarketLock,
} from "./actionMarket.js";
import { evaluateInterventionBundle } from "./actionEffectSystem.js";
import { resolveIgnoredActionPressure } from "./actionPressure.js";
import { buildCivilizationSummary, collectCivilizationMilestones, createInitialCivilizationState, advanceCivilization } from "./civilization.js";
import {
  DEFAULT_SIMULATION_YEARS,
  MAX_SELECTED_ACTIONS,
  PLANET_SHAPING_YEARS,
  STAGES,
  TIME_LIMIT_YEARS,
  TURN_LIMIT,
  getNextStage,
  getStageByIndex,
} from "./constants.js";
import {
  applyEffects,
  clampEnvironment,
  cloneProgress,
  createEmptyEnvironmentModifiers,
  createEmptyProgress,
} from "./environmentState.js";
import { appendHistoryEntries, createHistoryEntry, createInitialHistory, hasHistoryTag, mergeHistoryTags } from "./historyLog.js";
import { summarizeLineages, createInitialLineages, advanceLineages, collectLineageMilestones } from "./lineages.js";
import { getParameterGuide, getParameterGuideEntries } from "./parameterGuides.js";
import { deriveEcosystemState } from "./niches.js";
import { appendTimelineEntry, buildTelemetryModel, createTimelineEntry } from "./telemetry.js";
import { createInitialTrackers, resolveFeedbackLoop } from "./feedbackLoops.js";
import { deriveGameplayPlanetProfile } from "../system/planetRenderProfile.js";
import { buildProgressionViewModel, createInitialProgressionState, getProgressionPassives, unlockProgressionNode } from "./progressionTrees.js";
import { calculateStarEnergyIncome, canAffordStarCost, createInitialStarEconomy, gainStarEnergy, spendStarEnergy } from "./starEconomy.js";

const ENVIRONMENT_KEYS = ["temperatureC", "water", "atmosphere", "geology", "magneticField", "lifePotential"];
const TERMINAL_LOG_LIMIT = 80;
const TIMELINE_LIMIT = 18;
const HISTORY_LIMIT = 14;
const INTERVENTION_SOURCE_DURATION = {
  planet: 18,
  environment: 14,
  evolution: 20,
  lineage: 16,
  civilization: 24,
};
const ENVIRONMENT_EVENT_LABELS = {
  temperatureC: "温度",
  water: "水量",
  atmosphere: "大气",
  geology: "地质",
  magneticField: "磁场",
  lifePotential: "生机",
};
const ENVIRONMENT_EVENT_PROFILES = {
  temperatureC: {
    low: {
      title: "深寒封海",
      detail: "全球低温拖慢海洋循环，代谢链被压回冻结边缘。",
      tags: ["climate", "cryosphere"],
      effects: { temperatureC: -4.2, water: -0.2, lifePotential: -0.6 },
      progress: { terraform: -0.4, microbes: -0.3 },
      instabilityDelta: 0.8,
    },
    high: {
      title: "温室灼潮",
      detail: "过热大气放大蒸发与热浪，宜居带开始向两极塌缩。",
      tags: ["climate", "heat"],
      effects: { temperatureC: 4.5, water: -0.5, lifePotential: -0.7, atmosphere: 0.1 },
      progress: { ecosystems: -0.3, civilization: -0.2 },
      instabilityDelta: 0.9,
    },
    ideal: {
      title: "稳温季窗",
      detail: "气候摆幅压低到舒适带，海陆交换与长期演化都得到缓冲。",
      tags: ["climate", "biosphere"],
      effects: { lifePotential: 0.4, water: 0.1 },
      progress: { terraform: 0.4, microbes: 0.3 },
      lineageEffects: { vitality: 0.2, resilience: 0.2 },
      momentumDelta: 0.4,
      instabilityDelta: -0.2,
    },
  },
  water: {
    low: {
      title: "干裂纪",
      detail: "水圈退缩导致河网断裂，营养与迁徙路径同时瓦解。",
      tags: ["hydration", "drought"],
      effects: { water: -0.5, temperatureC: 1.8, lifePotential: -0.6, atmosphere: -0.2 },
      progress: { terraform: -0.3, ecosystems: -0.3 },
      instabilityDelta: 0.8,
    },
    high: {
      title: "漫海淹陆",
      detail: "过量水体吞没大陆边缘，复杂生态位与定居带被持续挤压。",
      tags: ["hydration", "ocean"],
      effects: { water: 0.4, geology: -0.2, lifePotential: -0.4 },
      progress: { ecosystems: -0.2, civilization: -0.3 },
      instabilityDelta: 0.7,
    },
    ideal: {
      title: "蓝潮丰年",
      detail: "海陆比例进入甜区，营养循环和迁徙走廊一起活跃起来。",
      tags: ["hydration", "ocean", "biosphere"],
      effects: { water: 0.2, lifePotential: 0.5, atmosphere: 0.1 },
      progress: { microbes: 0.4, ecosystems: 0.5 },
      lineageEffects: { vitality: 0.3, complexity: 0.2 },
      momentumDelta: 0.5,
      instabilityDelta: -0.2,
    },
  },
  atmosphere: {
    low: {
      title: "稀气剥离",
      detail: "薄弱大气压不住辐射与温差，表层生境被持续剥蚀。",
      tags: ["atmosphere", "radiation"],
      effects: { atmosphere: -0.5, water: -0.2, lifePotential: -0.6, magneticField: -0.1 },
      progress: { terraform: -0.3, microbes: -0.2 },
      instabilityDelta: 0.9,
    },
    high: {
      title: "浓云闷压",
      detail: "过厚气层抬升压力与温室效应，生态系统被迫向极端适应。",
      tags: ["atmosphere", "climate"],
      effects: { atmosphere: 0.4, temperatureC: 2.2, lifePotential: -0.4 },
      progress: { ecosystems: -0.2, intelligence: -0.2 },
      instabilityDelta: 0.7,
    },
    ideal: {
      title: "呼吸平衡",
      detail: "大气厚度进入稳定窗，蒸发、保温与辐射屏蔽彼此配平。",
      tags: ["atmosphere", "biosphere"],
      effects: { atmosphere: 0.2, water: 0.1, lifePotential: 0.4 },
      progress: { terraform: 0.3, ecosystems: 0.4 },
      lineageEffects: { resilience: 0.2 },
      momentumDelta: 0.3,
      instabilityDelta: -0.2,
    },
  },
  geology: {
    low: {
      title: "死核沉寂",
      detail: "地核活力跌落，营养补给和长期碳循环一起变得迟钝。",
      tags: ["geology", "tectonic"],
      effects: { geology: -0.4, magneticField: -0.3, atmosphere: -0.2, lifePotential: -0.4 },
      progress: { terraform: -0.4, ecosystems: -0.2 },
      instabilityDelta: 0.7,
    },
    high: {
      title: "裂谷火潮",
      detail: "地幔翻涌把火山链推到台前，大尺度灾变开始频繁打断演化。",
      tags: ["geology", "volcanic"],
      effects: { geology: 0.5, temperatureC: 3.1, water: -0.2, lifePotential: -0.5 },
      progress: { ecosystems: -0.3, civilization: -0.2 },
      instabilityDelta: 0.9,
    },
    ideal: {
      title: "板块顺流",
      detail: "板块更新与风化补给进入稳态，母星开始持续自我修复。",
      tags: ["geology", "terraform"],
      effects: { geology: 0.2, atmosphere: 0.2, magneticField: 0.2, lifePotential: 0.2 },
      progress: { terraform: 0.5, ecosystems: 0.3 },
      lineageEffects: { resilience: 0.2 },
      momentumDelta: 0.3,
      instabilityDelta: -0.2,
    },
  },
  magneticField: {
    low: {
      title: "磁层破洞",
      detail: "磁层开裂后恒星风直灌大气顶层，辐射压开始长期累积。",
      tags: ["magnetic", "radiation"],
      effects: { magneticField: -0.6, atmosphere: -0.4, lifePotential: -0.5 },
      progress: { terraform: -0.2, intelligence: -0.2 },
      instabilityDelta: 0.8,
    },
    high: {
      title: "磁暴回廊",
      detail: "过强磁扰在极区和轨道层来回扫荡，精密生境与设施都被干扰。",
      tags: ["magnetic", "storm"],
      effects: { magneticField: 0.4, atmosphere: -0.1, lifePotential: -0.3 },
      progress: { civilization: -0.2, interstellar: -0.2 },
      civilizationEffects: { science: -0.2, astral: -0.2 },
      instabilityDelta: 0.6,
    },
    ideal: {
      title: "磁屏静稳",
      detail: "磁层强度进入最优窗，恒星风被持续偏转，表层环境更可预期。",
      tags: ["magnetic", "atmosphere", "biosphere"],
      effects: { magneticField: 0.2, atmosphere: 0.3, lifePotential: 0.3 },
      progress: { terraform: 0.3, civilization: 0.2 },
      lineageEffects: { resilience: 0.3 },
      momentumDelta: 0.4,
      instabilityDelta: -0.2,
    },
  },
  lifePotential: {
    low: {
      title: "生机塌缩",
      detail: "基础生物量跌穿安全线，演化链条开始出现断代空窗。",
      tags: ["biosphere", "collapse"],
      effects: { lifePotential: -0.7, water: -0.1, atmosphere: -0.1 },
      progress: { microbes: -0.5, ecosystems: -0.5, intelligence: -0.2 },
      lineageEffects: { vitality: -0.3, resilience: -0.2 },
      instabilityDelta: 0.9,
    },
    high: {
      title: "繁茂反噬",
      detail: "生物量过快冲顶，底层收益巨大，但资源争夺也迅速恶化。",
      tags: ["biosphere", "predation"],
      effects: { lifePotential: -0.3, water: -0.2 },
      progress: { ecosystems: 0.2, civilization: -0.2 },
      lineageEffects: { vitality: 0.2, resilience: -0.2 },
      momentumDelta: 0.2,
      instabilityDelta: 0.8,
    },
    ideal: {
      title: "生境共鸣",
      detail: "生物量与环境承载力形成共振，新的生态位开始稳定打开。",
      tags: ["biosphere", "evolution"],
      effects: { lifePotential: 0.5, water: 0.1 },
      progress: { microbes: 0.4, ecosystems: 0.5, intelligence: 0.2 },
      lineageEffects: { vitality: 0.3, complexity: 0.2, resilience: 0.2 },
      momentumDelta: 0.5,
      instabilityDelta: -0.3,
    },
  },
};

function combineEffectMaps(...maps) {
  return ENVIRONMENT_KEYS.reduce((result, key) => {
    result[key] = roundTo(maps.reduce((sum, map) => sum + (map?.[key] ?? 0), 0), 1);
    return result;
  }, {});
}

function deriveEnvironmentModifiers(baseEnvironment, adjustedEnvironment) {
  return ENVIRONMENT_KEYS.reduce((result, key) => {
    result[key] = roundTo((adjustedEnvironment[key] ?? 0) - (baseEnvironment[key] ?? 0), 1);
    return result;
  }, {});
}

function applyEnvironmentDelta(baseEnvironment, currentEnvironment, delta) {
  const adjustedEnvironment = clampEnvironment(
    ENVIRONMENT_KEYS.reduce((result, key) => {
      result[key] = roundTo((currentEnvironment[key] ?? 0) + (delta?.[key] ?? 0), 1);
      return result;
    }, { ...currentEnvironment }),
  );

  return {
    adjustedEnvironment,
    environmentModifiers: deriveEnvironmentModifiers(baseEnvironment, adjustedEnvironment),
  };
}

function buildMarketOffers(system, state, seedSuffix, lockedOffers = []) {
  const stage = getStageByIndex(state.stageIndex);
  return buildActionMarket(`${system.inputSeed}:${seedSuffix}`, stage, state.worldModel, state.stageIndex, {
    environment: state.adjustedEnvironment,
    lineages: state.lineages,
    targetPlanetName: state.targetPlanetName,
    civilization: state.civilization,
    progressionState: state.progressionState,
    economy: state.economy,
    guideSet: getGuideSet(),
    lockedOffers,
  });
}

function applyProgressChanges(progress, ...progressMaps) {
  const nextProgress = cloneProgress(progress);

  progressMaps.forEach((progressMap) => {
    Object.entries(progressMap ?? {}).forEach(([key, value]) => {
      nextProgress[key] = roundTo(Math.max(0, (nextProgress[key] ?? 0) + value), 1);
    });
  });

  return nextProgress;
}

function getGuideSet() {
  return undefined;
}

function buildWorldModel({ environment, lineages, civilization, historyEntries, historyTags, stageIndex, simulatedYears, progressionState = null }) {
  const ecosystem = deriveEcosystemState(environment);
  const nextLineages = lineages;
  const lineageSummary = summarizeLineages(nextLineages);
  const progressionTraits = getProgressionPassives(progressionState).traits;
  const civilizationSummary = buildCivilizationSummary(civilization, stageIndex, ecosystem, progressionTraits);
  const shapingPhase = simulatedYears < PLANET_SHAPING_YEARS;
  const sproutPhase = !shapingPhase && !lineageSummary.activeCount;
  const headline = shapingPhase
    ? `行星仍处于塑形期，${ecosystem.dominantNiche.label}最接近成为首个生命起点。`
    : sproutPhase
      ? `十支生命萌芽已经点燃，${ecosystem.dominantNiche.label} 正在决定它们的第一批进化走向。`
      : `${ecosystem.dominantNiche.label} 正在主导当前演化方向。${lineageSummary.headline}`;
  const detail = shapingPhase
    ? `前 ${PLANET_SHAPING_YEARS} 年只进行行星塑形；塑形期结束后会直接点燃 10 支生命萌芽，后续全部由环境、生态位和恒星条件决定分支。${ecosystem.detail}`
    : `${ecosystem.detail} ${lineageSummary.foodWeb?.detail ?? ""} ${civilizationSummary.detail}`.trim();

  return {
    ecosystem,
    lineages: lineageSummary,
    civilization: civilizationSummary,
    historyEntries: [...historyEntries].reverse(),
    historyTags,
    headline,
    detail,
  };
}

function distanceFromIdeal(value, guide) {
  if (!guide) {
    return 0;
  }
  if (value < guide.idealMin) {
    return roundTo(guide.idealMin - value, 1);
  }
  if (value > guide.idealMax) {
    return roundTo(value - guide.idealMax, 1);
  }
  return 0;
}

function calculateEnvironmentDeviation(key, value, guide) {
  if (!guide) {
    return { status: "ideal", severity: 0, stability: 0 };
  }

  const idealRange = Math.max(guide.idealMax - guide.idealMin, key === "temperatureC" ? 24 : 1.4);
  if (value < guide.idealMin) {
    return {
      status: "low",
      severity: roundTo(clamp((guide.idealMin - value) / idealRange, 0, 2.4), 2),
      stability: 0,
    };
  }
  if (value > guide.idealMax) {
    return {
      status: "high",
      severity: roundTo(clamp((value - guide.idealMax) / idealRange, 0, 2.4), 2),
      stability: 0,
    };
  }

  const center = (guide.idealMin + guide.idealMax) / 2;
  const halfRange = Math.max((guide.idealMax - guide.idealMin) / 2, key === "temperatureC" ? 12 : 0.6);
  return {
    status: "ideal",
    severity: 0,
    stability: roundTo(clamp(1 - Math.abs(value - center) / halfRange, 0, 1), 2),
  };
}

function scaleEventPayload(payload = {}, factor, { allowNegativeProgress = true } = {}) {
  return Object.fromEntries(
    Object.entries(payload).map(([key, value]) => {
      const scaledValue = roundTo(value * factor, 1);
      return [key, allowNegativeProgress ? scaledValue : Math.max(0, scaledValue)];
    }),
  );
}

function describeEnvironmentCause(key, status, value, guide) {
  const label = ENVIRONMENT_EVENT_LABELS[key] ?? key;
  const normalizedValue = roundTo(value, 1);
  if (!guide) {
    return `${label} 出现异常`;
  }
  if (status === "low") {
    return `${label} 严重偏低（${normalizedValue}，目标 ${guide.idealMin}-${guide.idealMax}${guide.unit}）`;
  }
  if (status === "high") {
    return `${label} 严重偏高（${normalizedValue}，目标 ${guide.idealMin}-${guide.idealMax}${guide.unit}）`;
  }
  return `${label} 维持在平衡带（${normalizedValue}）`;
}

function buildEnvironmentStatusEvents(environment) {
  return ENVIRONMENT_KEYS.flatMap((key) => {
    const guide = getParameterGuide(key, getGuideSet());
    const profile = ENVIRONMENT_EVENT_PROFILES[key];
    if (!guide || !profile) {
      return [];
    }

    const value = environment[key] ?? 0;
    const deviation = calculateEnvironmentDeviation(key, value, guide);
    if (deviation.status === "ideal") {
      if (deviation.stability < 0.3) {
        return [];
      }
      const factor = roundTo(0.8 + deviation.stability * 0.9, 2);
      return [{
        ...profile.ideal,
        weight: roundTo(0.45 + deviation.stability * 0.9, 2),
        chanceBias: roundTo(0.02 + deviation.stability * 0.02, 2),
        effects: scaleEventPayload(profile.ideal.effects, factor),
        progress: scaleEventPayload(profile.ideal.progress, factor),
        lineageEffects: scaleEventPayload(profile.ideal.lineageEffects, factor),
        civilizationEffects: scaleEventPayload(profile.ideal.civilizationEffects, factor),
        momentumDelta: roundTo((profile.ideal.momentumDelta ?? 0) * factor, 1),
        instabilityDelta: roundTo((profile.ideal.instabilityDelta ?? 0) * factor, 1),
        causeText: describeEnvironmentCause(key, "ideal", value, guide),
        driverKey: key,
      }];
    }

    if (deviation.severity < 0.2) {
      return [];
    }

    const profileEntry = profile[deviation.status];
    const factor = roundTo(0.82 + deviation.severity * 0.78, 2);
    return [{
      ...profileEntry,
      weight: roundTo(0.7 + deviation.severity * 1.1, 2),
      chanceBias: roundTo(0.04 + deviation.severity * 0.05, 2),
      effects: scaleEventPayload(profileEntry.effects, factor),
      progress: scaleEventPayload(profileEntry.progress, factor),
      lineageEffects: scaleEventPayload(profileEntry.lineageEffects, factor),
      civilizationEffects: scaleEventPayload(profileEntry.civilizationEffects, factor),
      momentumDelta: roundTo((profileEntry.momentumDelta ?? 0) * factor, 1),
      instabilityDelta: roundTo((profileEntry.instabilityDelta ?? 0) * factor, 1),
      causeText: describeEnvironmentCause(key, deviation.status, value, guide),
      driverKey: key,
    }];
  });
}

function describeEnvironmentTrend(key, currentValue, nextValue) {
  const delta = roundTo(nextValue - currentValue, 1);
  if (Math.abs(delta) < 0.1) {
    return "基本持平";
  }
  if (key === "temperatureC") {
    return delta > 0 ? (delta >= 8 ? "明显升温" : "轻微升温") : delta <= -8 ? "明显降温" : "轻微降温";
  }
  return delta > 0 ? (delta >= 0.8 ? "明显上升" : "小幅上升") : delta <= -0.8 ? "明显下降" : "小幅下降";
}

function buildEnvironmentPreview(currentEnvironment, nextEnvironment, guideSet, deltaBreakdown = null) {
  return ENVIRONMENT_KEYS.map((key) => {
    const guide = getParameterGuide(key, guideSet);
    const currentValue = roundTo(currentEnvironment[key] ?? 0, 1);
    const nextValue = roundTo(nextEnvironment[key] ?? 0, 1);
    const delta = roundTo(nextValue - currentValue, 1);
    const actionDelta = roundTo(deltaBreakdown?.action?.[key] ?? 0, 1);
    const responseDelta = roundTo(deltaBreakdown?.response?.[key] ?? 0, 1);
    const currentDistance = distanceFromIdeal(currentValue, guide);
    const nextDistance = distanceFromIdeal(nextValue, guide);
    const direction =
      Math.abs(delta) < 0.1 ? "flat" : delta > 0 ? "up" : "down";
    const state = nextDistance < currentDistance ? "better" : nextDistance > currentDistance ? "worse" : "neutral";
    const unit = key === "temperatureC" ? "°C" : "/10";

    return {
      key,
      label: guide?.label ?? key,
      currentValue,
      nextValue,
      delta,
      actionDelta,
      responseDelta,
      unit,
      direction,
      state,
      trendLabel: describeEnvironmentTrend(key, currentValue, nextValue),
      outcomeLabel:
        state === "better" ? "更接近平衡带" : state === "worse" ? "更偏离平衡带" : "仍在原有区间附近",
    };
  });
}

function buildLineagePreview(currentLineages, nextLineages) {
  const currentById = Object.fromEntries(currentLineages.map((lineage) => [lineage.id, lineage]));

  return nextLineages
    .map((lineage) => {
      const previous = currentById[lineage.id] ?? {};
      const currentPopulation = previous.population ?? 0;
      const nextPopulation = lineage.population ?? 0;
      const delta = nextPopulation - currentPopulation;
      const levelGain = (lineage.evolutionLevel ?? 0) - (previous.evolutionLevel ?? 0);
      const branchChanged = previous.evolutionBranchKey && lineage.evolutionBranchKey && previous.evolutionBranchKey !== lineage.evolutionBranchKey;
      return {
        id: lineage.id,
        name: lineage.name,
        currentPopulation,
        nextPopulation,
        delta,
        trendLabel: lineage.populationTrendLabel,
        riskLabel: lineage.extinctionRiskLabel,
        state: lineage.extinct ? "extinct" : delta > 0 || levelGain > 0 || branchChanged ? "positive" : delta < 0 ? "warning" : "neutral",
        detail: lineage.extinct
          ? "本回合预计归零灭绝"
          : [
              lineage.formLabel ?? null,
              `${lineage.populationTrendLabel} · ${lineage.extinctionRiskLabel}`,
              lineage.trophicRoleLabel ? `${lineage.trophicRoleLabel} · ${lineage.foodChainLabel}` : null,
              branchChanged ? `转入${lineage.evolutionBranchLabel}` : null,
              levelGain > 0 ? `进化 +${levelGain} 级` : (lineage.evolutionLevel ?? 0) > 0 ? `${lineage.evolutionBranchLabel} L${lineage.evolutionLevel}` : null,
            ]
              .filter(Boolean)
              .join(" · "),
      };
    })
    .filter((entry) => entry.currentPopulation > 0 || entry.nextPopulation > 0 || entry.state === "extinct")
    .sort((left, right) => Math.abs(right.delta) - Math.abs(left.delta))
    .slice(0, 4);
}

function buildTrackerPreview(currentTrackers, nextTrackers) {
  return [
    {
      key: "momentum",
      label: "发展势头",
      currentValue: currentTrackers.momentum,
      nextValue: nextTrackers.momentum,
      delta: roundTo(nextTrackers.momentum - currentTrackers.momentum, 1),
    },
    {
      key: "instability",
      label: "失衡压力",
      currentValue: currentTrackers.instability,
      nextValue: nextTrackers.instability,
      delta: roundTo(nextTrackers.instability - currentTrackers.instability, 1),
    },
  ];
}

function formatDeltaNumber(value, suffix = "") {
  const rounded = roundTo(value, 1);
  return `${rounded > 0 ? "+" : ""}${rounded}${suffix}`;
}

function collectDeclineFeedback(previousState, nextState) {
  const entries = [];
  const environmentLabels = {
    temperatureC: "温度",
    water: "水量",
    atmosphere: "大气",
    geology: "地质",
    magneticField: "磁场",
    lifePotential: "生机",
  };
  const civilizationLabels = {
    cohesion: "凝聚",
    science: "科研",
    industry: "工业",
    astral: "远航",
  };
  const progressLabels = {
    microbes: "微生物进度",
    ecosystems: "生态进度",
    intelligence: "智慧进度",
    civilization: "文明进度",
    interstellar: "跃迁进度",
  };

  const environmentDrops = ENVIRONMENT_KEYS
    .map((key) => {
      const delta = roundTo((nextState.adjustedEnvironment[key] ?? 0) - (previousState.adjustedEnvironment[key] ?? 0), 1);
      return { key, delta };
    })
    .filter((entry) => entry.delta < -0.1)
    .sort((left, right) => left.delta - right.delta)
    .slice(0, 3);

  if (environmentDrops.length) {
    entries.push({
      title: "环境回落",
      detail: `${environmentDrops.map((entry) => `${environmentLabels[entry.key]} ${formatDeltaNumber(entry.delta, entry.key === "temperatureC" ? "°C" : "")}`).join(" · ")}。通常是高失衡、被忽视压力或食物网反噬导致的。`,
      state: "warning",
    });
  }

  const previousLineages = Object.fromEntries(previousState.lineages.map((lineage) => [lineage.id, lineage]));
  const lineageStatDrops = nextState.lineages
    .flatMap((lineage) => {
      const previous = previousLineages[lineage.id];
      if (!previous || !(lineage.population ?? 0)) {
        return [];
      }

      return ["vitality", "complexity", "cognition", "technology", "resilience"]
        .map((key) => ({
          name: lineage.name,
          key,
          delta: roundTo((lineage[key] ?? 0) - (previous[key] ?? 0), 1),
          foodChainLabel: lineage.foodChainLabel,
          driftLabel: lineage.driftLabel,
        }))
        .filter((entry) => entry.delta < -0.09);
    })
    .sort((left, right) => left.delta - right.delta)
    .slice(0, 3);

  if (lineageStatDrops.length) {
    const statLabels = {
      vitality: "活性",
      complexity: "复杂度",
      cognition: "认知",
      technology: "技术",
      resilience: "抗压",
    };
    entries.push({
      title: "谱系衰退",
      detail: lineageStatDrops
        .map((entry) => `${entry.name}${statLabels[entry.key]} ${formatDeltaNumber(entry.delta)}（${entry.foodChainLabel || entry.driftLabel || "生态压力"}）`)
        .join(" · "),
      state: "warning",
    });
  }

  const civilizationDrops = Object.entries(nextState.civilization)
    .map(([key, value]) => ({
      key,
      delta: roundTo(value - (previousState.civilization[key] ?? 0), 1),
    }))
    .filter((entry) => entry.delta < -0.09);

  if (civilizationDrops.length) {
    entries.push({
      title: "文明退潮",
      detail: civilizationDrops.map((entry) => `${civilizationLabels[entry.key]} ${formatDeltaNumber(entry.delta)}`).join(" · "),
      state: "warning",
    });
  }

  const progressDrops = Object.entries(nextState.progress)
    .map(([key, value]) => ({
      key,
      delta: roundTo(value - (previousState.progress[key] ?? 0), 1),
    }))
    .filter((entry) => entry.delta < -0.09);

  if (progressDrops.length) {
    entries.push({
      title: "时代倒退",
      detail: progressDrops.map((entry) => `${progressLabels[entry.key] ?? entry.key} ${formatDeltaNumber(entry.delta)}`).join(" · "),
      state: "warning",
    });
  }

  return entries.slice(0, 4);
}

function igniteInitialSproutLineages(lineages, { stageIndex, ecosystem }) {
  if (stageIndex < 1 || lineages.some((lineage) => lineage.emerged || (lineage.population ?? 0) > 0)) {
    return lineages;
  }

  if (!lineages.length) {
    return lineages;
  }

  const nicheScores = Object.fromEntries(ecosystem.niches.map((niche) => [niche.key, niche.score]));
  return lineages.map((lineage, index) => {
    const nicheScore = nicheScores[lineage.nicheKey] ?? ecosystem.dominantNiche.score ?? 4;
    const seedPopulation = Math.max(
      12,
      Math.round(
        12 +
          nicheScore * 2.2 +
          (lineage.vitality ?? 0) * 2 +
          (lineage.resilience ?? 0) * 1.4 +
          (index % 4),
      ),
    );
    return {
      ...lineage,
      emerged: true,
      active: true,
      extinct: false,
      extinctTurn: null,
      population: Math.max(lineage.population ?? 0, seedPopulation),
      populationDelta: Math.max(lineage.populationDelta ?? 0, 5),
      populationTrendLabel: "萌芽点燃",
      extinctionRiskLabel: "先锋扩散",
      statusLabel: "萌芽点燃",
    };
  });
}

function resolveTurnProjection(system, gameplayState, actionId) {
  if (!gameplayState || gameplayState.status !== "active") {
    return null;
  }

  const targetPlanet = system.planets[gameplayState.targetPlanetIndex];
  const currentStage = getStageByIndex(gameplayState.stageIndex);
  const action = gameplayState.actions.find((entry) => entry.id === actionId);
  if (!action) {
    return null;
  }

  const ignoredPressure = resolveIgnoredActionPressure(gameplayState.actions, actionId);
  const immediateEffects = combineEffectMaps(action.effects, ignoredPressure.effects);
  const progressBeforeFeedback = applyProgressChanges(gameplayState.progress, action.progress, ignoredPressure.progress);
  const preFeedbackEnvironmentState = applyEnvironmentDelta(targetPlanet.environment, gameplayState.adjustedEnvironment, immediateEffects);
  const environmentModifiersBeforeFeedback = preFeedbackEnvironmentState.environmentModifiers;
  const adjustedEnvironmentBeforeFeedback = preFeedbackEnvironmentState.adjustedEnvironment;
  const interimWorldModel = buildWorldModel({
    environment: adjustedEnvironmentBeforeFeedback,
    lineages: gameplayState.lineages,
    civilization: gameplayState.civilization,
    historyEntries: gameplayState.historyEntries,
    historyTags: gameplayState.historyTags,
    stageIndex: gameplayState.stageIndex,
    simulatedYears: gameplayState.simulatedYears,
    progressionState: gameplayState.progressionState,
  });
  const feedbackTurn = resolveFeedbackLoop({
    previousTrackers: gameplayState.trackers,
    environment: adjustedEnvironmentBeforeFeedback,
    worldModel: interimWorldModel,
    strategyMomentumDelta: ignoredPressure.momentumDelta ?? 0,
    strategyInstabilityDelta: ignoredPressure.instabilityDelta ?? 0,
    currentStage,
  });
  const allEffects = combineEffectMaps(immediateEffects, feedbackTurn.effects);
  const resolvedEnvironmentState = applyEnvironmentDelta(targetPlanet.environment, gameplayState.adjustedEnvironment, allEffects);
  const environmentModifiers = resolvedEnvironmentState.environmentModifiers;
  const nextTurn = gameplayState.turn + 1;
  const nextSimulatedYears = gameplayState.simulatedYears + 1;
  const progress = applyProgressChanges(progressBeforeFeedback, feedbackTurn.progress);
  const adjustedEnvironment = resolvedEnvironmentState.adjustedEnvironment;
  const { stageIndex: projectedStageIndex } = advanceStageIndex(progress, gameplayState.stageIndex, nextSimulatedYears);
  const projectedStage = getStageByIndex(projectedStageIndex);
  const ecosystem = deriveEcosystemState(adjustedEnvironment);
  const seededLineages =
    gameplayState.lineages.length || nextSimulatedYears < PLANET_SHAPING_YEARS
      ? gameplayState.lineages
      : createInitialLineages(`${system.inputSeed}:${targetPlanet.name}:sprouts`, ecosystem, {
          environment: adjustedEnvironment,
          system,
          planet: targetPlanet,
          turn: nextTurn,
          stageLabel: projectedStage.label,
        });
  const ignitedLineages = igniteInitialSproutLineages(seededLineages, {
    stageIndex: projectedStageIndex,
    ecosystem,
  });
  const lineages = advanceLineages(ignitedLineages, {
      stageIndex: projectedStageIndex,
      action,
      ecosystem,
      environment: adjustedEnvironment,
      turn: nextTurn,
      stageLabel: projectedStage.label,
    });
  const civilization = advanceCivilization(gameplayState.civilization, {
    stageIndex: projectedStageIndex,
    action,
    lineages,
    environment: adjustedEnvironment,
    ecosystem,
    progressionBonuses: getProgressionPassives(gameplayState.progressionState),
  });
  const provisionalWorldModel = buildWorldModel({
    environment: adjustedEnvironment,
    lineages,
    civilization,
    historyEntries: gameplayState.historyEntries,
    historyTags: gameplayState.historyTags,
    stageIndex: projectedStageIndex,
    simulatedYears: nextSimulatedYears,
    progressionState: gameplayState.progressionState,
  });
  const emergentProgress = deriveEmergentProgress({
    lineages,
    civilization,
    worldModel: provisionalWorldModel,
    trackers: feedbackTurn.nextTrackers,
  });
  const resolvedProgress = capProgressByWorldState(applyProgressChanges(progress, emergentProgress), lineages, civilization);
  const { stageIndex, advancedTo } = advanceStageIndex(resolvedProgress, projectedStageIndex, nextSimulatedYears);
  const nextStage = getStageByIndex(stageIndex);
  const resolvedWorldModel = buildWorldModel({
    environment: adjustedEnvironment,
    lineages,
    civilization,
    historyEntries: gameplayState.historyEntries,
    historyTags: gameplayState.historyTags,
    stageIndex,
    simulatedYears: nextSimulatedYears,
    progressionState: gameplayState.progressionState,
  });
  const ending = determineEnding({
    environment: adjustedEnvironment,
    progress: resolvedProgress,
    stageIndex,
    simulatedYears: nextSimulatedYears,
    timeLimitYears: gameplayState.timeLimitYears,
    worldModel: resolvedWorldModel,
    civilization,
    trackers: feedbackTurn.nextTrackers,
  });

  return {
    targetPlanet,
    currentStage,
    stageIndex,
    nextStage,
    nextTurn,
    action,
    ignoredPressure,
    feedbackTurn,
    progress: resolvedProgress,
    adjustedEnvironment,
    environmentModifiers,
    lineages,
    civilization,
    provisionalWorldModel: resolvedWorldModel,
    ending,
    advancedTo,
    nextSimulatedYears,
  };
}

function formatObjective(stage, progress, simulatedYears, timeLimitYears, interventionIndex = 1) {
  if (stage.key === "terraform") {
    return `行星塑形期持续到星历 ${PLANET_SHAPING_YEARS} 年。当前星历 ${simulatedYears} 年，剩余塑形 ${Math.max(PLANET_SHAPING_YEARS - simulatedYears, 0)} 年 · 干预轮次 ${interventionIndex} / ${TURN_LIMIT} · 总剩余 ${Math.max(timeLimitYears - simulatedYears, 0)} 年`;
  }

  const current = roundTo(progress[stage.track], 1);
  const percent = Math.round((Math.min(current, stage.target) / stage.target) * 100);
  const nextStage = getNextStage(STAGES.findIndex((entry) => entry.key === stage.key));
  const nextStageLabel = nextStage?.label ?? "最终终局";

  return `${stage.objective} 阶段进度 ${percent}% · 进度满格后进入${nextStageLabel}。进度主要来自持续干预、环境反馈和历史事件 · 当前星历 ${simulatedYears} 年 · 剩余 ${Math.max(timeLimitYears - simulatedYears, 0)} 年`;
}

function formatObjectiveTooltip(stage, progress) {
  if (stage.key === "terraform") {
    return `塑形期内不会提前锁死生命模板。系统会先记录你在前 ${PLANET_SHAPING_YEARS} 年塑造出的温度、水量、大气、地质、磁场和生机，再点燃 10 支生命萌芽。它们之后的进化方向由当前环境、主导生态位和恒星条件共同决定。`;
  }

  const current = roundTo(progress[stage.track], 1);
  const percent = Math.round((Math.min(current, stage.target) / stage.target) * 100);

  return `阶段进度是内部综合推进条，不对应现实中的某个具体单位。系统会把行动卡、环境反馈和关键演化事件折算成推进值。当前${stage.label}已完成约 ${percent}% ，达到满格后才会进入下一时代。`;
}

function averageLineageStat(lineages, key) {
  if (!lineages.length) {
    return 0;
  }

  return roundTo(lineages.reduce((sum, lineage) => sum + (lineage[key] ?? 0), 0) / lineages.length, 2);
}

function deriveEmergentProgress({ lineages, civilization, worldModel, trackers }) {
  const activeLineages = lineages.filter((lineage) => lineage.active);
  if (!activeLineages.length) {
    return {};
  }

  const activeCount = activeLineages.length;
  const evolvedCount = activeLineages.filter((lineage) => (lineage.evolutionLevel ?? 0) >= 3).length;
  const complexCount = activeLineages.filter(
    (lineage) => ["fauna", "sapient", "starfaring"].includes(lineage.formKey) || (lineage.complexity ?? 0) >= 4.5,
  ).length;
  const sapientCount = activeLineages.filter(
    (lineage) => ["sapient", "starfaring"].includes(lineage.formKey) || (lineage.cognition ?? 0) >= 4.5,
  ).length;
  const starfaringCount = activeLineages.filter(
    (lineage) => lineage.formKey === "starfaring" || (lineage.technology ?? 0) >= 6,
  ).length;
  const averageVitality = averageLineageStat(activeLineages, "vitality");
  const averageComplexity = averageLineageStat(activeLineages, "complexity");
  const averageCognition = averageLineageStat(activeLineages, "cognition");
  const averageTechnology = averageLineageStat(activeLineages, "technology");
  const imbalance = worldModel.lineages.foodWeb?.imbalanceScore ?? 0;
  const stability = Math.max(0, 1 - imbalance);
  const instability = trackers?.instability ?? 0;
  const diversityFactor = Math.min(activeCount, 8) / 8;
  const evolvedFactor = Math.min(evolvedCount, 6) / 6;
  const complexFactor = Math.min(complexCount, 5) / 5;
  const sapientFactor = Math.min(sapientCount, 4) / 4;
  const starfaringFactor = Math.min(starfaringCount, 3) / 3;
  const civilizationTotal =
    (civilization?.cohesion ?? 0) +
    (civilization?.science ?? 0) +
    (civilization?.industry ?? 0) +
    (civilization?.astral ?? 0);

  const progress = {
    microbes:
      0.08 +
      diversityFactor * 0.18 +
      Math.max(averageVitality - 3.4, 0) * 0.05 -
      imbalance * 0.18 -
      instability * 0.015,
    ecosystems:
      0.02 +
      evolvedFactor * 0.2 +
      complexFactor * 0.22 +
      Math.max(averageComplexity - 3.8, 0) * 0.05 +
      stability * 0.14 -
      imbalance * 0.16 -
      instability * 0.03,
    intelligence:
      sapientCount > 0 || averageCognition >= 3.6 || averageComplexity >= 5
        ? sapientFactor * 0.24 +
          Math.max(averageCognition - 3, 0) * 0.09 +
          Math.max(averageComplexity - 4.6, 0) * 0.05 +
          stability * 0.1 -
          imbalance * 0.22 -
          instability * 0.035
        : -(0.05 + imbalance * 0.08 + instability * 0.02),
    civilization:
      sapientCount > 0 || civilizationTotal >= 2
        ? sapientFactor * 0.16 +
          Math.max(averageTechnology - 2.8, 0) * 0.08 +
          civilizationTotal * 0.025 +
          stability * 0.06 -
          imbalance * 0.16 -
          instability * 0.045
        : -(0.05 + instability * 0.025),
    interstellar:
      starfaringCount > 0 || (civilization?.astral ?? 0) >= 1.5 || (civilization?.industry ?? 0) >= 3.2
        ? starfaringFactor * 0.22 +
          Math.max(averageTechnology - 5, 0) * 0.05 +
          (civilization?.astral ?? 0) * 0.04 +
          (civilization?.science ?? 0) * 0.03 -
          imbalance * 0.14 -
          instability * 0.05
        : -(0.04 + instability * 0.02),
  };

  return Object.fromEntries(
    Object.entries(progress)
      .map(([key, value]) => [key, roundTo(value, 1)])
      .filter(([, value]) => Math.abs(value) > 0.04)
  );
}

function capProgressByWorldState(progress, lineages, civilization) {
  const activeLineages = lineages.filter((lineage) => !lineage.extinct && (lineage.population ?? 0) > 0);
  const complexCount = activeLineages.filter((lineage) => ["fauna", "sapient", "starfaring"].includes(lineage.formKey)).length;
  const sapientCount = activeLineages.filter((lineage) => ["sapient", "starfaring"].includes(lineage.formKey)).length;
  const starfaringCount = activeLineages.filter((lineage) => lineage.formKey === "starfaring").length;

  return {
    ...progress,
    microbes: activeLineages.length ? progress.microbes : Math.min(progress.microbes ?? 0, 6),
    ecosystems: complexCount ? progress.ecosystems : Math.min(progress.ecosystems ?? 0, 10),
    intelligence: sapientCount ? progress.intelligence : Math.min(progress.intelligence ?? 0, 8),
    civilization:
      sapientCount || (civilization?.cohesion ?? 0) >= 1.4
        ? progress.civilization
        : Math.min(progress.civilization ?? 0, 6),
    interstellar:
      starfaringCount || (civilization?.astral ?? 0) >= 2.5
        ? progress.interstellar
        : Math.min(progress.interstellar ?? 0, 4),
  };
}

function advanceStageIndex(progress, stageIndex, simulatedYears) {
  let currentIndex = stageIndex;
  let advancedTo = null;

  if (currentIndex === 0 && simulatedYears < PLANET_SHAPING_YEARS) {
    return {
      stageIndex: currentIndex,
      advancedTo,
    };
  }

  if (currentIndex === 0 && simulatedYears >= PLANET_SHAPING_YEARS) {
    currentIndex = 1;
    advancedTo = STAGES[1];
  }

  while (currentIndex < STAGES.length - 1) {
    const stage = STAGES[currentIndex];
    if (progress[stage.track] < stage.target) {
      break;
    }
    currentIndex += 1;
    advancedTo = STAGES[currentIndex];
  }

  return {
    stageIndex: currentIndex,
    advancedTo,
  };
}

function buildCollapseReasons({ environment, worldModel, trackers }) {
  const reasons = [];
  const foodWeb = worldModel.lineages.foodWeb;

  if ((foodWeb?.imbalanceScore ?? 0) >= 0.62) {
    reasons.push(`${foodWeb.label}（失衡 ${roundTo(foodWeb.imbalanceScore ?? 0, 2)}）`);
  }
  if ((environment.lifePotential ?? 0) <= 3.2) {
    reasons.push(`生机仅剩 ${roundTo(environment.lifePotential ?? 0, 1)}/10`);
  }
  if ((environment.water ?? 0) <= 2) {
    reasons.push(`水量仅剩 ${roundTo(environment.water ?? 0, 1)}/10`);
  }
  if ((environment.atmosphere ?? 0) <= 2.5) {
    reasons.push(`大气仅剩 ${roundTo(environment.atmosphere ?? 0, 1)}/10`);
  }
  if ((environment.temperatureC ?? 0) >= 100 || (environment.temperatureC ?? 0) <= -100) {
    reasons.push(`极端温度 ${roundTo(environment.temperatureC ?? 0, 1)}°C`);
  }
  if ((trackers?.instability ?? 0) >= 9.6) {
    reasons.push(`失衡压力 ${roundTo(trackers.instability ?? 0, 1)}/10`);
  }
  if ((trackers?.momentum ?? 0) <= 2.4) {
    reasons.push(`发展势头仅 ${roundTo(trackers.momentum ?? 0, 1)}/10`);
  }
  if ((worldModel.lineages.activeCount ?? 0) <= 2) {
    reasons.push(`活跃谱系只剩 ${worldModel.lineages.activeCount} 条`);
  }

  return reasons;
}

function determineEnding({ environment, progress, stageIndex, simulatedYears, timeLimitYears, worldModel, civilization, trackers }) {
  if (
    simulatedYears > PLANET_SHAPING_YEARS + 80 &&
    stageIndex >= 2 &&
    (trackers?.instability ?? 0) >= 9.6 &&
    ((worldModel.lineages.foodWeb?.imbalanceScore ?? 0) >= 0.62 ||
      environment.lifePotential <= 3.2 ||
      worldModel.lineages.activeCount <= 2) &&
    (trackers?.momentum ?? 0) <= 2.4
  ) {
    const reasons = buildCollapseReasons({ environment, worldModel, trackers });
    return {
      status: "failed",
      title: "生态崩盘",
      description: `主因：${reasons.join("；")}。`,
      detail: "食物网、环境债务和系统失衡同时越线，母星演化链条整体断裂。",
      reasons,
    };
  }

  const finalStage = STAGES[STAGES.length - 1];
  if (stageIndex === STAGES.length - 1 && progress[finalStage.track] >= finalStage.target) {
    if (civilization.astral >= 7 && civilization.science >= 6) {
      return {
        status: "completed",
        title: "星海播种者",
        description: "文明完成了从母星生态到跨星繁衍的闭环，开始向外播种世界。",
      };
    }

    if (civilization.industry >= 6 && civilization.astral >= 5) {
      return {
        status: "completed",
        title: "轨道巨匠",
        description: "文明把母星和轨道空间焊成一个整体，成功冲过了星际门槛。",
      };
    }

    return {
      status: "completed",
      title: "脆弱远航者",
      description: "文明获得了星际能力，但它仍高度依赖母星生态平衡。",
    };
  }

  if (simulatedYears > timeLimitYears) {
    const currentStage = getStageByIndex(stageIndex);
    const currentProgress = roundTo(progress[currentStage.track] ?? 0, 1);
    return {
      status: "failed",
      title: "纪元耗尽",
      description: `星历耗尽时仍停留在${currentStage.label}，当前阶段进度 ${currentProgress} / ${currentStage.target}。`,
      detail: "母星在时限内没能完成下一次关键跃迁。",
    };
  }

  return null;
}

function describeOutcome(action, currentStage, advancedStage, ending, worldModel) {
  if (ending?.status === "completed") {
    return `执行“${action.title}”后，母星达成终局：${ending.title}。${ending.description}`;
  }

  if (ending?.status === "failed") {
    return `执行“${action.title}”后，母星陷入${ending.title}。${ending.description}${ending.detail ? ` ${ending.detail}` : ""}`;
  }

  if (advancedStage) {
    if (currentStage.key === "terraform") {
      return `执行“${action.title}”后，母星跨入${advancedStage.label}，10 支生命萌芽开始按 ${worldModel.ecosystem.dominantNiche.label} 的环境压力分化。`;
    }
    return `执行“${action.title}”后，母星跨入${advancedStage.label}。当前主导生态位为${worldModel.ecosystem.dominantNiche.label}。`;
  }

  if (currentStage.key === "terraform") {
    return `执行“${action.title}”后，母星继续进行行星塑形。`;
  }

  return `执行“${action.title}”后，${worldModel.lineages.activeCount ? worldModel.lineages.dominantLineages[0].name : "生命系统"}继续朝${currentStage.label}推进。`;
}

function createActionHistory(action, turn, stageLabel) {
  return createHistoryEntry({
    id: `history:action:${action.id}:${turn}`,
    turn,
    era: stageLabel,
    title: action.title,
    detail: action.contextSummary,
  });
}

function collectEcosystemMilestones(previousWorldModel, nextWorldModel, knownTags, turn, stageLabel) {
  const previousByKey = Object.fromEntries(previousWorldModel.ecosystem.niches.map((niche) => [niche.key, niche]));

  return nextWorldModel.ecosystem.niches
    .filter((niche) => {
      const previous = previousByKey[niche.key];
      const tag = `niche:${niche.key}:stable`;
      return (previous?.score ?? 0) < 6 && niche.score >= 6 && !hasHistoryTag(knownTags, tag);
    })
    .map((niche) => ({
      tag: `niche:${niche.key}:stable`,
      entry: createHistoryEntry({
        id: `history:niche:${niche.key}:${turn}`,
        turn,
        era: stageLabel,
        title: `${niche.label} 成为稳定生态位`,
        detail: `${niche.label} 已经不再只是短暂窗口，而是母星的长期生境。`,
      }),
    }));
}

function createBaseState(system) {
  const targetPlanetIndex = system.occupiedPlanetIndex;
  const targetPlanet = system.planets[targetPlanetIndex];
  const stage = STAGES[0];
  const progress = createEmptyProgress();
  const environmentModifiers = createEmptyEnvironmentModifiers();
  const adjustedEnvironment = applyEffects(targetPlanet.environment, environmentModifiers);
  const lineages = [];
  const civilization = createInitialCivilizationState();
  const progressionState = createInitialProgressionState();
  const economy = createInitialStarEconomy();
  const shopState = createInitialShopState();
  const historyEntries = createInitialHistory(targetPlanet.name, stage.label);
  const historyTags = ["history:boot", `planet:${targetPlanet.name}`];
  const worldModel = buildWorldModel({
    environment: adjustedEnvironment,
    lineages,
    civilization,
    historyEntries,
    historyTags,
    stageIndex: 0,
    simulatedYears: 0,
    progressionState,
  });
  const trackers = createInitialTrackers();
  const timeline = [
    createTimelineEntry({
      turn: 0,
      stageLabel: stage.label,
      actionTitle: "开局锁定",
      environment: adjustedEnvironment,
    }),
  ];
  const actions = buildMarketOffers(system, {
    stageIndex: 0,
    adjustedEnvironment,
    lineages,
    targetPlanetName: targetPlanet.name,
    civilization,
    progressionState,
    worldModel,
  }, "turn:1");

  return {
    targetPlanetIndex,
    currentStage: stage,
    turn: 1,
    interventionIndex: 1,
    turnLimit: TURN_LIMIT,
    simulatedYears: 0,
    timeLimitYears: TIME_LIMIT_YEARS,
    stageIndex: 0,
    stageLabel: stage.label,
    targetPlanetName: targetPlanet.name,
    progress,
    environmentModifiers,
    adjustedEnvironment,
    lineages,
    civilization,
    progressionState,
    progressionView: buildProgressionViewModel(progressionState, civilization, 0),
    economy,
    shopState,
    worldModel,
    trackers,
    turnFeedback: [],
    timeline,
    telemetry: buildTelemetryModel(timeline, worldModel),
    historyEntries,
    historyTags,
    objectiveLabel: formatObjective(stage, progress, 0, TIME_LIMIT_YEARS, 1),
    objectiveTooltip: formatObjectiveTooltip(stage, progress),
    lastOutcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}，前 ${PLANET_SHAPING_YEARS} 年只进行行星塑形。`,
    actions,
    parameterGuides: getParameterGuideEntries(adjustedEnvironment, getGuideSet()),
    preview: null,
    generatorSpaceLabel: getActionMarketLabel(actions),
    resultContext: worldModel.civilization.milestone,
    status: "active",
    outcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}，前 ${PLANET_SHAPING_YEARS} 年只进行行星塑形。`,
    resultTitle: "",
    resultDescription: "",
    phase: "planning",
    simulation: null,
  };
}

export function createGameplayState(system) {
  return createBaseState(system);
}

export function createGameplayPreview(system, gameplayState, actionId) {
  const projection = resolveTurnProjection(system, gameplayState, actionId);
  if (!projection) {
    return null;
  }

  const responseEffects = combineEffectMaps(projection.ignoredPressure.effects, projection.feedbackTurn.effects);

  return {
    environmentEntries: buildEnvironmentPreview(
      gameplayState.adjustedEnvironment,
      projection.adjustedEnvironment,
      getGuideSet(),
      {
        action: projection.action.effects,
        response: responseEffects,
      },
    ),
    lineageEntries: buildLineagePreview(gameplayState.lineages, projection.lineages),
    trackerEntries: buildTrackerPreview(gameplayState.trackers, projection.feedbackTurn.nextTrackers),
    nextStageLabel: projection.nextStage.label,
    nextTurn: projection.nextTurn,
    outcomeLabel: projection.ending
      ? `${projection.ending.title} 风险`
      : projection.advancedTo
        ? `有机会进入${projection.advancedTo.label}`
        : `继续推进${projection.currentStage.label}`,
  };
}

function scaleMap(map, factor = 1) {
  return Object.fromEntries(
    Object.entries(map ?? {}).map(([key, value]) => [key, roundTo((value ?? 0) * factor, 1)]),
  );
}

function mergeNumberMaps(keys, ...maps) {
  return keys.reduce((result, key) => {
    result[key] = roundTo(maps.reduce((sum, map) => sum + (map?.[key] ?? 0), 0), 1);
    return result;
  }, {});
}

function mergeStatMaps(...maps) {
  return mergeNumberMaps(["vitality", "complexity", "cognition", "technology", "resilience"], ...maps);
}

function mergeCivilizationMaps(...maps) {
  return mergeNumberMaps(["cohesion", "science", "industry", "astral"], ...maps);
}

function formatSimulationYearLabel(simulatedYears) {
  return `星历 ${simulatedYears} 年`;
}

function buildTerminalEntry({ year, tone = "neutral", title, detail }) {
  return {
    id: `terminal:${year}:${title}:${detail}`.slice(0, 120),
    year,
    yearLabel: formatSimulationYearLabel(year),
    tone,
    title,
    detail,
  };
}

function dedupeTerminalEntries(entries, limit = 5) {
  const seen = new Set();
  const uniqueEntries = [];

  entries.forEach((entry) => {
    const key = `${entry?.title ?? ""}:${entry?.detail ?? ""}`;
    if (!entry || seen.has(key)) {
      return;
    }
    seen.add(key);
    uniqueEntries.push(entry);
  });

  return uniqueEntries.slice(0, limit);
}

function describeTopEnvironmentShifts(effects) {
  const topEntries = Object.entries(effects ?? {})
    .filter(([, value]) => Math.abs(value) >= 0.2)
    .sort((left, right) => Math.abs(right[1]) - Math.abs(left[1]))
    .slice(0, 2);

  if (!topEntries.length) {
    return "环境参数整体保持缓慢漂移。";
  }

  return topEntries
    .map(([key, value]) => `${ENVIRONMENT_EVENT_LABELS[key] ?? key}${value > 0 ? "升至" : "回落至"} ${Math.abs(value)}`)
    .join(" · ");
}

function createInterventionProfiles(actions) {
  return actions.map((action, index) => {
    const durationBase = INTERVENTION_SOURCE_DURATION[action.cardSourceKey ?? "planet"] ?? DEFAULT_SIMULATION_YEARS;
    const mechanicsWeight = (action.effectBundle?.mechanics?.length ?? 0) * 2;
    const curve = action.effectBundle?.curve ?? "steady";
    const startOffsetYears = clamp(
      1 +
        index * 2 +
        (curve === "delayed" ? 4 : 0) +
        (curve === "crescendo" ? 2 : 0) -
        (curve === "frontload" ? 1 : 0) -
        (curve === "pulse" ? 1 : 0),
      1,
      12,
    );
    const durationYears = clamp(
      durationBase +
        Math.round(Object.values(action.effects ?? {}).reduce((sum, value) => sum + Math.abs(value ?? 0), 0) * 1.2) +
        (action.effectBundle?.durationModifier ?? 0) +
        mechanicsWeight +
        index * 2,
      10,
      40,
    );

    return {
      id: action.id,
      title: action.title,
      action,
      startOffsetYears,
      durationYears,
      endOffsetYears: startOffsetYears + durationYears - 1,
      yearlyEffects: scaleMap(action.effects, 0.22),
      yearlyProgress: scaleMap(action.progress, 0.34),
      yearlyLineageEffects: scaleMap(action.lineageEffects, 0.24),
      yearlyCivilizationEffects: scaleMap(action.civilizationEffects, 0.24),
      yearlyNicheBonus: roundTo((action.nicheBonus ?? 0) * 0.28, 1),
      effectBundle: action.effectBundle ?? null,
    };
  });
}

function interventionStrength(intervention, yearOffset) {
  if (yearOffset < 1 || yearOffset > intervention.durationYears) {
    return 0;
  }

  const ratio = yearOffset / intervention.durationYears;
  if (ratio <= 0.18) {
    return roundTo(0.55 + ratio * 2, 2);
  }
  if (ratio >= 0.84) {
    return roundTo(Math.max(0.28, 1 - (ratio - 0.84) * 3.8), 2);
  }
  return 1;
}

function buildNaturalDrift(environment, trackers, rand, driftMitigation = null) {
  const instabilityFactor = (trackers?.instability ?? 0) / 10;
  const effects = {
    temperatureC: roundTo((rand() - 0.5) * (2.8 + instabilityFactor * 2.4), 1),
    water: roundTo((rand() - 0.5) * (0.6 + instabilityFactor * 0.6), 1),
    atmosphere: roundTo((rand() - 0.5) * (0.5 + instabilityFactor * 0.5), 1),
    geology: roundTo((rand() - 0.5) * (0.7 + instabilityFactor * 0.8), 1),
    magneticField: roundTo((rand() - 0.5) * (0.4 + instabilityFactor * 0.4), 1),
    lifePotential: roundTo((rand() - 0.5) * (0.5 + instabilityFactor * 0.5), 1),
  };
  const mitigatedEffects = Object.fromEntries(
    Object.entries(effects).map(([key, value]) => [key, roundTo(value * (1 - (driftMitigation?.[key] ?? 0)), 1)]),
  );

  return {
    effects: mitigatedEffects,
    log: buildTerminalEntry({
      year: 0,
      tone: "neutral",
      title: "自然漂移",
      detail: describeTopEnvironmentShifts(mitigatedEffects),
    }),
  };
}

function describeInterventionWindow(intervention, yearOffset) {
  if (yearOffset < intervention.startOffsetYears) {
    return `${intervention.title} · 第 ${intervention.startOffsetYears} 年启动`;
  }
  if (yearOffset > intervention.endOffsetYears) {
    return `${intervention.title} · 已结束`;
  }

  return `${intervention.title} · 生效中 ${yearOffset}/${intervention.startOffsetYears}-${intervention.endOffsetYears}`;
}

function buildEventPool({ environment, civilization, worldModel, stageIndex }) {
  const activeCount = worldModel.lineages.activeCount ?? 0;
  const instability = worldModel.lineages.foodWeb?.imbalanceScore ?? 0;
  const pool = [...buildEnvironmentStatusEvents(environment)];

  if ((environment.magneticField ?? 0) <= 4.8 || (environment.atmosphere ?? 0) <= 4.5) {
    pool.push({
      weight: 1.2 + Math.max(0, 5 - (environment.magneticField ?? 0)) * 0.4,
      tone: "warning",
      tags: ["radiation", "atmosphere"],
      title: "恒星耀斑",
      detail: "高能粒子流扫过轨道，磁层与大气同时受压。",
      effects: { magneticField: -0.5, atmosphere: -0.3, lifePotential: -0.3 },
      instabilityDelta: 0.8,
    });
  }

  if ((environment.water ?? 0) <= 4.2 || stageIndex === 0) {
    pool.push({
      weight: 1 + Math.max(0, 4.6 - (environment.water ?? 0)) * 0.4,
      tone: "positive",
      tags: ["hydration", "ocean"],
      title: "彗核掠海",
      detail: "富冰天体切入轨道，给水圈与矿物循环带来补给。",
      effects: { water: 0.8, geology: 0.4, temperatureC: -2.8 },
      progress: { terraform: 0.6 },
      instabilityDelta: 0.3,
    });
  }

  if ((environment.geology ?? 0) >= 5.6) {
    pool.push({
      weight: 1.3 + ((environment.geology ?? 0) - 5.6) * 0.4,
      tone: "warning",
      tags: ["volcanic", "geology"],
      title: "地幔翻潮",
      detail: "深层热流重新布线，火山和板块链条一起被唤醒。",
      effects: { geology: 0.6, temperatureC: 3.8, atmosphere: 0.2, lifePotential: -0.4 },
      instabilityDelta: 0.7,
    });
  }

  if ((environment.water ?? 0) >= 5.2 && (environment.lifePotential ?? 0) >= 4.2) {
    pool.push({
      weight: 1.1 + ((environment.lifePotential ?? 0) - 4.2) * 0.3,
      tone: "positive",
      tags: ["biosphere", "ocean"],
      title: "营养潮汐",
      detail: "海盆与潮岸出现高密度营养翻涌，底层生命迅速增殖。",
      effects: { lifePotential: 0.8, atmosphere: 0.2 },
      progress: { microbes: 0.8, ecosystems: 0.4 },
      lineageEffects: { vitality: 0.4, complexity: 0.2 },
      momentumDelta: 0.5,
    });
  }

  if (activeCount >= 6) {
    pool.push({
      weight: 0.9 + activeCount * 0.08,
      tone: "warning",
      tags: ["predation", "biosphere"],
      title: "捕食浪潮",
      detail: "多个谱系同时跨入高消耗生态位，食物链开始拉扯失衡。",
      effects: { lifePotential: -0.4, water: -0.2 },
      lineageEffects: { vitality: -0.2, resilience: -0.1 },
      instabilityDelta: 0.6 + instability * 0.6,
    });
  }

  if (activeCount >= 4) {
    pool.push({
      weight: 1 + activeCount * 0.05,
      tone: "positive",
      tags: ["evolution", "biosphere"],
      title: "突变富集",
      detail: "多条谱系在边缘环境里同时找到新适应路径。",
      effects: { lifePotential: 0.3 },
      progress: { microbes: 0.4, ecosystems: 0.3, intelligence: stageIndex >= 3 ? 0.2 : 0 },
      lineageEffects: { complexity: 0.2, cognition: stageIndex >= 3 ? 0.2 : 0, resilience: 0.2 },
      momentumDelta: 0.4,
      instabilityDelta: 0.2,
    });
  }

  if ((civilization.cohesion ?? 0) >= 1.6 || stageIndex >= 3) {
    pool.push({
      weight: 0.8 + (civilization.cohesion ?? 0) * 0.14,
      tone: "warning",
      tags: ["plague", "civilization"],
      title: "病原迁跃",
      detail: "更复杂的接触网络带来了系统性病原爆发。",
      effects: { lifePotential: -0.5, atmosphere: -0.1 },
      civilizationEffects: { cohesion: -0.4, industry: -0.2 },
      instabilityDelta: 0.8,
    });
  }

  if ((civilization.science ?? 0) >= 2.8 || stageIndex >= 4) {
    pool.push({
      weight: 0.9 + (civilization.science ?? 0) * 0.16,
      tone: "positive",
      tags: ["orbit", "science"],
      title: "轨道窗口",
      detail: "引力与轨道条件短暂配平，给航天与深空观测打开通道。",
      effects: { magneticField: 0.2 },
      progress: { civilization: 0.5, interstellar: 0.6 },
      civilizationEffects: { science: 0.4, astral: 0.6, industry: 0.2 },
      momentumDelta: 0.5,
    });
  }

  if ((civilization.industry ?? 0) >= 3.2) {
    pool.push({
      weight: 0.7 + (civilization.industry ?? 0) * 0.16,
      tone: "warning",
      tags: ["industry", "atmosphere"],
      title: "工业外泄",
      detail: "粗暴扩张的工业链开始反过来侵蚀母星环境。",
      effects: { atmosphere: -0.4, water: -0.3, lifePotential: -0.4, temperatureC: 1.8 },
      civilizationEffects: { industry: -0.2, cohesion: -0.2 },
      instabilityDelta: 0.9,
    });
  }

  if ((civilization.science ?? 0) >= 4.8) {
    pool.push({
      weight: 0.8 + (civilization.science ?? 0) * 0.18,
      tone: "positive",
      tags: ["science", "evolution"],
      title: "理论跃迁",
      detail: "基础理论出现跨代突破，文明开始重新组织技术树。",
      progress: { intelligence: 0.3, civilization: 0.5, interstellar: 0.5 },
      civilizationEffects: { science: 0.8, cohesion: 0.2, astral: 0.3 },
      momentumDelta: 0.6,
    });
  }

  return pool;
}

function pickWeightedSimulationEvent(pool, rand) {
  if (!pool.length) {
    return null;
  }

  const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
  let cursor = rand() * totalWeight;
  for (const entry of pool) {
    cursor -= entry.weight;
    if (cursor <= 0) {
      return entry;
    }
  }

  return pool[pool.length - 1] ?? null;
}

function pickSimulationEvent(context, rand) {
  const biasChanceDelta = (context.eventBiases ?? []).reduce((sum, entry) => sum + (entry.chanceDelta ?? 0), 0);
  const pool = buildEventPool(context)
    .map((entry) => {
      const weightBias = (context.eventBiases ?? []).reduce((sum, bias) => {
        const toneMatch = !bias.tone || bias.tone === entry.tone;
        const tagMatch = !bias.tags?.length || bias.tags.some((tag) => entry.tags?.includes(tag));
        return sum + (toneMatch && tagMatch ? (bias.weightDelta ?? 0) : 0);
      }, 0);
      return {
        ...entry,
        weight: Math.max(0.08, roundTo((entry.weight ?? 0) + weightBias, 2)),
      };
    })
    .filter((entry) => entry.weight > 0);
  const poolChanceBias = pool.reduce((sum, entry) => sum + (entry.chanceBias ?? 0), 0);
  const baseChance = clamp(
    0.28 + (context.trackers?.instability ?? 0) * 0.045 + context.activeInterventions.length * 0.06 + biasChanceDelta + poolChanceBias,
    0.16,
    0.96,
  );
  if (!pool.length) {
    return null;
  }
  if (rand() > baseChance) {
    return null;
  }
  return pickWeightedSimulationEvent(pool, rand);
}

function combineEventEffects(events = []) {
  return {
    effects: mergeNumberMaps(ENVIRONMENT_KEYS, ...events.map((event) => event.effects)),
    progress: STAGES.reduce((result, stage) => {
      result[stage.track] = roundTo(events.reduce((sum, event) => sum + (event.progress?.[stage.track] ?? 0), 0), 1);
      return result;
    }, {}),
    lineageEffects: mergeStatMaps(...events.map((event) => event.lineageEffects)),
    civilizationEffects: mergeCivilizationMaps(...events.map((event) => event.civilizationEffects)),
    momentumDelta: roundTo(events.reduce((sum, event) => sum + (event.momentumDelta ?? 0), 0), 1),
    instabilityDelta: roundTo(events.reduce((sum, event) => sum + (event.instabilityDelta ?? 0), 0), 1),
  };
}

function buildYearSummaryEntry({ simulatedYears, activeInterventions, queuedInterventions, interventionInfluence, drift, event, advancedTo }) {
  const activeText = activeInterventions.length
    ? `生效：${activeInterventions.map((entry) => entry.title).join(" / ")}`
    : queuedInterventions.length
      ? `待启动：${queuedInterventions.map((entry) => `${entry.title}@${entry.startOffsetYears}年`).join(" / ")}`
      : "自然演化";
  const triggerText = interventionInfluence.triggeredNotes.length ? `；触发 ${interventionInfluence.triggeredNotes.join(" / ")}` : "";
  const eventText = event ? `；事件 ${event.title}${event.causeText ? `，触发因子：${event.causeText}` : ""}` : "";
  const stageText = advancedTo ? `；跃迁至${advancedTo.label}` : "";
  const driftText = `；环境 ${describeTopEnvironmentShifts(mergeNumberMaps(ENVIRONMENT_KEYS, interventionInfluence.effects, drift.effects))}`;

  return buildTerminalEntry({
    year: simulatedYears,
    tone: event?.tone ?? (advancedTo ? "positive" : "neutral"),
    title: event?.title ?? (advancedTo ? `进入${advancedTo.label}` : "年度推演"),
    detail: `${activeText}${triggerText}${eventText}${stageText}${driftText}`,
  });
}

function summarizeInterventionEffects(activeInterventions, yearOffset, context = {}) {
  const evaluations = activeInterventions.map((intervention) => {
    const localYearOffset = yearOffset - intervention.startOffsetYears + 1;
    const strength = interventionStrength(intervention, localYearOffset);
    return evaluateInterventionBundle(intervention.effectBundle, {
      ...context,
      yearOffset: localYearOffset,
      durationYears: intervention.durationYears,
      baseStrength: strength,
    });
  });

  return {
    effects: mergeNumberMaps(ENVIRONMENT_KEYS, ...evaluations.map((entry) => entry.effects)),
    progress: STAGES.reduce((result, stage) => {
      result[stage.track] = roundTo(evaluations.reduce((sum, entry) => sum + (entry.progress?.[stage.track] ?? 0), 0), 1);
      return result;
    }, {}),
    lineageEffects: mergeStatMaps(...evaluations.map((entry) => entry.lineageEffects)),
    civilizationEffects: mergeCivilizationMaps(...evaluations.map((entry) => entry.civilizationEffects)),
    trackerEffects: mergeNumberMaps(["momentum", "instability"], ...evaluations.map((entry) => entry.trackerEffects)),
    nicheBonus: roundTo(evaluations.reduce((sum, entry) => sum + (entry.nicheBonus ?? 0), 0), 1),
    driftMitigation: mergeNumberMaps(ENVIRONMENT_KEYS, ...evaluations.map((entry) => entry.driftMitigation)),
    eventBiases: evaluations.flatMap((entry) => entry.eventBiases ?? []),
    triggeredNotes: [...new Set(evaluations.flatMap((entry) => entry.triggeredNotes ?? []))].slice(0, 3),
  };
}

function buildSimulationAction(selectedActions, activeInterventions, interventionInfluence, events, year) {
  const eventSummary = combineEventEffects(events ?? []);
  return {
    id: `simulation:${year}`,
    title: activeInterventions.length ? activeInterventions.map((entry) => entry.title).join(" / ") : "自然推演",
    effects: mergeNumberMaps(ENVIRONMENT_KEYS, interventionInfluence.effects, eventSummary.effects),
    progress: STAGES.reduce((result, stage) => {
      result[stage.track] = roundTo((interventionInfluence.progress?.[stage.track] ?? 0) + (eventSummary.progress?.[stage.track] ?? 0), 1);
      return result;
    }, {}),
    lineageEffects: mergeStatMaps(interventionInfluence.lineageEffects, eventSummary.lineageEffects),
    civilizationEffects: mergeCivilizationMaps(interventionInfluence.civilizationEffects, eventSummary.civilizationEffects),
    nicheBonus: roundTo(interventionInfluence.nicheBonus ?? 0, 1),
    focusNicheKey: selectedActions.find((action) => action.focusNicheKey)?.focusNicheKey ?? null,
    focusLineageId: selectedActions.find((action) => action.focusLineageId)?.focusLineageId ?? null,
  };
}

function createSimulationFrameSnapshot(state, simulation, interventions, activeInterventions, simulatedYears, totalYears, statusLabel) {
  const yearOffset = simulatedYears - simulation.startYear;
  return {
    currentStage: state.status === "active" ? getStageByIndex(state.stageIndex) : null,
    turn: state.turn,
    interventionIndex: state.interventionIndex,
    simulatedYears,
    stageIndex: state.stageIndex,
    stageLabel: state.stageLabel,
    progress: state.progress,
    environmentModifiers: state.environmentModifiers,
    adjustedEnvironment: state.adjustedEnvironment,
    lineages: state.lineages,
    civilization: state.civilization,
    progressionState: state.progressionState,
    progressionView: state.progressionView,
    economy: state.economy,
    worldModel: state.worldModel,
    trackers: state.trackers,
    turnFeedback: state.turnFeedback,
    timeline: state.timeline,
    telemetry: state.telemetry,
    historyEntries: state.historyEntries,
    historyTags: state.historyTags,
    objectiveLabel: state.objectiveLabel,
    objectiveTooltip: state.objectiveTooltip,
    lastOutcome: state.lastOutcome,
    actions: state.actions,
    parameterGuides: state.parameterGuides,
    generatorSpaceLabel: `时间推演 · ${formatSimulationYearLabel(simulatedYears)} · ${statusLabel}`,
    resultContext: state.resultContext,
    status: state.status,
    outcome: state.outcome,
    resultTitle: state.resultTitle,
    resultDescription: state.resultDescription,
    phase: "simulating",
    simulation: {
      ...simulation,
      currentYearLabel: formatSimulationYearLabel(simulatedYears),
      activeInterventionLabels: interventions.map((entry) => describeInterventionWindow(entry, yearOffset)),
      progressLabel: `${simulatedYears - simulation.startYear + 1} / ${totalYears} 年`,
    },
  };
}

function buildSimulationSequence(system, gameplayState, selectedActions) {
  const targetPlanet = system.planets[gameplayState.targetPlanetIndex];
  const interventions = createInterventionProfiles(selectedActions);
  const totalYears = clamp(Math.max(DEFAULT_SIMULATION_YEARS, ...interventions.map((entry) => entry.durationYears), 14), 14, 40);
  const rand = createPRNG(`${system.inputSeed}:simulation:${gameplayState.interventionIndex}:${selectedActions.map((action) => action.id).join("|")}`);
  const totalCost = selectedActions.reduce((sum, action) => sum + (action.starEnergyCost ?? 0), 0);
  const unlockedNodeIds = selectedActions.map((action) => action.unlockNodeId).filter(Boolean);
  const progressionState = unlockedNodeIds.reduce((state, nodeId) => unlockProgressionNode(state, nodeId), gameplayState.progressionState);
  const economy = spendStarEnergy(gameplayState.economy, totalCost);
  const lockedActionIds = (gameplayState.shopState?.lockedActionIds ?? []).filter((actionId) => !selectedActions.some((action) => action.id === actionId));
  const shopState = resetShopRefreshState(gameplayState.shopState, lockedActionIds);
  const initialTerminalLog = [
    buildTerminalEntry({
      year: gameplayState.simulatedYears,
      tone: "positive",
      title: "推演启动",
      detail: `${selectedActions.length} 项干预进入执行窗口：${interventions.map((entry) => `${entry.title}[${entry.startOffsetYears}-${entry.endOffsetYears}年]`).join(" / ")}。已消耗 ${totalCost} 星能${unlockedNodeIds.length ? `；点亮 ${unlockedNodeIds.map((nodeId) => describeUnlockNode(nodeId)).join(" / ")}` : ""}。`,
    }),
  ];

  let workingState = {
    ...gameplayState,
    economy,
    shopState,
    progressionState,
    progressionView: buildProgressionViewModel(progressionState, gameplayState.civilization, gameplayState.stageIndex),
    phase: "simulating",
  };
  const frames = [];
  let lastEventTitle = null;
  const simulationSeed = {
    selectedActionTitles: selectedActions.map((action) => action.title),
    startYear: gameplayState.simulatedYears,
    totalYears,
    cursor: 0,
    visibleLogs: initialTerminalLog,
    currentYearLabel: formatSimulationYearLabel(gameplayState.simulatedYears),
    activeInterventionLabels: interventions.map((entry) => `${entry.title} · 第 ${entry.startOffsetYears}-${entry.endOffsetYears} 年`),
    progressLabel: `0 / ${totalYears} 年`,
  };

  for (let yearOffset = 1; yearOffset <= totalYears && workingState.status === "active"; yearOffset += 1) {
    const simulatedYears = gameplayState.simulatedYears + yearOffset;
    const previousState = workingState;
    const activeInterventions = interventions.filter((entry) => yearOffset >= entry.startOffsetYears && yearOffset <= entry.endOffsetYears);
    const interventionInfluence = summarizeInterventionEffects(activeInterventions, yearOffset, {
      environment: previousState.adjustedEnvironment,
      stageIndex: previousState.stageIndex,
      worldModel: previousState.worldModel,
      civilization: previousState.civilization,
      trackers: previousState.trackers,
      guideSet: getGuideSet(),
    });
    const drift = buildNaturalDrift(previousState.adjustedEnvironment, previousState.trackers, rand, interventionInfluence.driftMitigation);
    const syntheticPreAction = buildSimulationAction(selectedActions, activeInterventions, interventionInfluence, [], simulatedYears);
    const progressBeforeFeedback = applyProgressChanges(previousState.progress, syntheticPreAction.progress);
    const preFeedbackEnvironmentState = applyEnvironmentDelta(
      targetPlanet.environment,
      previousState.adjustedEnvironment,
      mergeNumberMaps(ENVIRONMENT_KEYS, interventionInfluence.effects, drift.effects),
    );
    const environmentModifiersBeforeFeedback = preFeedbackEnvironmentState.environmentModifiers;
    const adjustedEnvironmentBeforeFeedback = preFeedbackEnvironmentState.adjustedEnvironment;
    const projectedStageData = advanceStageIndex(progressBeforeFeedback, previousState.stageIndex, simulatedYears);
    const projectedStage = getStageByIndex(projectedStageData.stageIndex);
    const provisionalWorldModelBeforeEvent = buildWorldModel({
      environment: adjustedEnvironmentBeforeFeedback,
      lineages: previousState.lineages,
      civilization: previousState.civilization,
      historyEntries: previousState.historyEntries,
      historyTags: previousState.historyTags,
      stageIndex: projectedStageData.stageIndex,
      simulatedYears,
      progressionState: previousState.progressionState,
    });
    let event = pickSimulationEvent(
      {
        environment: adjustedEnvironmentBeforeFeedback,
        civilization: previousState.civilization,
        worldModel: provisionalWorldModelBeforeEvent,
        stageIndex: projectedStageData.stageIndex,
        trackers: previousState.trackers,
        activeInterventions,
        eventBiases: interventionInfluence.eventBiases,
      },
      rand,
    );
    if (event?.title && event.title === lastEventTitle) {
      event = rand() > 0.55 ? null : event;
    }
    lastEventTitle = event?.title ?? null;
    const eventSummary = combineEventEffects(event ? [event] : []);
    const immediateEffects = mergeNumberMaps(ENVIRONMENT_KEYS, interventionInfluence.effects, drift.effects, eventSummary.effects);
    const progressBeforeFeedbackWithEvent = applyProgressChanges(progressBeforeFeedback, eventSummary.progress);
    const environmentAfterEventState = applyEnvironmentDelta(targetPlanet.environment, previousState.adjustedEnvironment, immediateEffects);
    const environmentModifiersAfterEvent = environmentAfterEventState.environmentModifiers;
    const adjustedEnvironmentAfterEvent = environmentAfterEventState.adjustedEnvironment;
    const interimWorldModel = buildWorldModel({
      environment: adjustedEnvironmentAfterEvent,
      lineages: previousState.lineages,
      civilization: previousState.civilization,
      historyEntries: previousState.historyEntries,
      historyTags: previousState.historyTags,
      stageIndex: projectedStageData.stageIndex,
      simulatedYears,
      progressionState: previousState.progressionState,
    });
    const feedbackTurn = resolveFeedbackLoop({
      previousTrackers: previousState.trackers,
      environment: adjustedEnvironmentAfterEvent,
      worldModel: interimWorldModel,
      strategyMomentumDelta: eventSummary.momentumDelta + (interventionInfluence.trackerEffects?.momentum ?? 0),
      strategyInstabilityDelta: eventSummary.instabilityDelta + (interventionInfluence.trackerEffects?.instability ?? 0),
      currentStage: projectedStage,
    });
    const allEffects = mergeNumberMaps(ENVIRONMENT_KEYS, immediateEffects, feedbackTurn.effects);
    const resolvedEnvironmentState = applyEnvironmentDelta(targetPlanet.environment, previousState.adjustedEnvironment, allEffects);
    const environmentModifiers = resolvedEnvironmentState.environmentModifiers;
    const adjustedEnvironment = resolvedEnvironmentState.adjustedEnvironment;
    const ecosystem = deriveEcosystemState(adjustedEnvironment);
    const seededLineages =
      previousState.lineages.length || simulatedYears < PLANET_SHAPING_YEARS
        ? previousState.lineages
        : createInitialLineages(`${system.inputSeed}:${targetPlanet.name}:sprouts`, ecosystem, {
            environment: adjustedEnvironment,
            system,
            planet: targetPlanet,
            turn: simulatedYears,
            stageLabel: projectedStage.label,
          });
    const ignitedLineages = igniteInitialSproutLineages(seededLineages, {
      stageIndex: projectedStageData.stageIndex,
      ecosystem,
    });
    const simulationAction = buildSimulationAction(selectedActions, activeInterventions, interventionInfluence, event ? [event] : [], simulatedYears);
    const lineages = advanceLineages(ignitedLineages, {
      stageIndex: projectedStageData.stageIndex,
      action: simulationAction,
      ecosystem,
      environment: adjustedEnvironment,
      turn: simulatedYears,
      stageLabel: projectedStage.label,
    });
    const civilization = advanceCivilization(previousState.civilization, {
      stageIndex: projectedStageData.stageIndex,
      action: simulationAction,
      lineages,
      environment: adjustedEnvironment,
      ecosystem,
      progressionBonuses: getProgressionPassives(previousState.progressionState),
    });
    const provisionalWorldModel = buildWorldModel({
      environment: adjustedEnvironment,
      lineages,
      civilization,
      historyEntries: previousState.historyEntries,
      historyTags: previousState.historyTags,
      stageIndex: projectedStageData.stageIndex,
      simulatedYears,
      progressionState: previousState.progressionState,
    });
    const emergentProgress = deriveEmergentProgress({
      lineages,
      civilization,
      worldModel: provisionalWorldModel,
      trackers: feedbackTurn.nextTrackers,
    });
    const progress = capProgressByWorldState(
      applyProgressChanges(progressBeforeFeedbackWithEvent, feedbackTurn.progress, emergentProgress),
      lineages,
      civilization,
    );
    const { stageIndex, advancedTo } = advanceStageIndex(progress, projectedStageData.stageIndex, simulatedYears);
    const currentStage = getStageByIndex(stageIndex);
    const ecosystemWorldModel = buildWorldModel({
      environment: adjustedEnvironment,
      lineages,
      civilization,
      historyEntries: previousState.historyEntries,
      historyTags: previousState.historyTags,
      stageIndex,
      simulatedYears,
      progressionState: previousState.progressionState,
    });
    const ending = determineEnding({
      environment: adjustedEnvironment,
      progress,
      stageIndex,
      simulatedYears,
      timeLimitYears: previousState.timeLimitYears,
      worldModel: ecosystemWorldModel,
      civilization,
      trackers: feedbackTurn.nextTrackers,
    });

    const historyEvents = [
      ...(event
        ? [
            {
              tag: `event:${event.title}:${simulatedYears}`,
              entry: createHistoryEntry({
                id: `history:event:${simulatedYears}:${event.title}`,
                turn: simulatedYears,
                era: currentStage.label,
                title: event.title,
                detail: event.detail,
              }),
            },
          ]
        : []),
      ...collectEcosystemMilestones(previousState.worldModel, ecosystemWorldModel, previousState.historyTags, simulatedYears, currentStage.label),
      ...collectLineageMilestones(previousState.lineages, lineages, previousState.historyTags, simulatedYears, currentStage.label),
      ...collectCivilizationMilestones(previousState.civilization, civilization, previousState.historyTags, simulatedYears, currentStage.label),
      ...(advancedTo
        ? [
            {
              tag: `stage:${advancedTo.key}:${simulatedYears}`,
              entry: createHistoryEntry({
                id: `history:stage:${advancedTo.key}:${simulatedYears}`,
                turn: simulatedYears,
                era: advancedTo.label,
                title: `进入${advancedTo.label}`,
                detail: `连续推演中，母星完成了新的长期跃迁门槛。`,
              }),
            },
          ]
        : []),
    ];
    const historyEntries = appendHistoryEntries(previousState.historyEntries, historyEvents.map((entry) => entry.entry), HISTORY_LIMIT);
    const historyTags = mergeHistoryTags(previousState.historyTags, historyEvents.map((entry) => entry.tag));
    const worldModel = buildWorldModel({
      environment: adjustedEnvironment,
      lineages,
      civilization,
      historyEntries,
      historyTags,
      stageIndex,
      simulatedYears,
      progressionState: previousState.progressionState,
    });
    const timeline = appendTimelineEntry(
      previousState.timeline,
      createTimelineEntry({
        turn: simulatedYears,
        stageLabel: worldModel.civilization.statusLabel,
        actionTitle: activeInterventions.length ? activeInterventions.map((entry) => entry.title).join(" / ") : "自然推演",
        environment: adjustedEnvironment,
      }),
      TIMELINE_LIMIT,
    );
    const turnFeedback = [
      ...(event
        ? [
            {
              title: event.title,
              detail: event.detail,
              state: event.tone === "positive" ? "positive" : event.tone === "warning" ? "warning" : "neutral",
            },
          ]
        : []),
      ...feedbackTurn.feedbackEntries,
      ...collectDeclineFeedback(previousState, {
        adjustedEnvironment,
        lineages,
        civilization,
        progress,
      }),
      ...(worldModel.lineages.foodWeb?.alertEntry ? [worldModel.lineages.foodWeb.alertEntry] : []),
    ].slice(-6);

    const status = ending?.status ?? "active";
    const resultTitle = ending?.title ?? "";
    const resultDescription = ending?.description ?? "";
    const statusLabel = ending
      ? ending.title
      : advancedTo
        ? `跃迁至${advancedTo.label}`
        : event
          ? event.title
          : activeInterventions.length
            ? `执行 ${activeInterventions.length} 项干预`
            : "自然演化";

    workingState = {
      ...previousState,
      currentStage: status === "active" ? currentStage : null,
      stageIndex,
      stageLabel: status === "active" ? currentStage.label : resultTitle,
      progress,
      environmentModifiers,
      adjustedEnvironment,
      lineages,
      civilization,
      progressionState: previousState.progressionState,
      progressionView: buildProgressionViewModel(previousState.progressionState, civilization, stageIndex),
      worldModel,
      trackers: feedbackTurn.nextTrackers,
      turnFeedback,
      timeline,
      telemetry: buildTelemetryModel(timeline, worldModel),
      historyEntries,
      historyTags,
      objectiveLabel:
        status === "active"
          ? formatObjective(currentStage, progress, simulatedYears, previousState.timeLimitYears, previousState.interventionIndex)
          : `${resultTitle} · ${resultDescription}`,
      objectiveTooltip: status === "active" ? formatObjectiveTooltip(currentStage, progress) : resultDescription,
      lastOutcome:
        event?.detail ??
        (advancedTo ? `母星在连续推演中跨入${advancedTo.label}。` : `${formatSimulationYearLabel(simulatedYears)} 的主要趋势已经记入终端。`),
      parameterGuides: getParameterGuideEntries(adjustedEnvironment, getGuideSet()),
      status,
      outcome:
        event?.detail ??
        (ending?.description ??
          (advancedTo ? `母星在连续推演中跨入${advancedTo.label}。` : `${formatSimulationYearLabel(simulatedYears)} 的主要趋势已经记入终端。`)),
      resultTitle,
      resultDescription,
      resultContext: ending?.status === "failed" ? (ending.detail ?? ending.description) : worldModel.civilization.milestone,
      simulatedYears,
      phase: "simulating",
    };

    const frameLogs = [
      buildYearSummaryEntry({
        simulatedYears,
        activeInterventions,
        queuedInterventions: interventions.filter((entry) => yearOffset < entry.startOffsetYears),
        interventionInfluence,
        drift,
        event,
        advancedTo,
      }),
    ];

    frames.push({
      logs: frameLogs,
      snapshot: createSimulationFrameSnapshot(workingState, simulationSeed, interventions, activeInterventions, simulatedYears, totalYears, statusLabel),
    });
  }

  const finalStage = workingState.status === "active" ? getStageByIndex(workingState.stageIndex) : null;
  const starIncome = calculateStarEnergyIncome({
    environment: workingState.adjustedEnvironment,
    worldModel: workingState.worldModel,
    civilization: workingState.civilization,
    stageIndex: workingState.stageIndex,
    trackers: workingState.trackers,
    progressionState: workingState.progressionState,
  });
  const finalEconomy = gainStarEnergy(workingState.economy, starIncome.income, starIncome.label);
  const carriedLockedOffers = getLockedOffers(gameplayState.actions, shopState).filter((action) => !selectedActions.some((selected) => selected.id === action.id));
  const nextActions =
    workingState.status === "active" && finalStage
      ? buildMarketOffers(system, {
          stageIndex: workingState.stageIndex,
          adjustedEnvironment: workingState.adjustedEnvironment,
          lineages: workingState.lineages,
          targetPlanetName: gameplayState.targetPlanetName,
          civilization: workingState.civilization,
          progressionState: workingState.progressionState,
          economy: finalEconomy,
          worldModel: workingState.worldModel,
        }, `cycle:${gameplayState.interventionIndex + 1}:year:${workingState.simulatedYears}:reroll:0`, carriedLockedOffers)
      : [];

  const finalState = {
    ...workingState,
    currentStage: workingState.status === "active" ? finalStage : null,
    turn: gameplayState.turn + 1,
    interventionIndex: gameplayState.interventionIndex + 1,
    economy: finalEconomy,
    shopState: resetShopRefreshState(shopState, nextActions.filter((action) => carriedLockedOffers.some((locked) => locked.id === action.id)).map((action) => action.id)),
    progressionView: buildProgressionViewModel(workingState.progressionState, workingState.civilization, workingState.stageIndex),
    actions: nextActions,
    preview: null,
    generatorSpaceLabel: getActionMarketLabel(nextActions),
    lastOutcome: `${workingState.lastOutcome} 本轮回收 ${starIncome.income} 星能。`,
    phase: "planning",
    simulation: null,
  };

  return {
    initialState: workingState,
    initialTerminalLog,
    frames,
    finalState,
    totalYears,
    selectedActionTitles: selectedActions.map((action) => action.title),
    startYear: gameplayState.simulatedYears,
  };
}

export async function applyGameplayAction(system, gameplayState, actionIds) {
  if (!gameplayState || gameplayState.status !== "active" || gameplayState.phase === "simulating") {
    return gameplayState;
  }

  const normalizedIds = (Array.isArray(actionIds) ? actionIds : [actionIds]).filter(Boolean).slice(0, MAX_SELECTED_ACTIONS);
  const selectedActions = gameplayState.actions.filter((action) => normalizedIds.includes(action.id));
  if (!selectedActions.length) {
    return gameplayState;
  }
  const totalCost = selectedActions.reduce((sum, action) => sum + (action.starEnergyCost ?? 0), 0);
  if (!canAffordStarCost(gameplayState.economy, totalCost)) {
    return {
      ...gameplayState,
      lastOutcome: `星能不足。当前只有 ${gameplayState.economy.starEnergy} 点，执行 ${selectedActions.map((action) => action.title).join(" / ")} 需要 ${totalCost} 点。`,
    };
  }

  const simulationSequence = buildSimulationSequence(system, gameplayState, selectedActions);
  return {
    ...gameplayState,
    ...simulationSequence.initialState,
    phase: "simulating",
    simulation: {
      ...simulationSequence,
      cursor: 0,
      visibleLogs: simulationSequence.initialTerminalLog,
      currentYearLabel: formatSimulationYearLabel(gameplayState.simulatedYears),
      activeInterventionLabels: selectedActions.map((action) => action.title),
      progressLabel: `0 / ${simulationSequence.totalYears} 年`,
    },
    generatorSpaceLabel: `时间推演 · 消耗 ${totalCost} 星能`,
    lastOutcome: `${selectedActions.map((action) => action.title).join(" / ")} 已购入并载入推演队列。`,
  };
}

export function refreshGameplayMarket(system, gameplayState) {
  if (!system || !gameplayState || gameplayState.phase === "simulating" || gameplayState.status !== "active") {
    return gameplayState;
  }
  if (!canRefreshMarket(gameplayState.economy, gameplayState.shopState)) {
    return {
      ...gameplayState,
      lastOutcome: `星能不足。当前只有 ${gameplayState.economy.starEnergy} 点，刷新商店需要 ${gameplayState.shopState?.refreshCost ?? 2} 点。`,
    };
  }

  const nextShopState = advanceShopRefreshState(gameplayState.shopState);
  const nextEconomy = spendStarEnergy(gameplayState.economy, gameplayState.shopState?.refreshCost ?? 2);
  const lockedOffers = getLockedOffers(gameplayState.actions, gameplayState.shopState);
  const actions = buildMarketOffers(system, gameplayState, `reroll:${gameplayState.interventionIndex}:${nextShopState.rerollCount}`, lockedOffers);

  return {
    ...gameplayState,
    actions,
    economy: nextEconomy,
    shopState: {
      ...nextShopState,
      lockedActionIds: actions.filter((action) => lockedOffers.some((locked) => locked.id === action.id)).map((action) => action.id),
    },
    generatorSpaceLabel: getActionMarketLabel(actions),
    lastOutcome: `商店已刷新，消耗 ${gameplayState.shopState?.refreshCost ?? 2} 星能。${lockedOffers.length ? ` 已保留 ${lockedOffers.length} 个锁定项目。` : ""}`,
  };
}

export function toggleGameplayActionLock(gameplayState, actionId) {
  if (!gameplayState || gameplayState.phase === "simulating" || gameplayState.status !== "active") {
    return gameplayState;
  }

  const nextShopState = toggleActionMarketLock(gameplayState.shopState, actionId, gameplayState.actions);
  return {
    ...gameplayState,
    shopState: nextShopState,
    lastOutcome: (nextShopState.lockedActionIds ?? []).includes(actionId)
      ? "项目已锁定，下轮补货时会尽量保留。"
      : "项目已解除锁定。",
  };
}

export function advanceGameplaySimulation(gameplayState) {
  if (!gameplayState?.simulation || gameplayState.phase !== "simulating") {
    return gameplayState;
  }

  const { simulation } = gameplayState;
  const frame = simulation.frames[simulation.cursor];
  if (!frame) {
    return {
      ...simulation.finalState,
      simulation: null,
      phase: "planning",
    };
  }

  const visibleLogs = [...(simulation.visibleLogs ?? []), ...frame.logs].slice(-TERMINAL_LOG_LIMIT);
  const nextCursor = simulation.cursor + 1;
  const isLastFrame = nextCursor >= simulation.frames.length;

  if (isLastFrame) {
    return {
      ...simulation.finalState,
      simulation: null,
      phase: "planning",
      lastOutcome: simulation.finalState.lastOutcome,
    };
  }

  return {
    ...gameplayState,
    ...frame.snapshot,
    simulation: {
      ...simulation,
      cursor: nextCursor,
      visibleLogs,
      currentYearLabel: frame.snapshot.simulation.currentYearLabel,
      activeInterventionLabels: frame.snapshot.simulation.activeInterventionLabels,
      progressLabel: frame.snapshot.simulation.progressLabel,
    },
    phase: "simulating",
  };
}

export function createGameplayPlanetSnapshot(system, planet, gameplayState) {
  if (!system || !planet) {
    return planet;
  }

  return deriveGameplayPlanetProfile(system.inputSeed, planet, gameplayState);
}
