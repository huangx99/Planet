import { clamp, roundTo } from "../../core/math.js";
import { createPRNG } from "../../core/random.js";

const STAGES = [
  { key: "terraform", label: "行星塑形", track: "terraform", target: 3, objective: "稳定大气、水量与地质循环，打开生命窗口。" },
  { key: "biosphere", label: "原始生命", track: "biosphere", target: 3.2, objective: "推动有机环境扩张，形成能自我维持的初级生态。" },
  { key: "complexity", label: "复杂生态", track: "complexity", target: 3.4, objective: "促成多样物种竞争与共生，让生态开始分层。" },
  { key: "intelligence", label: "智慧萌芽", track: "intelligence", target: 3.6, objective: "唤醒协作、工具与文明火种，迈向首个可玩终点。" },
];

const ACTION_POOLS = {
  terraform: [
    {
      id: "rain-call",
      title: "呼唤潮汐降雨",
      flavor: "让高空水汽沉降，恢复母星的基础水循环。",
      effects: { water: 0.9, atmosphere: 0.4, temperatureC: -3.2, lifePotential: 0.5 },
      progress: { terraform: 1.1 },
    },
    {
      id: "core-pulse",
      title: "点燃地核脉冲",
      flavor: "提升地热与板块活性，让星球内部重新运转。",
      effects: { geology: 1.1, magneticField: 0.6, temperatureC: 2.4, lifePotential: 0.2 },
      progress: { terraform: 1.05 },
    },
    {
      id: "sky-shield",
      title: "织起磁层穹幕",
      flavor: "压制恒星风剥离，保护大气与表面环境。",
      effects: { magneticField: 1.2, atmosphere: 0.4, lifePotential: 0.4 },
      progress: { terraform: 0.95 },
    },
    {
      id: "cloud-ocean",
      title: "释放温室云海",
      flavor: "借由云层和温室效应扩大可居窗口。",
      effects: { atmosphere: 0.8, water: 0.4, temperatureC: 1.8, lifePotential: 0.4 },
      progress: { terraform: 1.0 },
    },
  ],
  biosphere: [
    {
      id: "organic-dust",
      title: "播撒有机尘",
      flavor: "向海洋与浅层地表洒下复杂分子，催生原始生命汤。",
      effects: { lifePotential: 0.8, water: 0.3, atmosphere: 0.2 },
      progress: { biosphere: 1.2 },
    },
    {
      id: "carbon-cycle",
      title: "稳固碳循环",
      flavor: "让大气、海洋与地壳形成更稳定的化学回路。",
      effects: { atmosphere: 0.5, geology: 0.3, lifePotential: 0.6 },
      progress: { biosphere: 1.0 },
    },
    {
      id: "shallow-seas",
      title: "扩张浅海带",
      flavor: "为微生物和早期群落提供最富养分的繁殖区。",
      effects: { water: 0.6, temperatureC: 0.8, lifePotential: 0.5 },
      progress: { biosphere: 1.1 },
    },
    {
      id: "solar-bloom",
      title: "唤醒光合作用",
      flavor: "让生命开始直接驾驭恒星能量。",
      effects: { atmosphere: 0.4, lifePotential: 0.7, temperatureC: -1.2 },
      progress: { biosphere: 1.15 },
    },
  ],
  complexity: [
    {
      id: "multicell-rise",
      title: "促成多细胞跃迁",
      flavor: "让生命从简单复制走向分工与器官结构。",
      effects: { lifePotential: 0.7, water: 0.2 },
      progress: { complexity: 1.25 },
    },
    {
      id: "predator-pressure",
      title: "引入竞争压力",
      flavor: "让掠食和防御推动演化速度陡增。",
      effects: { lifePotential: 0.4, temperatureC: 0.6 },
      progress: { complexity: 1.0, intelligence: 0.35 },
    },
    {
      id: "foodweb-balance",
      title: "稳定食物网",
      flavor: "减少生态崩塌，让复杂生命真正扎根。",
      effects: { atmosphere: 0.3, water: 0.2, lifePotential: 0.8 },
      progress: { complexity: 1.1 },
    },
    {
      id: "shorefront-life",
      title: "扩展海陆边界",
      flavor: "更多边界带意味着更多生态位与演化路线。",
      effects: { water: 0.4, geology: 0.2, lifePotential: 0.5 },
      progress: { complexity: 1.05, intelligence: 0.2 },
    },
  ],
  intelligence: [
    {
      id: "tribal-bond",
      title: "激发群居协作",
      flavor: "让主导物种开始依赖社会结构而非单体本能。",
      effects: { lifePotential: 0.4, atmosphere: 0.1 },
      progress: { intelligence: 1.15 },
    },
    {
      id: "tool-spark",
      title: "点燃工具火种",
      flavor: "从使用环境，迈向改造环境。",
      effects: { geology: 0.2, magneticField: 0.1, lifePotential: 0.3 },
      progress: { intelligence: 1.3 },
    },
    {
      id: "sky-calendar",
      title: "统一观星历法",
      flavor: "让文明开始用天空组织时间和秩序。",
      effects: { atmosphere: 0.2, water: 0.1 },
      progress: { intelligence: 1.0 },
    },
    {
      id: "energy-nodes",
      title: "驯化能源节点",
      flavor: "把地热、潮汐或风暴转成文明持续性的推动力。",
      effects: { geology: 0.5, temperatureC: 0.4, lifePotential: 0.4 },
      progress: { intelligence: 1.1 },
    },
  ],
};

