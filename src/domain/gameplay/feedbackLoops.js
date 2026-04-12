import { clamp, roundTo } from "../../core/math.js";

function createTrackers() {
  return {
    momentum: 3.2,
    instability: 2.4,
  };
}

function balanceScore(environment) {
  let score = 0;
  if (environment.water >= 4.2 && environment.water <= 7.6) score += 1;
  if (environment.atmosphere >= 4.1 && environment.atmosphere <= 6.8) score += 1;
  if (environment.magneticField >= 4.2 && environment.magneticField <= 7.8) score += 1;
  if (environment.lifePotential >= 5.2) score += 1;
  return score / 4;
}

function extremeScore(environment) {
  let score = 0;
  if (environment.temperatureC >= 85 || environment.temperatureC <= -70) score += 1;
  if (environment.water <= 2.2) score += 1;
  if (environment.atmosphere <= 2.6) score += 1;
  if (environment.lifePotential <= 3.2) score += 1;
  return score / 4;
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
  const balance = balanceScore(environment);
  const pressure = extremeScore(environment);
  const nicheFactor = clamp((worldModel.ecosystem.activeCount - 3) / 4, 0, 1);
  const momentum = roundTo(clamp(previousTrackers.momentum * 0.58 + balance * 1.85 + nicheFactor * 0.7 + strategyMomentumDelta, 0, 10), 1);
  const instability = roundTo(
    clamp(previousTrackers.instability * 0.68 + pressure * 3.1 + strategyInstabilityDelta + (environment.temperatureC >= 100 ? 0.8 : 0), 0, 10),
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

  if (momentum >= 6.4 && instability < 6) {
    effects.lifePotential += 0.4;
    effects.atmosphere += 0.15;
    progress[currentStage.track] = 0.4;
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

  if (instability >= 6.2 && momentum < 6.8) {
    effects.lifePotential -= 0.35;
    effects.water -= 0.18;
    effects.atmosphere -= 0.12;
    feedbackEntries.push({
      type: "warning",
      title: "系统震荡",
      detail: "你积累的风险开始反咬，多个系统出现同步失衡。",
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

  if (momentum >= 7 && instability >= 6.4) {
    effects.geology += 0.2;
    effects.temperatureC += 1.1;
    progress[currentStage.track] = roundTo((progress[currentStage.track] ?? 0) + 0.35, 1);
    feedbackEntries.push({
      type: "mixed",
      title: "狂飙纪元",
      detail: "世界正在高速跃迁，收益和代价都被同步放大。",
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
