import { roundTo } from "../../core/math.js";

export const PARAMETER_GUIDES = {
  temperatureC: {
    label: "温度",
    unit: "°C",
    idealMin: -10,
    idealMax: 45,
    low: "过低会冻结海洋与代谢链，生态几乎只能退回微生物层。",
    high: "过高会蒸发液态水并放大温室失控，生命窗口会快速收缩。",
    ideal: "平衡带约在 -10°C 到 45°C，能同时容纳液态水、风化与复杂生命。",
  },
  water: {
    label: "水量",
    unit: "/10",
    idealMin: 4.5,
    idealMax: 7,
    low: "过低会让水循环断裂，陆地荒漠化，生命只能零散分布。",
    high: "过高会把陆地生态位淹没成全球海洋，复杂文明难以扎根。",
    ideal: "平衡带约在 4.5 到 7.0，既有海洋缓冲，也保留足够陆地与边界带。",
  },
  atmosphere: {
    label: "大气",
    unit: "/10",
    idealMin: 4,
    idealMax: 6.5,
    low: "过低会导致昼夜温差、辐射剥离和水汽难以维持。",
    high: "过高会堆积压力与温室效应，推动行星向浓云炼狱演化。",
    ideal: "平衡带约在 4.0 到 6.5，足够缓冲气候，但不会压垮生态。",
  },
  geology: {
    label: "地质",
    unit: "/10",
    idealMin: 3.5,
    idealMax: 6.5,
    low: "过低时碳循环、营养补给和磁场内核都会慢慢衰竭。",
    high: "过高时火山、裂谷和板块灾变会持续打断生态演化。",
    ideal: "平衡带约在 3.5 到 6.5，既有更新能力，也不至于灾变常态化。",
  },
  magneticField: {
    label: "磁场",
    unit: "/10",
    idealMin: 4.5,
    idealMax: 7.5,
    low: "过低会让恒星风持续剥离大气，表面辐射快速升高。",
    high: "过高通常代表行星内核过于躁动，会伴随更强磁暴与极区扰动。",
    ideal: "平衡带约在 4.5 到 7.5，能保护大气，又不会带来过强磁层扰动。",
  },
  lifePotential: {
    label: "生命窗",
    unit: "/10",
    idealMin: 5.5,
    idealMax: 8.5,
    low: "过低时生命只能维持残存群落，演化会频繁断代。",
    high: "过高会让生物量暴涨，收益很大，但生态也会变得更脆弱和更难控。",
    ideal: "平衡带约在 5.5 到 8.5，足够支撑生态扩张，又不至于过度失衡。",
  },
};

export function formatGuideTarget(guide) {
  return `${guide.idealMin}-${guide.idealMax}${guide.unit}`;
}

export function getGuideStatus(value, guide) {
  if (value < guide.idealMin) {
    return "low";
  }
  if (value > guide.idealMax) {
    return "high";
  }
  return "ideal";
}

export function getParameterGuide(key) {
  return PARAMETER_GUIDES[key] ?? null;
}

export function buildParameterGuideTooltip(key, value, prefix = "") {
  const guide = getParameterGuide(key);
  if (!guide) {
    return prefix;
  }

  const normalizedValue = value == null ? "?" : roundTo(value, 1);
  const status = value == null ? "ideal" : getGuideStatus(value, guide);
  const consequence = status === "low" ? guide.low : status === "high" ? guide.high : guide.ideal;
  const prefixPart = prefix ? `${prefix} ` : "";
  return `${prefixPart}${guide.label} 当前 ${normalizedValue}${guide.unit}。${guide.ideal} 当前影响：${consequence}`;
}

export function getParameterGuideEntries(environment) {
  return Object.entries(PARAMETER_GUIDES).map(([key, guide]) => {
    const value = environment[key];
    const status = getGuideStatus(value, guide);
    const consequence = status === "low" ? guide.low : status === "high" ? guide.high : guide.ideal;
    return {
      key,
      label: guide.label,
      unit: guide.unit,
      value,
      status,
      target: formatGuideTarget(guide),
      tooltip: buildParameterGuideTooltip(key, value),
      consequence,
    };
  });
}
