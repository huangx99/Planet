import { roundTo } from "../../core/math.js";
import { drawActionCards, getGeneratorSpaceLabel } from "./actionGenerator.js";
import { resolveIgnoredActionPressure } from "./actionPressure.js";
import { buildCivilizationSummary, collectCivilizationMilestones, createInitialCivilizationState, advanceCivilization } from "./civilization.js";
import { PLANET_SHAPING_TURNS, STAGES, TURN_LIMIT, getNextStage, getStageByIndex } from "./constants.js";
import {
  applyEffects,
  cloneProgress,
  createEmptyEnvironmentModifiers,
  createEmptyProgress,
  mergeEnvironmentModifiers,
} from "./environmentState.js";
import { appendHistoryEntries, createHistoryEntry, createInitialHistory, hasHistoryTag, mergeHistoryTags } from "./historyLog.js";
import { summarizeLineages, createInitialLineages, advanceLineages, collectLineageMilestones } from "./lineages.js";
import { getParameterGuide, getParameterGuideEntries } from "./parameterGuides.js";
import { deriveEcosystemState } from "./niches.js";
import { appendTimelineEntry, buildTelemetryModel, createTimelineEntry } from "./telemetry.js";
import { createInitialTrackers, resolveFeedbackLoop } from "./feedbackLoops.js";
import { deriveGameplayPlanetProfile } from "../system/planetRenderProfile.js";

const ENVIRONMENT_KEYS = ["temperatureC", "water", "atmosphere", "geology", "magneticField", "lifePotential"];

