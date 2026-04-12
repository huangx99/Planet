import { average, clamp, roundTo } from "../../core/math.js";
import { getGuideStatus, getParameterGuide, PARAMETER_GUIDES } from "./parameterGuides.js";

function createTrackers() {
  return {
    momentum: 3.2,
    instability: 2.4,
  };
}

function balanceScore(environment, guideSet = PARAMETER_GUIDES) {
  const keys = ["water", "atmosphere", "magneticField", "lifePotential"];

  return (
    keys.reduce((sum, key) => {
      const guide = getParameterGuide(key, guideSet);
      if (!guide) {
        return sum;
      }

      const status = getGuideStatus(environment[key] ?? 0, guide);
      if (status === "ideal") {
        return sum + 1;
      }

      const center = (guide.idealMin + guide.idealMax) / 2;
      const halfSpan = Math.max((guide.idealMax - guide.idealMin) / 2, 0.1);
      const distance = Math.abs((environment[key] ?? 0) - center);
      return sum + Math.max(0, 0.6 - distance / (halfSpan * 4));
    }, 0) / keys.length
  );
}

function extremeScore(environment, guideSet = PARAMETER_GUIDES) {
  const keys = ["temperatureC", "water", "atmosphere", "lifePotential"];

  return (
    keys.reduce((sum, key) => {
      const guide = getParameterGuide(key, guideSet);
      if (!guide) {
        return sum;
      }

      const status = getGuideStatus(environment[key] ?? 0, guide);
      if (status === "ideal") {
        return sum;
      }

      if ((environment[key] ?? 0) < guide.idealMin) {
        return sum + Math.min(1, (guide.idealMin - (environment[key] ?? 0)) / Math.max(guide.idealMin - guide.scaleMin, 1));
      }

      return sum + Math.min(1, ((environment[key] ?? 0) - guide.idealMax) / Math.max(guide.scaleMax - guide.idealMax, 1));
    }, 0) / keys.length
  );
}

function guideCorrection(value, guide, baseStrength, bonus = 0) {
  if (!guide) {
    return 0;
  }

  if (value < guide.idealMin) {
    return roundTo(Math.min(baseStrength + bonus, 1 + (guide.idealMin - value) * 0.12 + bonus), 1);
  }

  if (value > guide.idealMax) {
    return roundTo(-Math.min(baseStrength + bonus, 1 + (value - guide.idealMax) * 0.12 + bonus), 1);
  }

  return 0;
}

export function createInitialTrackers() {
  return createTrackers();
}