function cloneProgress(progress) {
  return {
    terraform: progress.terraform,
    biosphere: progress.biosphere,
    complexity: progress.complexity,
    intelligence: progress.intelligence,
  };
}

function clampEnvironment(environment) {
  return {
    ...environment,
    temperatureC: roundTo(clamp(environment.temperatureC, -220, 520), 1),
    water: roundTo(clamp(environment.water, 0, 10), 1),
    atmosphere: roundTo(clamp(environment.atmosphere, 0, 10), 1),
    geology: roundTo(clamp(environment.geology, 0, 10), 1),
    magneticField: roundTo(clamp(environment.magneticField, 0, 10), 1),
    lifePotential: roundTo(clamp(environment.lifePotential, 0, 10), 1),
  };
}

function applyEffects(baseEnvironment, modifiers) {
  return clampEnvironment({
    ...baseEnvironment,
    temperatureC: baseEnvironment.temperatureC + modifiers.temperatureC,
    water: baseEnvironment.water + modifiers.water,
    atmosphere: baseEnvironment.atmosphere + modifiers.atmosphere,
    geology: baseEnvironment.geology + modifiers.geology,
    magneticField: baseEnvironment.magneticField + modifiers.magneticField,
    lifePotential: baseEnvironment.lifePotential + modifiers.lifePotential,
  });
}

function pickThreeActions(seedKey, stageKey) {
  const pool = ACTION_POOLS[stageKey];
  const rand = createPRNG(seedKey);
  const available = [...pool];
  const picked = [];

  while (picked.length < 3 && available.length) {
    const index = Math.floor(rand() * available.length);
    picked.push(available.splice(index, 1)[0]);
  }

  return picked.map((action) => ({
    ...action,
    effectsPreview: summarizeActionEffects(action),
  }));
}

function summarizeActionEffects(action) {
  const summary = [];
  const { effects, progress } = action;

  if (effects.atmosphere) summary.push(`大气 ${effects.atmosphere > 0 ? "+" : ""}${roundTo(effects.atmosphere, 1)}`);
  if (effects.water) summary.push(`水量 ${effects.water > 0 ? "+" : ""}${roundTo(effects.water, 1)}`);
  if (effects.geology) summary.push(`地质 ${effects.geology > 0 ? "+" : ""}${roundTo(effects.geology, 1)}`);
  if (effects.magneticField) summary.push(`磁场 ${effects.magneticField > 0 ? "+" : ""}${roundTo(effects.magneticField, 1)}`);
  if (effects.lifePotential) summary.push(`生命窗 ${effects.lifePotential > 0 ? "+" : ""}${roundTo(effects.lifePotential, 1)}`);
  if (effects.temperatureC) summary.push(`温度 ${effects.temperatureC > 0 ? "+" : ""}${roundTo(effects.temperatureC, 1)}°C`);

  Object.entries(progress).forEach(([key, value]) => {
    const labels = {
      terraform: "塑形进度",
      biosphere: "生命进度",
      complexity: "生态进度",
      intelligence: "智慧进度",
    };
    summary.push(`${labels[key]} +${roundTo(value, 1)}`);
  });

  return summary;
}

