import { roundTo } from "../../core/math.js";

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

export function resolveIgnoredActionPressure(actions, selectedActionId) {
  const activeActions = actions ?? [];
  const ignoredPressures = activeActions
    .filter((action) => action.id !== selectedActionId && action.ignoredConsequences?.kind === "pressure")
    .sort((left, right) => (right.ignoredConsequences?.severity ?? 0) - (left.ignoredConsequences?.severity ?? 0))
    .slice(0, 2);

  if (!ignoredPressures.length) {
    return {
      effects: createEmptyEffects(),
      progress: {},
      feedbackEntries: [],
      historyEvents: [],
      momentumDelta: 0,
      instabilityDelta: 0,
    };
  }

  const effects = createEmptyEffects();
  const progress = {};
  const feedbackEntries = [];
  const historyEvents = [];
  let totalSeverity = 0;

  ignoredPressures.forEach((action, index) => {
    const ignored = action.ignoredConsequences;
    const multiplier = roundTo(0.78 + (ignored.severity ?? 0) * 0.42 + index * 0.08, 2);
    totalSeverity = roundTo(totalSeverity + (ignored.severity ?? 0), 2);

    Object.entries(ignored.effects ?? {}).forEach(([key, value]) => {
      effects[key] = roundTo((effects[key] ?? 0) + value * multiplier, 1);
    });

    Object.entries(ignored.progress ?? {}).forEach(([key, value]) => {
      progress[key] = roundTo((progress[key] ?? 0) + value, 1);
    });

    feedbackEntries.push({
      type: "warning",
      title: ignored.title,
      detail: ignored.detail,
      state: "warning",
    });

    if ((ignored.severity ?? 0) >= 0.62) {
      historyEvents.push({
        tag: `pressure:${action.id}`,
        entry: {
          id: `history:pressure:${action.id}`,
          turn: 0,
          era: action.issuerLabel ?? action.title,
          title: ignored.title,
          detail: ignored.detail,
        },
      });
    }
  });

  if (ignoredPressures.length >= 2 || totalSeverity >= 1.2) {
    effects.lifePotential = roundTo((effects.lifePotential ?? 0) - (0.1 + totalSeverity * 0.2), 1);
    effects.water = roundTo((effects.water ?? 0) - (0.05 + totalSeverity * 0.12), 1);
    feedbackEntries.push({
      type: "warning",
      title: "多线压力失控",
      detail: "你同时放任了多张高压卡，环境债务开始叠加并反噬母星生命网。",
      state: "warning",
    });
  }

  return {
    effects,
    progress,
    feedbackEntries,
    historyEvents,
    momentumDelta: roundTo(-totalSeverity * 0.55 - Math.max(ignoredPressures.length - 1, 0) * 0.18, 1),
    instabilityDelta: roundTo(totalSeverity * 1.15 + Math.max(ignoredPressures.length - 1, 0) * 0.35, 1),
  };
}
