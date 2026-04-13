import { roundTo } from "../../core/math.js";
import { PROGRESS_LABELS } from "./constants.js";
import { PARAMETER_GUIDES, getGuideStatus, getParameterGuide } from "./parameterGuides.js";

const ENVIRONMENT_KEYS = ["temperatureC", "water", "atmosphere", "geology", "magneticField", "lifePotential"];
const LINEAGE_KEYS = ["vitality", "complexity", "cognition", "technology", "resilience"];
const CIVILIZATION_KEYS = ["cohesion", "science", "industry", "astral"];

const ENVIRONMENT_LABELS = {
  temperatureC: "温度",
  water: "水量",
  atmosphere: "大气",
  geology: "地质",
  magneticField: "磁场",
  lifePotential: "生机",
};

const LINEAGE_LABELS = {
  vitality: "活性",
  complexity: "分化",
  cognition: "认知",
  technology: "技术",
  resilience: "抗压",
};

const CIVILIZATION_LABELS = {
  cohesion: "凝聚",
  science: "科研",
  industry: "工业",
  astral: "远航",
};

const EVENT_TAGS_BY_PARAMETER = {
  temperatureC: ["climate", "heat", "cold", "volcanic"],
  water: ["hydration", "ocean", "drought", "biosphere"],
  atmosphere: ["atmosphere", "radiation", "climate", "plague"],
  geology: ["volcanic", "geology", "climate"],
  magneticField: ["radiation", "orbit", "atmosphere"],
  lifePotential: ["biosphere", "predation", "evolution", "plague"],
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function uniqueList(values = [], limit = 4) {
  return [...new Set(values.filter(Boolean))].slice(0, limit);
}

function createEmptyEnvironmentMap() {
  return ENVIRONMENT_KEYS.reduce((result, key) => ({ ...result, [key]: 0 }), {});
}

function createEmptyLineageMap() {
  return LINEAGE_KEYS.reduce((result, key) => ({ ...result, [key]: 0 }), {});
}

function createEmptyCivilizationMap() {
  return CIVILIZATION_KEYS.reduce((result, key) => ({ ...result, [key]: 0 }), {});
}

function createEmptyTrackerMap() {
  return { momentum: 0, instability: 0 };
}

function mergeKeys(keys, ...maps) {
  return keys.reduce((result, key) => {
    result[key] = roundTo(maps.reduce((sum, map) => sum + (map?.[key] ?? 0), 0), 1);
    return result;
  }, {});
}

function mergeEnvironmentMaps(...maps) {
  return mergeKeys(ENVIRONMENT_KEYS, ...maps);
}

function mergeLineageMaps(...maps) {
  return mergeKeys(LINEAGE_KEYS, ...maps);
}

function mergeCivilizationMaps(...maps) {
  return mergeKeys(CIVILIZATION_KEYS, ...maps);
}

function mergeTrackerMaps(...maps) {
  return {
    momentum: roundTo(maps.reduce((sum, map) => sum + (map?.momentum ?? 0), 0), 1),
    instability: roundTo(maps.reduce((sum, map) => sum + (map?.instability ?? 0), 0), 1),
  };
}

function scaleMap(map, factor = 1) {
  return Object.fromEntries(
    Object.entries(map ?? {}).map(([key, value]) => [key, roundTo((value ?? 0) * factor, 1)]),
  );
}

function pickPositiveMap(map, preferredKeys = []) {
  const preferred = preferredKeys.reduce((result, key) => {
    const value = map?.[key] ?? 0;
    if (value > 0) {
      result[key] = value;
    }
    return result;
  }, {});

  if (Object.keys(preferred).length) {
    return preferred;
  }

  return Object.entries(map ?? {}).reduce((result, [key, value]) => {
    if (value > 0) {
      result[key] = value;
    }
    return result;
  }, {});
}

function pickNegativeMap(map, preferredKeys = []) {
  const preferred = preferredKeys.reduce((result, key) => {
    const value = map?.[key] ?? 0;
    if (value < 0) {
      result[key] = value;
    }
    return result;
  }, {});

  if (Object.keys(preferred).length) {
    return preferred;
  }

  return Object.entries(map ?? {}).reduce((result, [key, value]) => {
    if (value < 0) {
      result[key] = value;
    }
    return result;
  }, {});
}

function firstPositiveKey(map, preferredKeysOrFallback = null) {
  if (Array.isArray(preferredKeysOrFallback)) {
    const preferred = preferredKeysOrFallback.find((key) => (map?.[key] ?? 0) > 0);
    if (preferred) {
      return preferred;
    }
  }
  return Object.entries(map ?? {}).find(([, value]) => value > 0)?.[0] ?? (Array.isArray(preferredKeysOrFallback) ? null : preferredKeysOrFallback);
}

function firstNegativeKey(map, preferredKeysOrFallback = null) {
  if (Array.isArray(preferredKeysOrFallback)) {
    const preferred = preferredKeysOrFallback.find((key) => (map?.[key] ?? 0) < 0);
    if (preferred) {
      return preferred;
    }
  }
  return Object.entries(map ?? {}).find(([, value]) => value < 0)?.[0] ?? (Array.isArray(preferredKeysOrFallback) ? null : preferredKeysOrFallback);
}

function curveForVariants({ intent, method, scale, risk }) {
  if (method.key === "pulse") {
    return "pulse";
  }
  if (method.key === "relay" || scale.key === "reserve") {
    return "delayed";
  }
  if (risk.key === "compounding" || intent.key === "catalyze") {
    return "crescendo";
  }
  if (risk.key === "leveraged" || intent.key === "force") {
    return "frontload";
  }
  return "steady";
}

function curveMultiplier(curve, ratio) {
  if (curve === "frontload") {
    return roundTo(1.34 - ratio * 0.7, 2);
  }
  if (curve === "delayed") {
    return roundTo(0.46 + ratio * 0.92, 2);
  }
  if (curve === "crescendo") {
    return roundTo(0.62 + ratio * 0.88, 2);
  }
  if (curve === "pulse") {
    if (ratio <= 0.18) {
      return 1.2;
    }
    if (ratio <= 0.36) {
      return 1.46;
    }
    if (ratio <= 0.62) {
      return 0.94;
    }
    return 0.54;
  }
  return 1;
}

function durationModifierForVariants({ intent, method, scale, risk }) {
  return (
    (method.key === "relay" ? 6 : 0) +
    (scale.key === "reserve" ? 4 : 0) +
    (risk.key === "compounding" ? 3 : 0) +
    (intent.key === "guide" ? 2 : 0) -
    (intent.key === "force" ? 1 : 0) -
    (method.key === "pulse" ? 3 : 0)
  );
}

function keyLabels(keys = []) {
  return uniqueList(keys.map((key) => ENVIRONMENT_LABELS[key] ?? key), 3).join(" / ");
}

function idealStatusCount(environment, keys, guideSet = PARAMETER_GUIDES) {
  return keys.reduce((count, key) => {
    const guide = getParameterGuide(key, guideSet);
    if (!guide) {
      return count;
    }
    return count + (getGuideStatus(environment?.[key] ?? 0, guide) === "ideal" ? 1 : 0);
  }, 0);
}

function conditionMet(condition, context) {
  if (!condition) {
    return true;
  }

  if (condition.type === "idealCount") {
    return idealStatusCount(context.environment, condition.keys, context.guideSet) >= (condition.minCount ?? 1);
  }

  if (condition.type === "outsideIdeal") {
    const count = (condition.keys ?? []).reduce((result, key) => {
      const guide = getParameterGuide(key, context.guideSet);
      if (!guide) {
        return result;
      }
      return result + (getGuideStatus(context.environment?.[key] ?? 0, guide) === "ideal" ? 0 : 1);
    }, 0);
    return count >= (condition.minCount ?? 1);
  }

  if (condition.type === "stageAtLeast") {
    return (context.stageIndex ?? 0) >= (condition.value ?? 0);
  }

  if (condition.type === "lineageCountAtLeast") {
    return (context.worldModel?.lineages?.activeCount ?? 0) >= (condition.value ?? 0);
  }

  if (condition.type === "civilizationStatAtLeast") {
    return (context.civilization?.[condition.key] ?? 0) >= (condition.value ?? 0);
  }

  if (condition.type === "instabilityAtLeast") {
    return (context.trackers?.instability ?? 0) >= (condition.value ?? 0);
  }

  return false;
}

function describeCondition(condition) {
  if (!condition) {
    return "持续生效";
  }
  if (condition.type === "idealCount") {
    return `${keyLabels(condition.keys)} 至少 ${condition.minCount} 项处于绿色区`;
  }
  if (condition.type === "outsideIdeal") {
    return `${keyLabels(condition.keys)} 仍有失衡`;
  }
  if (condition.type === "stageAtLeast") {
    return `演化至少推进到第 ${condition.value + 1} 阶`;
  }
  if (condition.type === "lineageCountAtLeast") {
    return `现存物种不少于 ${condition.value} 支`;
  }
  if (condition.type === "civilizationStatAtLeast") {
    return `${CIVILIZATION_LABELS[condition.key] ?? condition.key} 不低于 ${condition.value}`;
  }
  if (condition.type === "instabilityAtLeast") {
    return `失衡压力达到 ${condition.value}`;
  }
  return "满足条件时";
}

function summarizeBonusTarget({ effects, progress, lineageEffects, civilizationEffects, nicheBonus }) {
  const parts = [];
  const envKey = firstPositiveKey(effects);
  const progressKey = firstPositiveKey(progress);
  const lineageKey = firstPositiveKey(lineageEffects);
  const civilizationKey = firstPositiveKey(civilizationEffects);

  if (progressKey) {
    parts.push(PROGRESS_LABELS[progressKey] ?? progressKey);
  }
  if (lineageKey) {
    parts.push(`谱系${LINEAGE_LABELS[lineageKey] ?? lineageKey}`);
  }
  if (civilizationKey) {
    parts.push(`文明${CIVILIZATION_LABELS[civilizationKey] ?? civilizationKey}`);
  }
  if (envKey) {
    parts.push(ENVIRONMENT_LABELS[envKey] ?? envKey);
  }
  if (nicheBonus > 0) {
    parts.push("生态位活性");
  }

  return parts.slice(0, 3).join(" / ") || "系统收益";
}

function effectTagLabel(primaryKey, secondaryKey) {
  return uniqueList([
    primaryKey ? `${ENVIRONMENT_LABELS[primaryKey] ?? primaryKey}场` : null,
    secondaryKey ? `${ENVIRONMENT_LABELS[secondaryKey] ?? secondaryKey}链` : null,
  ], 2).join(" · ");
}

function mechanicsForOperation(bundle, params) {
  const {
    issuer,
    operation,
    stageIndex,
    primaryKey,
    secondaryKey,
    costKey,
    risk,
  } = params;
  const positiveEffects = pickPositiveMap(bundle.effects, [primaryKey, secondaryKey, "lifePotential"]);
  const negativeEffects = pickNegativeMap(bundle.effects, [costKey, "lifePotential", secondaryKey]);
  const positiveLineage = pickPositiveMap(bundle.lineageEffects);
  const positiveCivilization = pickPositiveMap(bundle.civilizationEffects);
  const positiveProgress = pickPositiveMap(bundle.progress);
  const parameterTags = uniqueList([
    ...(EVENT_TAGS_BY_PARAMETER[primaryKey] ?? []),
    ...(EVENT_TAGS_BY_PARAMETER[secondaryKey] ?? []),
  ], 4);
  const guardAmount = roundTo(clamp(0.2 + stageIndex * 0.03 + (issuer.pressure === "pressure" ? 0.08 : 0), 0.16, 0.58), 2);
  const stabilityBoost = roundTo(clamp(0.2 + stageIndex * 0.05, 0.2, 0.8), 1);
  const backlashPenalty = mergeEnvironmentMaps(
    Object.keys(negativeEffects).length ? scaleMap(negativeEffects, 0.8) : { [costKey]: -0.6, lifePotential: -0.3 },
  );

  if (["stabilize", "respond", "repair", "ration"].includes(operation.key)) {
    bundle.mechanics.push({
      kind: "driftGuard",
      label: "稳态护幕",
      keys: uniqueList([primaryKey, secondaryKey], 2),
      amount: guardAmount,
      summary: `压低 ${keyLabels([primaryKey, secondaryKey])} 的自然漂移`,
    });
    bundle.mechanics.push({
      kind: "stability",
      label: "失衡缓释",
      trackerEffects: { momentum: 0.2, instability: -stabilityBoost },
      summary: "持续压低失衡压力",
    });
    bundle.mechanics.push({
      kind: "eventBias",
      label: "风险对冲",
      tone: "warning",
      tags: parameterTags,
      weightDelta: -0.34,
      chanceDelta: -0.05,
      summary: "降低相关灾害触发率",
    });
  }

  if (["seed", "bloom", "expand", "uplift", "surge"].includes(operation.key)) {
    bundle.mechanics.push({
      kind: "conditionalBonus",
      label: "平衡共振",
      condition: {
        type: "idealCount",
        keys: uniqueList([primaryKey, secondaryKey, "lifePotential"], 3),
        minCount: operation.key === "surge" ? 2 : 1,
      },
      effects: scaleMap(positiveEffects, 0.45),
      progress: scaleMap(positiveProgress, 0.5),
      lineageEffects: scaleMap(positiveLineage, 0.5),
      civilizationEffects: scaleMap(positiveCivilization, 0.5),
      nicheBonus: roundTo((bundle.nicheBonus ?? 0) * 0.55, 1),
      trackerEffects: { momentum: 0.3, instability: -0.1 },
      summary: `满足条件时追加 ${summarizeBonusTarget({
        effects: positiveEffects,
        progress: positiveProgress,
        lineageEffects: positiveLineage,
        civilizationEffects: positiveCivilization,
        nicheBonus: bundle.nicheBonus,
      })}`,
    });
    bundle.mechanics.push({
      kind: "eventBias",
      label: "顺风窗口",
      tone: "positive",
      tags: uniqueList(["biosphere", "evolution", "science", ...parameterTags], 4),
      weightDelta: 0.22,
      chanceDelta: 0.04,
      summary: "提升正面涌现事件权重",
    });
  }

  if (["adapt", "dormancy"].includes(operation.key)) {
    bundle.mechanics.push({
      kind: "conditionalBonus",
      label: operation.key === "dormancy" ? "休眠保种" : "适应锁定",
      condition: {
        type: "outsideIdeal",
        keys: uniqueList([primaryKey, secondaryKey, "lifePotential"], 3),
        minCount: 1,
      },
      effects: scaleMap(pickPositiveMap(bundle.effects, ["lifePotential", primaryKey]), 0.38),
      lineageEffects: scaleMap(mergeLineageMaps(positiveLineage, { resilience: 0.8 }), 0.55),
      trackerEffects: { momentum: 0.1, instability: -0.2 },
      summary: operation.key === "dormancy" ? "环境恶化时优先保留种群火种" : "环境失衡时自动补强适应能力",
    });
    bundle.mechanics.push({
      kind: "driftGuard",
      label: "生境缓冲",
      keys: uniqueList(["lifePotential", primaryKey], 2),
      amount: roundTo(guardAmount * 0.72, 2),
      summary: "降低生境崩塌速度",
    });
  }

  if (["differentiate", "organize", "launch", "cascade", "extract"].includes(operation.key)) {
    bundle.mechanics.push({
      kind: "eventBias",
      label: "跃迁放大",
      tone: "positive",
      tags: uniqueList([
        "evolution",
        "science",
        "orbit",
        ...(EVENT_TAGS_BY_PARAMETER[primaryKey] ?? []),
      ], 4),
      weightDelta: 0.28,
      chanceDelta: 0.03,
      summary: "提高跃迁与突破事件的出现率",
    });
  }

  if (["extract", "cascade", "launch"].includes(operation.key) || risk.key === "leveraged") {
    bundle.mechanics.push({
      kind: "backlash",
      label: "透支反噬",
      afterRatio: operation.key === "launch" ? 0.64 : 0.56,
      effects: backlashPenalty,
      lineageEffects: { resilience: -0.2 },
      civilizationEffects: operation.key === "launch" ? { industry: -0.2, cohesion: -0.1 } : {},
      trackerEffects: { momentum: -0.1, instability: 0.5 },
      summary: "推演后段会开始吞回环境余量",
    });
  }

  if (risk.key === "compounding") {
    bundle.mechanics.push({
      kind: "conditionalBonus",
      label: "复利扩散",
      condition: {
        type: "stageAtLeast",
        value: Math.max(0, stageIndex - 1),
      },
      effects: scaleMap(positiveEffects, 0.3),
      progress: scaleMap(positiveProgress, 0.35),
      lineageEffects: scaleMap(positiveLineage, 0.35),
      civilizationEffects: scaleMap(positiveCivilization, 0.35),
      trackerEffects: { momentum: 0.2, instability: 0.1 },
      summary: "演化越往后，收益和副作用都会一起放大",
    });
  }
}

function describePositiveHighlights(bundle) {
  const mechanicHighlights = bundle.mechanics
    .filter((entry) => entry.kind !== "backlash")
    .map((entry) => `${entry.label}：${entry.summary}`);

  const extraHighlights = [];
  const progressKey = firstPositiveKey(bundle.progress);
  const lineageKey = firstPositiveKey(bundle.lineageEffects);
  const civilizationKey = firstPositiveKey(bundle.civilizationEffects);

  if (progressKey) {
    extraHighlights.push(`主推进：持续推动${PROGRESS_LABELS[progressKey] ?? progressKey}`);
  }
  if (lineageKey && bundle.focusLineageLabel) {
    extraHighlights.push(`${bundle.focusLineageLabel}：优先提升${LINEAGE_LABELS[lineageKey] ?? lineageKey}`);
  }
  if (civilizationKey) {
    extraHighlights.push(`文明侧：更容易积累${CIVILIZATION_LABELS[civilizationKey] ?? civilizationKey}`);
  }

  return uniqueList([...mechanicHighlights, ...extraHighlights], 5);
}

function describeNegativeHighlights(bundle, costKey) {
  const mechanicHighlights = bundle.mechanics
    .filter((entry) => entry.kind === "backlash")
    .map((entry) => `${entry.label}：${entry.summary}`);

  const negativeKey = firstNegativeKey(bundle.effects, [costKey]);
  if (negativeKey) {
    mechanicHighlights.push(`环境代价：会持续挤占${ENVIRONMENT_LABELS[negativeKey] ?? negativeKey}`);
  }
  if ((bundle.trackerEffects?.instability ?? 0) > 0.1) {
    mechanicHighlights.push("系统代价：会抬高失衡压力");
  }

  return uniqueList(mechanicHighlights, 4);
}

export function compileActionEffectBundle({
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
  nicheBonus = 0,
  focusNicheLabel = null,
  focusLineageLabel = null,
}) {
  const bundle = {
    curve: curveForVariants({ intent, method, scale, risk }),
    durationModifier: durationModifierForVariants({ intent, method, scale, risk }),
    effects: mergeEnvironmentMaps(effects),
    progress: { ...(progress ?? {}) },
    lineageEffects: mergeLineageMaps(lineageEffects),
    civilizationEffects: mergeCivilizationMaps(civilizationEffects),
    trackerEffects: createEmptyTrackerMap(),
    nicheBonus: roundTo(nicheBonus ?? 0, 1),
    mechanics: [],
    focusNicheLabel,
    focusLineageLabel,
  };

  mechanicsForOperation(bundle, {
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
  });

  bundle.effectKeywords = uniqueList([
    effectTagLabel(primaryKey, secondaryKey),
    ...bundle.mechanics.map((entry) => entry.label),
  ], 3);
  bundle.positiveHighlights = describePositiveHighlights(bundle);
  bundle.negativeHighlights = describeNegativeHighlights(bundle, costKey);
  bundle.mechanicSummary = uniqueList(bundle.mechanics.map((entry) => `${entry.label}：${entry.summary}`), 3).join("；");
  bundle.conditionSummary = uniqueList(
    bundle.mechanics
      .filter((entry) => entry.kind === "conditionalBonus")
      .map((entry) => `${entry.label} 在“${describeCondition(entry.condition)}”时触发`),
    2,
  ).join("；");

  return bundle;
}

function scaledBias(entry, multiplier) {
  return {
    ...entry,
    weightDelta: roundTo((entry.weightDelta ?? 0) * multiplier, 2),
    chanceDelta: roundTo((entry.chanceDelta ?? 0) * multiplier, 2),
  };
}

export function evaluateInterventionBundle(bundle, context) {
  if (!bundle) {
    return {
      effects: createEmptyEnvironmentMap(),
      progress: {},
      lineageEffects: createEmptyLineageMap(),
      civilizationEffects: createEmptyCivilizationMap(),
      trackerEffects: createEmptyTrackerMap(),
      nicheBonus: 0,
      driftMitigation: createEmptyEnvironmentMap(),
      eventBiases: [],
      triggeredNotes: [],
    };
  }

  const ratio = clamp((context.yearOffset ?? 0) / Math.max(context.durationYears ?? 1, 1), 0, 1);
  const factor = curveMultiplier(bundle.curve, ratio) * (context.baseStrength ?? 1);
  let effects = scaleMap(bundle.effects, 0.22 * factor);
  let progress = scaleMap(bundle.progress, 0.34 * factor);
  let lineageEffects = scaleMap(bundle.lineageEffects, 0.24 * factor);
  let civilizationEffects = scaleMap(bundle.civilizationEffects, 0.24 * factor);
  let trackerEffects = mergeTrackerMaps(scaleMap(bundle.trackerEffects, factor));
  let nicheBonus = roundTo((bundle.nicheBonus ?? 0) * 0.28 * factor, 1);
  let driftMitigation = createEmptyEnvironmentMap();
  let eventBiases = [];
  const triggeredNotes = [];

  (bundle.mechanics ?? []).forEach((mechanic) => {
    if (mechanic.kind === "driftGuard") {
      (mechanic.keys ?? []).forEach((key) => {
        driftMitigation[key] = roundTo((driftMitigation[key] ?? 0) + (mechanic.amount ?? 0) * factor, 2);
      });
      return;
    }

    if (mechanic.kind === "stability") {
      trackerEffects = mergeTrackerMaps(
        trackerEffects,
        scaleMap(mechanic.trackerEffects, factor),
      );
      return;
    }

    if (mechanic.kind === "eventBias") {
      eventBiases.push(scaledBias(mechanic, factor));
      return;
    }

    if (mechanic.kind === "conditionalBonus") {
      if (!conditionMet(mechanic.condition, context)) {
        return;
      }
      effects = mergeEnvironmentMaps(effects, scaleMap(mechanic.effects, factor));
      progress = { ...progress, ...Object.fromEntries(
        Object.entries(mechanic.progress ?? {}).map(([key, value]) => [key, roundTo((progress[key] ?? 0) + value * factor, 1)]),
      ) };
      lineageEffects = mergeLineageMaps(lineageEffects, scaleMap(mechanic.lineageEffects, factor));
      civilizationEffects = mergeCivilizationMaps(civilizationEffects, scaleMap(mechanic.civilizationEffects, factor));
      trackerEffects = mergeTrackerMaps(trackerEffects, scaleMap(mechanic.trackerEffects, factor));
      nicheBonus = roundTo(nicheBonus + (mechanic.nicheBonus ?? 0) * factor, 1);
      triggeredNotes.push(`${mechanic.label} 已触发`);
      return;
    }

    if (mechanic.kind === "backlash") {
      const afterRatio = mechanic.afterRatio ?? 0.6;
      if (ratio < afterRatio && !conditionMet({ type: "instabilityAtLeast", value: 7.4 }, context)) {
        return;
      }
      effects = mergeEnvironmentMaps(effects, scaleMap(mechanic.effects, factor));
      progress = {
        ...progress,
        ...Object.fromEntries(
          Object.entries(mechanic.progress ?? {}).map(([key, value]) => [key, roundTo((progress[key] ?? 0) + value * factor, 1)]),
        ),
      };
      lineageEffects = mergeLineageMaps(lineageEffects, scaleMap(mechanic.lineageEffects, factor));
      civilizationEffects = mergeCivilizationMaps(civilizationEffects, scaleMap(mechanic.civilizationEffects, factor));
      trackerEffects = mergeTrackerMaps(trackerEffects, scaleMap(mechanic.trackerEffects, factor));
      triggeredNotes.push(`${mechanic.label} 开始生效`);
    }
  });

  driftMitigation = Object.fromEntries(
    Object.entries(driftMitigation).map(([key, value]) => [key, roundTo(clamp(value, 0, 0.82), 2)]),
  );

  return {
    effects,
    progress,
    lineageEffects,
    civilizationEffects,
    trackerEffects,
    nicheBonus,
    driftMitigation,
    eventBiases,
    triggeredNotes,
  };
}