function combineEffectMaps(...maps) {
  return ENVIRONMENT_KEYS.reduce((result, key) => {
    result[key] = roundTo(maps.reduce((sum, map) => sum + (map?.[key] ?? 0), 0), 1);
    return result;
  }, {});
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

function buildWorldModel({ environment, lineages, civilization, historyEntries, historyTags, stageIndex, turn }) {
  const ecosystem = deriveEcosystemState(environment);
  const nextLineages = lineages;
  const lineageSummary = summarizeLineages(nextLineages);
  const civilizationSummary = buildCivilizationSummary(civilization, stageIndex, ecosystem);
  const shapingPhase = turn <= PLANET_SHAPING_TURNS;
  const sproutPhase = !shapingPhase && !lineageSummary.activeCount;
  const headline = shapingPhase
    ? `行星仍处于塑形期，${ecosystem.dominantNiche.label}最接近成为首个生命起点。`
    : sproutPhase
      ? `十支生命萌芽已经点燃，${ecosystem.dominantNiche.label} 正在决定它们的第一批进化走向。`
      : `${ecosystem.dominantNiche.label} 正在主导当前演化方向。${lineageSummary.headline}`;
  const detail = shapingPhase
    ? `前 ${PLANET_SHAPING_TURNS} 回合只进行行星塑形；第 ${PLANET_SHAPING_TURNS} 回合末会直接点燃 10 支生命萌芽，后续全部由环境、生态位和恒星条件决定分支。${ecosystem.detail}`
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
  const environmentModifiersBeforeFeedback = mergeEnvironmentModifiers(gameplayState.environmentModifiers, immediateEffects);
  const adjustedEnvironmentBeforeFeedback = applyEffects(targetPlanet.environment, environmentModifiersBeforeFeedback);
  const interimWorldModel = buildWorldModel({
    environment: adjustedEnvironmentBeforeFeedback,
    lineages: gameplayState.lineages,
    civilization: gameplayState.civilization,
    historyEntries: gameplayState.historyEntries,
    historyTags: gameplayState.historyTags,
    stageIndex: gameplayState.stageIndex,
    turn: gameplayState.turn,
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
  const environmentModifiers = mergeEnvironmentModifiers(gameplayState.environmentModifiers, allEffects);
  const nextTurn = gameplayState.turn + 1;
  const progress = applyProgressChanges(progressBeforeFeedback, feedbackTurn.progress);
  const adjustedEnvironment = applyEffects(targetPlanet.environment, environmentModifiers);
  const { stageIndex: projectedStageIndex } = advanceStageIndex(progress, gameplayState.stageIndex, nextTurn);
  const projectedStage = getStageByIndex(projectedStageIndex);
  const ecosystem = deriveEcosystemState(adjustedEnvironment);
  const seededLineages =
    gameplayState.lineages.length || nextTurn <= PLANET_SHAPING_TURNS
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
  });
  const provisionalWorldModel = buildWorldModel({
    environment: adjustedEnvironment,
    lineages,
    civilization,
    historyEntries: gameplayState.historyEntries,
    historyTags: gameplayState.historyTags,
    stageIndex: projectedStageIndex,
    turn: nextTurn,
  });
  const emergentProgress = deriveEmergentProgress({
    lineages,
    civilization,
    worldModel: provisionalWorldModel,
    trackers: feedbackTurn.nextTrackers,
  });
  const resolvedProgress = applyProgressChanges(progress, emergentProgress);
  const { stageIndex, advancedTo } = advanceStageIndex(resolvedProgress, projectedStageIndex, nextTurn);
  const nextStage = getStageByIndex(stageIndex);
  const resolvedWorldModel = buildWorldModel({
    environment: adjustedEnvironment,
    lineages,
    civilization,
    historyEntries: gameplayState.historyEntries,
    historyTags: gameplayState.historyTags,
    stageIndex,
    turn: nextTurn,
  });
  const ending = determineEnding({
    environment: adjustedEnvironment,
    progress: resolvedProgress,
    stageIndex,
    turn: nextTurn,
    turnLimit: gameplayState.turnLimit,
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
  };
}

function formatObjective(stage, progress, turn, turnLimit) {
  if (stage.key === "terraform") {
    return `前 ${PLANET_SHAPING_TURNS} 回合只进行行星塑形，第 ${PLANET_SHAPING_TURNS} 回合末会直接点燃 10 支生命萌芽。剩余塑形 ${Math.max(PLANET_SHAPING_TURNS - turn + 1, 0)} 回合 · 总剩余 ${Math.max(turnLimit - turn + 1, 0)} 回合`;
  }

  const current = roundTo(progress[stage.track], 1);
  const percent = Math.round((Math.min(current, stage.target) / stage.target) * 100);
  const nextStage = getNextStage(STAGES.findIndex((entry) => entry.key === stage.key));
  const nextStageLabel = nextStage?.label ?? "最终终局";

  return `${stage.objective} 阶段进度 ${percent}% · 进度满格后进入${nextStageLabel}。进度主要来自行动卡、环境反馈和生态演化事件 · 剩余 ${Math.max(turnLimit - turn + 1, 0)} 回合`;
}

function formatObjectiveTooltip(stage, progress) {
  if (stage.key === "terraform") {
    return `塑形期内不会提前锁死生命模板。系统会先记录你前 ${PLANET_SHAPING_TURNS} 回合塑造出的温度、水量、大气、地质、磁场和生机，然后在第 ${PLANET_SHAPING_TURNS} 回合末点燃 10 支生命萌芽。它们之后的进化方向由当前环境、主导生态位和恒星条件共同决定。`;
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

function advanceStageIndex(progress, stageIndex, nextTurn) {
  let currentIndex = stageIndex;
  let advancedTo = null;

  if (currentIndex === 0 && nextTurn > PLANET_SHAPING_TURNS) {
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

function determineEnding({ environment, progress, stageIndex, turn, turnLimit, worldModel, civilization, trackers }) {
  if (
    turn > PLANET_SHAPING_TURNS + 20 &&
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

  if (turn > turnLimit) {
    const currentStage = getStageByIndex(stageIndex);
    const currentProgress = roundTo(progress[currentStage.track] ?? 0, 1);
    return {
      status: "failed",
      title: "纪元耗尽",
      description: `回合耗尽时仍停留在${currentStage.label}，当前阶段进度 ${currentProgress} / ${currentStage.target}。`,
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
  const historyEntries = createInitialHistory(targetPlanet.name, stage.label);
  const historyTags = ["history:boot", `planet:${targetPlanet.name}`];
  const worldModel = buildWorldModel({
    environment: adjustedEnvironment,
    lineages,
    civilization,
    historyEntries,
    historyTags,
    stageIndex: 0,
    turn: 1,
  });
  const trackers = createInitialTrackers();
  const timeline = [
    createTimelineEntry({
      turn: 1,
      stageLabel: stage.label,
      actionTitle: "开局锁定",
      environment: adjustedEnvironment,
    }),
  ];
  const actions = drawActionCards(`${system.inputSeed}:turn:1`, stage, worldModel, 0, {
    environment: adjustedEnvironment,
    lineages,
    targetPlanetName: targetPlanet.name,
    guideSet: getGuideSet(),
  });

  return {
    targetPlanetIndex,
    currentStage: stage,
    turn: 1,
    turnLimit: TURN_LIMIT,
    stageIndex: 0,
    stageLabel: stage.label,
    targetPlanetName: targetPlanet.name,
    progress,
    environmentModifiers,
    adjustedEnvironment,
    lineages,
    civilization,
    worldModel,
    trackers,
    turnFeedback: [],
    timeline,
    telemetry: buildTelemetryModel(timeline, worldModel),
    historyEntries,
    historyTags,
    objectiveLabel: formatObjective(stage, progress, 1, TURN_LIMIT),
    objectiveTooltip: formatObjectiveTooltip(stage, progress),
    lastOutcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}，前 ${PLANET_SHAPING_TURNS} 回合只进行行星塑形。`,
    actions,
    parameterGuides: getParameterGuideEntries(adjustedEnvironment, getGuideSet()),
    preview: null,
    generatorSpaceLabel: getGeneratorSpaceLabel(actions),
    resultContext: worldModel.civilization.milestone,
    status: "active",
    outcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}，前 ${PLANET_SHAPING_TURNS} 回合只进行行星塑形。`,
    resultTitle: "",
    resultDescription: "",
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

export async function applyGameplayAction(system, gameplayState, actionId) {
  const projection = resolveTurnProjection(system, gameplayState, actionId);
  if (!projection) {
    return gameplayState;
  }

  const {
    currentStage,
    stageIndex,
    nextStage,
    nextTurn,
    action,
    ignoredPressure,
    feedbackTurn,
    progress,
    adjustedEnvironment,
    environmentModifiers,
    lineages,
    civilization,
    provisionalWorldModel,
    ending,
    advancedTo,
  } = projection;

  const status = ending?.status ?? "active";
  const resultTitle = ending?.title ?? "";
  const resultDescription = ending?.description ?? "";
  const historyEvents = [
    { tag: `action:${action.id}:${nextTurn}`, entry: createActionHistory(action, nextTurn, nextStage.label) },
    ...ignoredPressure.historyEvents,
    ...feedbackTurn.historyEvents,
    ...collectEcosystemMilestones(gameplayState.worldModel, provisionalWorldModel, gameplayState.historyTags, nextTurn, nextStage.label),
    ...collectLineageMilestones(gameplayState.lineages, lineages, gameplayState.historyTags, nextTurn, nextStage.label),
    ...collectCivilizationMilestones(gameplayState.civilization, civilization, gameplayState.historyTags, nextTurn, nextStage.label),
  ].map((event) => ({
    ...event,
    entry: {
      ...event.entry,
      turn: nextTurn,
    },
  }));

  if (advancedTo) {
    historyEvents.push({
      tag: `stage:${advancedTo.key}`,
      entry: createHistoryEntry({
        id: `history:stage:${advancedTo.key}:${nextTurn}`,
        turn: nextTurn,
        era: advancedTo.label,
        title: `进入${advancedTo.label}`,
        detail: `母星已完成上一阶段门槛，新的主问题转向“${advancedTo.objective}”`,
      }),
    });
  }

  if (ending) {
    historyEvents.push({
      tag: `ending:${ending.title}`,
      entry: createHistoryEntry({
        id: `history:ending:${ending.title}:${nextTurn}`,
        turn: nextTurn,
        era: ending.title,
        title: ending.title,
        detail: ending.description,
      }),
    });
  }

  const historyEntries = appendHistoryEntries(
    gameplayState.historyEntries,
    historyEvents.map((event) => event.entry),
  );
  const historyTags = mergeHistoryTags(
    gameplayState.historyTags,
    historyEvents.map((event) => event.tag),
  );
  const worldModel = buildWorldModel({
    environment: adjustedEnvironment,
    lineages,
    civilization,
    historyEntries,
    historyTags,
    stageIndex,
    turn: nextTurn,
  });
  const timeline = appendTimelineEntry(
    gameplayState.timeline,
    createTimelineEntry({
      turn: nextTurn,
      stageLabel: status === "active" ? nextStage.label : resultTitle,
      actionTitle: action.title,
      environment: adjustedEnvironment,
    }),
  );
  const nextActions = status === "active"
    ? drawActionCards(`${system.inputSeed}:turn:${nextTurn}`, nextStage, worldModel, stageIndex, {
        environment: adjustedEnvironment,
        lineages,
        targetPlanetName: gameplayState.targetPlanetName,
        guideSet: getGuideSet(),
      })
    : [];
  const turnFeedback = [
    ...ignoredPressure.feedbackEntries,
    ...feedbackTurn.feedbackEntries,
    ...collectDeclineFeedback(gameplayState, {
      adjustedEnvironment,
      lineages,
      civilization,
      progress,
    }),
    ...(!gameplayState.lineages.length && lineages.length
      ? [
          {
            title: "生命萌芽点燃",
            detail: `塑形期结束后，10 支生命萌芽已被点燃。它们会按 ${worldModel.ecosystem.dominantNiche.label} 的环境压力继续进化和繁殖。`,
            state: "positive",
          },
        ]
      : []),
    ...(ending?.status === "failed"
      ? [
          {
            title: ending.title,
            detail: `${ending.description}${ending.detail ? ` ${ending.detail}` : ""}`,
            state: "warning",
          },
        ]
      : []),
    ...(worldModel.lineages.foodWeb?.alertEntry ? [worldModel.lineages.foodWeb.alertEntry] : []),
  ].slice(-6);

  return {
    ...gameplayState,
    currentStage: status === "active" ? nextStage : null,
    turn: nextTurn,
    stageIndex,
    stageLabel: status === "active" ? nextStage.label : resultTitle,
    progress,
    environmentModifiers,
    adjustedEnvironment,
    lineages,
    civilization,
    worldModel,
    trackers: feedbackTurn.nextTrackers,
    turnFeedback,
    timeline,
    telemetry: buildTelemetryModel(timeline, worldModel),
    historyEntries,
    historyTags,
    preview: null,
    objectiveLabel:
      status === "active"
        ? formatObjective(nextStage, progress, nextTurn, gameplayState.turnLimit)
        : `${resultTitle} · ${resultDescription}`,
    objectiveTooltip: status === "active" ? formatObjectiveTooltip(nextStage, progress) : resultDescription,
    lastOutcome: describeOutcome(action, currentStage, advancedTo, ending, worldModel),
    actions: nextActions,
    parameterGuides: getParameterGuideEntries(adjustedEnvironment, getGuideSet()),
    generatorSpaceLabel: getGeneratorSpaceLabel(nextActions),
    status,
    outcome: describeOutcome(action, currentStage, advancedTo, ending, worldModel),
    resultTitle,
    resultDescription,
    resultContext: ending?.status === "failed" ? (ending.detail ?? ending.description) : worldModel.civilization.milestone,
  };
}

export function createGameplayPlanetSnapshot(system, planet, gameplayState) {
  if (!system || !planet) {
    return planet;
  }

  return deriveGameplayPlanetProfile(system.inputSeed, planet, gameplayState);
}
