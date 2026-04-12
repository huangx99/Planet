import { roundTo } from "../../core/math.js";
import { pickThreeActions, getGeneratorSpaceLabel } from "./actionGenerator.js";
import { buildCivilizationSummary, collectCivilizationMilestones, createInitialCivilizationState, advanceCivilization } from "./civilization.js";
import { STAGES, TURN_LIMIT, getNextStage, getStageByIndex } from "./constants.js";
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
      nextProgress[key] = roundTo((nextProgress[key] ?? 0) + value, 1);
    });
  });

  return nextProgress;
}

function buildWorldModel({ environment, lineages, civilization, historyEntries, historyTags, stageIndex }) {
  const ecosystem = deriveEcosystemState(environment);
  const nextLineages = lineages.length ? lineages : createInitialLineages("fallback", ecosystem);
  const lineageSummary = summarizeLineages(nextLineages);
  const civilizationSummary = buildCivilizationSummary(civilization, stageIndex, ecosystem);

  return {
    ecosystem,
    lineages: lineageSummary,
    civilization: civilizationSummary,
    historyEntries: [...historyEntries].reverse(),
    historyTags,
    headline: `${ecosystem.headline} ${lineageSummary.headline}`,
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

function buildEnvironmentPreview(currentEnvironment, nextEnvironment) {
  return ENVIRONMENT_KEYS.map((key) => {
    const guide = getParameterGuide(key);
    const currentValue = roundTo(currentEnvironment[key] ?? 0, 1);
    const nextValue = roundTo(nextEnvironment[key] ?? 0, 1);
    const delta = roundTo(nextValue - currentValue, 1);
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
      return {
        id: lineage.id,
        name: lineage.name,
        currentPopulation,
        nextPopulation,
        delta,
        trendLabel: lineage.populationTrendLabel,
        riskLabel: lineage.extinctionRiskLabel,
        state: lineage.extinct ? "extinct" : delta > 0 ? "positive" : delta < 0 ? "warning" : "neutral",
        detail: lineage.extinct
          ? "本回合预计归零灭绝"
          : `${lineage.populationTrendLabel} · ${lineage.extinctionRiskLabel}`,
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

  const immediateEffects = combineEffectMaps(action.effects);
  const progressBeforeFeedback = applyProgressChanges(gameplayState.progress, action.progress);
  const environmentModifiersBeforeFeedback = mergeEnvironmentModifiers(gameplayState.environmentModifiers, immediateEffects);
  const adjustedEnvironmentBeforeFeedback = applyEffects(targetPlanet.environment, environmentModifiersBeforeFeedback);
  const interimWorldModel = buildWorldModel({
    environment: adjustedEnvironmentBeforeFeedback,
    lineages: gameplayState.lineages,
    civilization: gameplayState.civilization,
    historyEntries: gameplayState.historyEntries,
    historyTags: gameplayState.historyTags,
    stageIndex: gameplayState.stageIndex,
  });
  const feedbackTurn = resolveFeedbackLoop({
    previousTrackers: gameplayState.trackers,
    environment: adjustedEnvironmentBeforeFeedback,
    worldModel: interimWorldModel,
    strategyMomentumDelta: 0,
    strategyInstabilityDelta: 0,
    currentStage,
  });
  const allEffects = combineEffectMaps(immediateEffects, feedbackTurn.effects);
  const environmentModifiers = mergeEnvironmentModifiers(gameplayState.environmentModifiers, allEffects);
  const progress = applyProgressChanges(progressBeforeFeedback, feedbackTurn.progress);
  const adjustedEnvironment = applyEffects(targetPlanet.environment, environmentModifiers);
  const { stageIndex, advancedTo } = advanceStageIndex(progress, gameplayState.stageIndex);
  const nextStage = getStageByIndex(stageIndex);
  const nextTurn = gameplayState.turn + 1;
  const ecosystem = deriveEcosystemState(adjustedEnvironment);
  const lineages = advanceLineages(gameplayState.lineages, {
    stageIndex,
    action,
    ecosystem,
    environment: adjustedEnvironment,
    turn: nextTurn,
    stageLabel: nextStage.label,
  });
  const civilization = advanceCivilization(gameplayState.civilization, {
    stageIndex,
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
    stageIndex,
  });
  const ending = determineEnding({
    environment: adjustedEnvironment,
    progress,
    stageIndex,
    turn: nextTurn,
    turnLimit: gameplayState.turnLimit,
    worldModel: provisionalWorldModel,
    civilization,
  });

  return {
    targetPlanet,
    currentStage,
    stageIndex,
    nextStage,
    nextTurn,
    action,
    feedbackTurn,
    progress,
    adjustedEnvironment,
    environmentModifiers,
    lineages,
    civilization,
    provisionalWorldModel,
    ending,
    advancedTo,
  };
}

function formatObjective(stage, progress, turn, turnLimit) {
  const current = roundTo(progress[stage.track], 1);
  const percent = Math.round((Math.min(current, stage.target) / stage.target) * 100);
  const nextStage = getNextStage(STAGES.findIndex((entry) => entry.key === stage.key));
  const nextStageLabel = nextStage?.label ?? "最终终局";

  return `${stage.objective} 阶段进度 ${percent}% · 进度满格后进入${nextStageLabel}。进度主要来自行动卡、环境反馈和生态演化事件 · 剩余 ${Math.max(turnLimit - turn + 1, 0)} 回合`;
}

function formatObjectiveTooltip(stage, progress) {
  const current = roundTo(progress[stage.track], 1);
  const percent = Math.round((Math.min(current, stage.target) / stage.target) * 100);

  return `阶段进度是内部综合推进条，不对应现实中的某个具体单位。系统会把行动卡、环境反馈和关键演化事件折算成推进值。当前${stage.label}已完成约 ${percent}% ，达到满格后才会进入下一时代。`;
}

function advanceStageIndex(progress, stageIndex) {
  let currentIndex = stageIndex;
  let advancedTo = null;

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

function determineEnding({ environment, progress, stageIndex, turn, turnLimit, worldModel, civilization }) {
  if (environment.temperatureC <= -165) {
    return {
      status: "failed",
      title: "永冻墓园",
      description: "母星跌入长期极寒，水循环、代谢链和文明火种一起被冻结。",
    };
  }

  if (environment.temperatureC >= 300) {
    return {
      status: "failed",
      title: "失控熔炉",
      description: "热失控吞没了海洋和大气，世界被重新压回炽热荒星。",
    };
  }

  if (environment.atmosphere <= 0.8 && environment.magneticField <= 1.2) {
    return {
      status: "failed",
      title: "剥离死星",
      description: "大气与磁层同时崩塌，恒星风把整颗星球的生机直接洗掉了。",
    };
  }

  if (environment.lifePotential <= 1.2 && worldModel.lineages.activeCount === 0 && turn >= 8) {
    return {
      status: "failed",
      title: "无生回响",
      description: "环境长期没能托住任何稳态谱系，生命尝试彻底断代。",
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
    return {
      status: "failed",
      title: "纪元耗尽",
      description: "回合耗尽前，母星仍没有完成下一次关键跃迁。",
    };
  }

  return null;
}

function describeOutcome(action, currentStage, advancedStage, ending, worldModel) {
  if (ending?.status === "completed") {
    return `执行“${action.title}”后，母星达成终局：${ending.title}。${ending.description}`;
  }

  if (ending?.status === "failed") {
    return `执行“${action.title}”后，母星陷入${ending.title}。${ending.description}`;
  }

  if (advancedStage) {
    return `执行“${action.title}”后，母星跨入${advancedStage.label}。当前主导生态位为${worldModel.ecosystem.dominantNiche.label}。`;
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
  const baseEcosystem = deriveEcosystemState(adjustedEnvironment);
  const lineages = createInitialLineages(`${system.inputSeed}:${targetPlanet.name}`, baseEcosystem);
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
    lastOutcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}。`,
    actions: pickThreeActions(`${system.inputSeed}:turn:1`, stage, worldModel, 0),
    parameterGuides: getParameterGuideEntries(adjustedEnvironment),
    preview: null,
    generatorSpaceLabel: getGeneratorSpaceLabel(),
    status: "active",
    outcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}。`,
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

  return {
    environmentEntries: buildEnvironmentPreview(gameplayState.adjustedEnvironment, projection.adjustedEnvironment),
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

export function applyGameplayAction(system, gameplayState, actionId) {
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
  const turnFeedback = feedbackTurn.feedbackEntries.slice(-5);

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
    actions: status === "active" ? pickThreeActions(`${system.inputSeed}:turn:${nextTurn}`, nextStage, worldModel, stageIndex) : [],
    parameterGuides: getParameterGuideEntries(adjustedEnvironment),
    generatorSpaceLabel: getGeneratorSpaceLabel(),
    status,
    outcome: describeOutcome(action, currentStage, advancedTo, ending, worldModel),
    resultTitle,
    resultDescription,
  };
}

export function createGameplayPlanetSnapshot(planet, gameplayState) {
  if (!gameplayState || planet.index !== gameplayState.targetPlanetIndex) {
    return planet;
  }

  return {
    ...planet,
    environment: {
      ...planet.environment,
      ...gameplayState.adjustedEnvironment,
    },
  };
}