function getStageByIndex(stageIndex) {
  return STAGES[Math.min(STAGES.length - 1, Math.max(0, stageIndex))];
}

function formatObjective(stage, progress) {
  const current = roundTo(progress[stage.track], 1);
  return `${stage.objective} ${current} / ${stage.target}`;
}

function describeOutcome(action, stage, advancedStage) {
  if (advancedStage) {
    return `执行“${action.title}”后，你跨入了${advancedStage.label}。`;
  }

  return `执行“${action.title}”后，玩家母星继续朝${stage.label}推进。`;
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

export function createGameplayState(system) {
  const targetPlanetIndex = system.occupiedPlanetIndex;
  const targetPlanet = system.planets[targetPlanetIndex];
  const stage = STAGES[0];
  const progress = {
    terraform: 0,
    biosphere: 0,
    complexity: 0,
    intelligence: 0,
  };

  return {
    targetPlanetIndex,
    turn: 1,
    stageIndex: 0,
    stageLabel: stage.label,
    targetPlanetName: targetPlanet.name,
    progress,
    environmentModifiers: {
      temperatureC: 0,
      water: 0,
      atmosphere: 0,
      geology: 0,
      magneticField: 0,
      lifePotential: 0,
    },
    adjustedEnvironment: applyEffects(targetPlanet.environment, {
      temperatureC: 0,
      water: 0,
      atmosphere: 0,
      geology: 0,
      magneticField: 0,
      lifePotential: 0,
    }),
    objectiveLabel: formatObjective(stage, progress),
    lastOutcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}。`,
    actions: pickThreeActions(`${system.inputSeed}:turn:1:stage:${stage.key}`, stage.key),
    completed: false,
  };
}

export function applyGameplayAction(system, gameplayState, actionId) {
  const targetPlanet = system.planets[gameplayState.targetPlanetIndex];
  const stage = getStageByIndex(gameplayState.stageIndex);
  const action = ACTION_POOLS[stage.key].find((entry) => entry.id === actionId);
  if (!action) {
    return gameplayState;
  }

  const environmentModifiers = {
    temperatureC: roundTo(gameplayState.environmentModifiers.temperatureC + (action.effects.temperatureC ?? 0), 1),
    water: roundTo(gameplayState.environmentModifiers.water + (action.effects.water ?? 0), 1),
    atmosphere: roundTo(gameplayState.environmentModifiers.atmosphere + (action.effects.atmosphere ?? 0), 1),
    geology: roundTo(gameplayState.environmentModifiers.geology + (action.effects.geology ?? 0), 1),
    magneticField: roundTo(gameplayState.environmentModifiers.magneticField + (action.effects.magneticField ?? 0), 1),
    lifePotential: roundTo(gameplayState.environmentModifiers.lifePotential + (action.effects.lifePotential ?? 0), 1),
  };

  const progress = cloneProgress(gameplayState.progress);
  Object.entries(action.progress).forEach(([key, value]) => {
    progress[key] = roundTo(progress[key] + value, 1);
  });

  const adjustedEnvironment = applyEffects(targetPlanet.environment, environmentModifiers);
  const { stageIndex, advancedTo } = advanceStageIndex(progress, gameplayState.stageIndex);
  const nextStage = getStageByIndex(stageIndex);
  const nextTurn = gameplayState.turn + 1;

  return {
    ...gameplayState,
    turn: nextTurn,
    stageIndex,
    stageLabel: nextStage.label,
    progress,
    environmentModifiers,
    adjustedEnvironment,
    objectiveLabel: formatObjective(nextStage, progress),
    lastOutcome: describeOutcome(action, nextStage, advancedTo),
    actions: pickThreeActions(`${system.inputSeed}:turn:${nextTurn}:stage:${nextStage.key}`, nextStage.key),
    completed: stageIndex === STAGES.length - 1 && progress[nextStage.track] >= nextStage.target,
  };
}

export function createGameplayPlanetSnapshot(planet, gameplayState) {
  if (!gameplayState || planet.index !== gameplayState.targetPlanetIndex) {
    return planet;
  }

  return {
    ...planet,
    environment: gameplayState.adjustedEnvironment,
  };
}