export function resolveFeedbackLoop({
  previousTrackers,
  environment,
  worldModel,
  strategyMomentumDelta = 0,
  strategyInstabilityDelta = 0,
  currentStage,
}) {
  const guideSet = PARAMETER_GUIDES;
  const balance = balanceScore(environment, guideSet);
  const pressure = extremeScore(environment, guideSet);
  const nicheFactor = clamp((worldModel.ecosystem.activeCount - 3) / 4, 0, 1);
  const diversityFactor = clamp((worldModel.lineages.activeCount - 2) / 5, 0, 1);
  const foodWebPenalty = worldModel.lineages.foodWeb?.imbalanceScore ?? 0;
  const civilizationScore = average(
    (worldModel.civilization.metrics ?? []).map((metric) => metric.value ?? 0),
  );
  const civilizationBuffer = clamp(civilizationScore / 10, 0, 1);
  const extinctionPressure = clamp(
    worldModel.lineages.dominantLineages.filter((lineage) => lineage.extinctionRiskLabel === "灭绝警报" || lineage.foodChainLabel === "崩解").length / 3,
    0,
    1,
  );
  const stabilityRecovery =
    balance * 1.1 +
    diversityFactor * 0.65 +
    civilizationBuffer * 0.42 +
    (foodWebPenalty <= 0.24 ? 0.35 : 0) +
    (pressure <= 0.18 ? 0.22 : 0);
  const momentum = roundTo(
    clamp(
      previousTrackers.momentum * 0.54 +
        balance * 1.7 +
        nicheFactor * 0.42 +
        diversityFactor * 0.32 +
        civilizationBuffer * 0.18 -
        pressure * 0.34 -
        foodWebPenalty * 0.82 +
        strategyMomentumDelta,
      0,
      10,
    ),
    1,
  );
  const instability = roundTo(
    clamp(
      previousTrackers.instability * 0.7 +
        pressure * 2.8 +
        foodWebPenalty * 2.2 +
        extinctionPressure * 0.95 +
        strategyInstabilityDelta +
        (environment.temperatureC >= 100 ? 0.7 : 0) -
        stabilityRecovery,
      0,
      10,
    ),
    1,
  );

  const effects = {
    temperatureC: 0,
    water: 0,
    atmosphere: 0,
    geology: 0,
    magneticField: 0,
    lifePotential: 0,
  };
  const progress = {};
  const feedbackEntries = [];
  const historyEvents = [];
  const temperatureGuide = getParameterGuide("temperatureC", guideSet);
  const waterGuide = getParameterGuide("water", guideSet);
  const atmosphereGuide = getParameterGuide("atmosphere", guideSet);
  const magneticGuide = getParameterGuide("magneticField", guideSet);
  const lifeGuide = getParameterGuide("lifePotential", guideSet);
  const ecosystemHomeostasis =
    (balance >= 0.42 && worldModel.lineages.activeCount >= 4) || (civilizationBuffer >= 0.35 && worldModel.lineages.activeCount >= 3);

  if (momentum >= 6.1 && instability < 4.8) {
    effects.lifePotential += 0.4;
    effects.atmosphere += 0.15;
    progress[currentStage.track] = 0.3;
    feedbackEntries.push({
      type: "positive",
      title: "协同涌现",
      detail: "多个系统开始互相扶持，世界进入一段顺风期。",
      state: "positive",
    });
    historyEvents.push({
      tag: `feedback:surge:${currentStage.key}`,
      entry: {
        id: `history:feedback:surge:${currentStage.key}`,
        turn: 0,
        era: currentStage.label,
        title: "协同涌现",
        detail: "环境、生态和秩序在本回合形成了明显的正反馈闭环。",
      },
    });
  }

  if (ecosystemHomeostasis) {
    const temperatureCorrection = guideCorrection(environment.temperatureC ?? 0, temperatureGuide, 4.2, civilizationBuffer * 1.2);
    const waterCorrection = guideCorrection(environment.water ?? 0, waterGuide, 0.5, diversityFactor * 0.18 + civilizationBuffer * 0.22);
    const atmosphereCorrection = guideCorrection(environment.atmosphere ?? 0, atmosphereGuide, 0.45, nicheFactor * 0.14 + civilizationBuffer * 0.22);
    const lifeCorrection = guideCorrection(environment.lifePotential ?? 0, lifeGuide, 0.55, diversityFactor * 0.14 + civilizationBuffer * 0.18);
    const magneticCorrection =
      civilizationBuffer >= 0.45
        ? guideCorrection(environment.magneticField ?? 0, magneticGuide, 0.28, civilizationBuffer * 0.16)
        : 0;

    effects.temperatureC += roundTo(temperatureCorrection, 1);
    effects.water += waterCorrection;
    effects.atmosphere += atmosphereCorrection;
    effects.lifePotential += lifeCorrection;
    effects.magneticField += magneticCorrection;

    if (
      Math.abs(temperatureCorrection) >= 1 ||
      Math.abs(waterCorrection) >= 0.1 ||
      Math.abs(atmosphereCorrection) >= 0.1 ||
      Math.abs(lifeCorrection) >= 0.1 ||
      Math.abs(magneticCorrection) >= 0.1
    ) {
      feedbackEntries.push({
        type: "positive",
        title: civilizationBuffer >= 0.35 ? "文明调节" : "生态回稳",
        detail:
          civilizationBuffer >= 0.35
            ? "成熟智慧生命正在主动调节母星环境，把热量、水圈和大气重新拉回可生存带。"
            : "早期生态开始形成自稳回路，能把部分极端波动重新吸收回系统内部。",
        state: "positive",
      });
    }
  }

  if (foodWebPenalty >= 0.42) {
    effects.lifePotential -= 0.45;
    effects.water -= 0.22;
    progress[currentStage.track] = roundTo((progress[currentStage.track] ?? 0) - 0.25, 1);
    feedbackEntries.push({
      type: "warning",
      title: worldModel.lineages.foodWeb.label,
      detail: worldModel.lineages.foodWeb.detail,
      state: "warning",
    });
  }

  if (instability >= 6.2) {
    effects.lifePotential -= 0.55;
    effects.water -= 0.24;
    effects.atmosphere -= 0.18;
    progress[currentStage.track] = roundTo((progress[currentStage.track] ?? 0) - 0.35, 1);
    feedbackEntries.push({
      type: "warning",
      title: "系统震荡",
      detail: "你积累的风险开始反咬，多个系统出现同步失衡，阶段推进也被拖慢。",
      state: "warning",
    });
    historyEvents.push({
      tag: `feedback:crash:${currentStage.key}`,
      entry: {
        id: `history:feedback:crash:${currentStage.key}`,
        turn: 0,
        era: currentStage.label,
        title: "系统震荡",
        detail: "回合中的累积债务开始转化为真实代价。",
      },
    });
  }

  if (instability >= 8.2) {
    effects.lifePotential -= 0.8;
    effects.water -= 0.36;
    effects.atmosphere -= 0.28;
    effects.magneticField -= 0.18;
    effects.temperatureC += environment.temperatureC >= 0 ? 1.8 : -1.8;
    progress[currentStage.track] = roundTo((progress[currentStage.track] ?? 0) - 0.55, 1);
    feedbackEntries.push({
      type: "warning",
      title: "失衡雪崩",
      detail: "风险已经越过可控阈值，食物网、环境和演化进度一起开始下滑。",
      state: "warning",
    });
  }

  return {
    nextTrackers: { momentum, instability },
    effects,
    progress,
    feedbackEntries,
    historyEvents,
  };
}
