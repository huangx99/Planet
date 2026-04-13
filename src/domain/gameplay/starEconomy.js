import { clamp, roundTo } from "../../core/math.js";
import { getGuideStatus, PARAMETER_GUIDES } from "./parameterGuides.js";
import { getProgressionPassives } from "./progressionTrees.js";

export function createInitialStarEconomy() {
  return {
    starEnergy: 8,
    starEnergyCap: 24,
    lastIncome: 0,
    incomeLabel: "基础供能",
  };
}

export function canAffordStarCost(economy, cost) {
  return (economy?.starEnergy ?? 0) >= (cost ?? 0);
}

export function spendStarEnergy(economy, cost) {
  return {
    ...economy,
    starEnergy: Math.max(0, roundTo((economy?.starEnergy ?? 0) - (cost ?? 0), 1)),
  };
}

function countBalancedParameters(environment) {
  return Object.entries(PARAMETER_GUIDES).reduce((count, [key, guide]) => {
    return count + (getGuideStatus(environment?.[key] ?? 0, guide) === "ideal" ? 1 : 0);
  }, 0);
}

export function calculateStarEnergyIncome({ environment, worldModel, civilization, stageIndex, trackers, progressionState }) {
  const balancedCount = countBalancedParameters(environment);
  const activeLineages = worldModel?.lineages?.activeCount ?? 0;
  const civilizationTotal =
    (civilization?.cohesion ?? 0) +
    (civilization?.science ?? 0) +
    (civilization?.industry ?? 0) +
    (civilization?.astral ?? 0);
  const progressionPassives = getProgressionPassives(progressionState);
  const baseIncome =
    3 +
    stageIndex * 0.4 +
    balancedCount * 0.35 +
    Math.min(activeLineages, 8) * 0.15 +
    civilizationTotal * 0.08 +
    (trackers?.momentum ?? 0) * 0.12 -
    (trackers?.instability ?? 0) * 0.16 +
    progressionPassives.starEnergyBonus * 0.6;
  const income = Math.round(clamp(baseIncome, 2, 10));
  const label =
    balancedCount >= 4
      ? "平衡供能"
      : civilizationTotal >= 10
        ? "文明供能"
        : activeLineages >= 6
          ? "生机供能"
          : "基础供能";

  return { income, label };
}

export function gainStarEnergy(economy, income, label) {
  return {
    ...economy,
    starEnergy: Math.min(economy?.starEnergyCap ?? 24, roundTo((economy?.starEnergy ?? 0) + income, 1)),
    lastIncome: income,
    incomeLabel: label,
  };
}
