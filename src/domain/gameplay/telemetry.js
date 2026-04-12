import { clamp, roundTo } from "../../core/math.js";

const TREND_SERIES = [
  { key: "water", label: "水量", color: "#6fd3ff", unit: "/10" },
  { key: "atmosphere", label: "大气", color: "#ffd67c", unit: "/10" },
  { key: "lifePotential", label: "生机", color: "#7ee7b7", unit: "/10" },
];

function normalizeTrendValue(key, value) {
  if (key === "temperatureC") {
    return roundTo(clamp((value + 120) / 240, 0, 1) * 10, 1);
  }
  return roundTo(clamp(value, 0, 10), 1);
}

export function createTimelineEntry({ turn, stageLabel, actionTitle, environment }) {
  return {
    turn,
    stageLabel,
    actionTitle,
    environment: {
      temperatureC: environment.temperatureC,
      water: environment.water,
      atmosphere: environment.atmosphere,
      lifePotential: environment.lifePotential,
      geology: environment.geology,
      magneticField: environment.magneticField,
    },
  };
}

export function appendTimelineEntry(existingTimeline, entry, limit = 14) {
  return [...existingTimeline, entry].slice(-limit);
}

export function buildTelemetryModel(timeline, worldModel) {
  const trendSeries = TREND_SERIES.map((series) => ({
    ...series,
    latest: roundTo(timeline[timeline.length - 1]?.environment?.[series.key] ?? 0, 1),
    points: timeline.map((entry) => ({
      turn: entry.turn,
      raw: roundTo(entry.environment[series.key] ?? 0, 1),
      value: normalizeTrendValue(series.key, entry.environment[series.key] ?? 0),
      stageLabel: entry.stageLabel,
      actionTitle: entry.actionTitle,
    })),
  }));

  const compositionPool = worldModel.ecosystem.niches.slice(0, 4);
  const compositionTotal = compositionPool.reduce((sum, niche) => sum + niche.score, 0) || 1;
  const compositionPalette = ["#7ee7b7", "#6fd3ff", "#ffd67c", "#ff9f7f"];
  const composition = compositionPool.map((niche, index) => ({
    key: niche.key,
    label: niche.label,
    value: niche.score,
    share: roundTo((niche.score / compositionTotal) * 100, 1),
    statusLabel: niche.statusLabel,
    color: compositionPalette[index % compositionPalette.length],
  }));

  return {
    trendSeries,
    composition,
    compositionCenterLabel: worldModel.lineages.activeCount ? "萌芽演化" : "塑形期",
    compositionCenterValue: worldModel.lineages.activeCount ? `${worldModel.lineages.activeCount} 种` : "未点燃",
  };
}
