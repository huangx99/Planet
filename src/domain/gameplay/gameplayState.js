import { clamp, roundTo } from "../../core/math.js";
import { createPRNG } from "../../core/random.js";
import { getParameterGuideEntries, PARAMETER_GUIDES } from "./parameterGuides.js";

const STAGES = [
  { key: "terraform", label: "行星塑形", track: "terraform", target: 4.2, objective: "先把母星压回稳定窗口，让水量、大气和地质形成可持续循环。" },
  { key: "biosphere", label: "原始生命", track: "biosphere", target: 4.4, objective: "催生有机链与基础生命，把死星推向可自我复制的世界。" },
  { key: "complexity", label: "复杂生态", track: "complexity", target: 4.8, objective: "让生态位分层、竞争与共生并存，为主导物种让路。" },
  { key: "intelligence", label: "智慧萌芽", track: "intelligence", target: 5.2, objective: "把群居、工具和秩序推到文明临界点，冲击本局终局。" },
];

const CARD_INVOCATIONS = [
  { title: "呼唤", flavor: "你呼唤", progressBonus: 0.1 },
  { title: "编织", flavor: "你编织", progressBonus: 0.05 },
  { title: "点燃", flavor: "你点燃", progressBonus: 0.18 },
  { title: "压制", flavor: "你压制", progressBonus: 0.04 },
  { title: "释放", flavor: "你释放", progressBonus: 0.14 },
  { title: "牵引", flavor: "你牵引", progressBonus: 0.1 },
  { title: "重塑", flavor: "你重塑", progressBonus: 0.16 },
  { title: "扩张", flavor: "你扩张", progressBonus: 0.12 },
  { title: "稳定", flavor: "你稳定", progressBonus: 0.08 },
  { title: "偏转", flavor: "你偏转", progressBonus: 0.06 },
  { title: "催化", flavor: "你催化", progressBonus: 0.15 },
  { title: "唤醒", flavor: "你唤醒", progressBonus: 0.2 },
];

const STAGE_FOCI = {
  terraform: [
    { title: "潮汐雨幕", flavor: "大气中的水汽开始回落成可持续的降雨。", primary: "water", secondary: "atmosphere", tempBias: -1 },
    { title: "地核脉冲", flavor: "行星内部重新活跃，板块与磁层得到补给。", primary: "geology", secondary: "magneticField", tempBias: 1 },
    { title: "磁层穹幕", flavor: "恒星风被重新挡在高空之外。", primary: "magneticField", secondary: "atmosphere", tempBias: 0 },
    { title: "云海阀门", flavor: "云层开始调节温差，但也可能积蓄温室。", primary: "atmosphere", secondary: "water", tempBias: 1 },
    { title: "寒潮释冰", flavor: "冰层融化，海岸线向外退去。", primary: "water", secondary: "lifePotential", tempBias: 2 },
    { title: "地幔换流", flavor: "深层热流带动整个世界的化学循环。", primary: "geology", secondary: "lifePotential", tempBias: 1 },
  ],
  biosphere: [
    { title: "有机尘带", flavor: "复杂分子在浅海和裂谷中沉降。", primary: "lifePotential", secondary: "water", tempBias: 0 },
    { title: "碳汇链路", flavor: "大气、海洋和岩层开始共享碳循环。", primary: "atmosphere", secondary: "lifePotential", tempBias: -1 },
    { title: "热泉母床", flavor: "海底热泉形成稳定的原始生态床。", primary: "geology", secondary: "lifePotential", tempBias: 1 },
    { title: "藻幕光井", flavor: "光合作用正在把恒星能量塞进生命网络。", primary: "lifePotential", secondary: "atmosphere", tempBias: -1 },
    { title: "浅海繁衍带", flavor: "浅海边界成为繁殖与突变的热区。", primary: "water", secondary: "lifePotential", tempBias: 0 },
    { title: "菌膜共振层", flavor: "微观协作开始替代无序扩散。", primary: "lifePotential", secondary: "magneticField", tempBias: 0 },
  ],
  complexity: [
    { title: "多细胞潮", flavor: "器官、分工和复杂结构开始出现。", primary: "lifePotential", secondary: "water", tempBias: 0 },
    { title: "捕食位阶", flavor: "竞争压力陡升，演化速度也随之飙高。", primary: "lifePotential", secondary: "temperatureC", tempBias: 1 },
    { title: "共生林冠", flavor: "更多物种以互利链条而不是单独扩张生存。", primary: "atmosphere", secondary: "lifePotential", tempBias: 0 },
    { title: "海陆边界", flavor: "边界带越复杂，生态位就越丰富。", primary: "water", secondary: "geology", tempBias: 0 },
    { title: "氧化跃迁", flavor: "气体成分正在改变整个食物网。", primary: "atmosphere", secondary: "lifePotential", tempBias: 1 },
    { title: "迁徙潮环", flavor: "季节与环境梯度开始塑造行为系统。", primary: "lifePotential", secondary: "magneticField", tempBias: -1 },
  ],
  intelligence: [
    { title: "群居火种", flavor: "主导物种开始把协作当成默认生存策略。", primary: "lifePotential", secondary: "atmosphere", tempBias: 0 },
    { title: "工具裂变", flavor: "环境不再只是舞台，而是被主动使用和改造。", primary: "geology", secondary: "lifePotential", tempBias: 1 },
    { title: "观星历法", flavor: "文明开始用天空组织记忆、秩序与生产。", primary: "magneticField", secondary: "atmosphere", tempBias: 0 },
    { title: "能源节点", flavor: "潮汐、火山和风暴被纳入长期秩序。", primary: "geology", secondary: "magneticField", tempBias: 1 },
    { title: "语言回路", flavor: "复杂符号让代际知识第一次真正沉淀。", primary: "lifePotential", secondary: "water", tempBias: 0 },
    { title: "群岛商路", flavor: "远距交流让文明开始覆盖整个行星尺度。", primary: "water", secondary: "lifePotential", tempBias: 0 },
  ],
};

const CARD_METHODS = [
  { suffix: "脉冲", flavor: "用高强度但短周期的方式改写系统。", secondaryWeight: 0.7, progressBonus: 0.18 },
  { suffix: "网络", flavor: "让多个子系统同步联动。", secondaryWeight: 0.55, progressBonus: 0.12 },
  { suffix: "回路", flavor: "把局部变化闭合成长期循环。", secondaryWeight: 0.6, progressBonus: 0.14 },
  { suffix: "跃迁", flavor: "直接推动系统跨过原本缓慢的门槛。", secondaryWeight: 0.5, progressBonus: 0.22 },
  { suffix: "折返", flavor: "先压缩变化，再在反弹中放大利益。", secondaryWeight: 0.48, progressBonus: 0.11 },
  { suffix: "汇流", flavor: "让分散的环境资源重新聚到关键区域。", secondaryWeight: 0.64, progressBonus: 0.16 },
  { suffix: "静稳", flavor: "尽量避免暴烈波动，换取更稳的收益。", secondaryWeight: 0.42, progressBonus: 0.08 },
  { suffix: "震荡", flavor: "容忍更多波动来换取更高的推进速度。", secondaryWeight: 0.74, progressBonus: 0.2 },
  { suffix: "枝化", flavor: "让一个变化分叉出多个结果。", secondaryWeight: 0.58, progressBonus: 0.15 },
  { suffix: "涌现", flavor: "压低直接控制，把复杂性留给系统自身。", secondaryWeight: 0.52, progressBonus: 0.1 },
];

const CARD_COSTS = [
  { title: "以火山税为价", flavor: "代价是火山与板块也会更躁动。", parameter: "geology", weight: 0.7, temperatureBias: 1.2, drag: 0.02 },
  { title: "以温室负担为价", flavor: "代价是温室积热会一起抬升。", parameter: "temperatureC", weight: 1, temperatureBias: 1.8, drag: 0.04 },
  { title: "以大气损耗为价", flavor: "代价是外层大气会被额外削弱。", parameter: "atmosphere", weight: 0.82, temperatureBias: 0, drag: 0.05 },
  { title: "以水库蒸发为价", flavor: "代价是水循环会被抽干一部分。", parameter: "water", weight: 0.86, temperatureBias: 0.6, drag: 0.05 },
  { title: "以磁层疲劳为价", flavor: "代价是磁场缓冲会更容易衰减。", parameter: "magneticField", weight: 0.8, temperatureBias: 0, drag: 0.04 },
  { title: "以生态脆化为价", flavor: "代价是生命网络会变得更脆弱。", parameter: "lifePotential", weight: 0.9, temperatureBias: 0, drag: 0.08 },
];

const CARD_MUTATIONS = [
  { title: "并诱发短暂寒潮", flavor: "同时会压低温度，让系统短时间收缩。", parameter: "temperatureC", amount: -4.8 },
  { title: "并抬升云海压强", flavor: "同时会把大气进一步推厚。", parameter: "atmosphere", amount: 0.55 },
  { title: "并拉高潮汐活性", flavor: "同时会提升内部加热和地质反馈。", parameter: "geology", amount: 0.45 },
  { title: "并抽空浅海边界", flavor: "同时会让浅海带缩回。", parameter: "water", amount: -0.45 },
  { title: "并释放突变窗口", flavor: "同时会提高生命跃迁潜力。", parameter: "lifePotential", amount: 0.4 },
  { title: "并加剧磁暴扰动", flavor: "同时会让磁层更不稳定。", parameter: "magneticField", amount: -0.35 },
];

const GENERATOR_SPACE =
  STAGES.reduce((sum, stage) => sum + STAGE_FOCI[stage.key].length, 0) *
  CARD_INVOCATIONS.length *
  CARD_METHODS.length *
  CARD_COSTS.length *
  CARD_MUTATIONS.length *
  37 *
  29;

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

function formatGeneratorSpace() {
  if (GENERATOR_SPACE >= 1e8) {
    return `程序化组合 > ${(GENERATOR_SPACE / 1e8).toFixed(1)} 亿`;
  }
  if (GENERATOR_SPACE >= 1e4) {
    return `程序化组合 > ${(GENERATOR_SPACE / 1e4).toFixed(1)} 万`;
  }
  return `程序化组合 ${GENERATOR_SPACE}`;
}

function summarizeParameterEffect(parameter, amount) {
  const guide = PARAMETER_GUIDES[parameter];
  const unit = parameter === "temperatureC" ? "°C" : "";
  return `${guide.label} ${amount > 0 ? "+" : ""}${roundTo(amount, 1)}${unit}`;
}

function buildActionSummary(effects, progress) {
  const positive = [];
  const negative = [];

  Object.entries(effects).forEach(([parameter, amount]) => {
    if (!amount) {
      return;
    }
    const summary = summarizeParameterEffect(parameter, amount);
    if (amount > 0) {
      positive.push(summary);
    } else {
      negative.push(summary);
    }
  });

  Object.entries(progress).forEach(([key, value]) => {
    const labels = {
      terraform: "塑形进度",
      biosphere: "生命进度",
      complexity: "生态进度",
      intelligence: "智慧进度",
    };
    const summary = `${labels[key]} +${roundTo(value, 1)}`;
    positive.push(summary);
  });

  if (!negative.length) {
    negative.push("系统代价被压到最低");
  }

  return {
    positive,
    negative,
    preview: [...positive, ...negative],
  };
}

function chooseActionComponents(rand, stageKey) {
  const focusPool = STAGE_FOCI[stageKey];
  const invocation = CARD_INVOCATIONS[Math.floor(rand() * CARD_INVOCATIONS.length)];
  const focus = focusPool[Math.floor(rand() * focusPool.length)];
  const method = CARD_METHODS[Math.floor(rand() * CARD_METHODS.length)];
  let cost = CARD_COSTS[Math.floor(rand() * CARD_COSTS.length)];
  let attempts = 0;
  while (cost.parameter === focus.primary && attempts < 8) {
    cost = CARD_COSTS[Math.floor(rand() * CARD_COSTS.length)];
    attempts += 1;
  }
  const mutation = CARD_MUTATIONS[Math.floor(rand() * CARD_MUTATIONS.length)];

  return {
    invocation,
    focus,
    method,
    cost,
    mutation,
  };
}

function buildProceduralAction(seedKey, stage, slotIndex) {
  const rand = createPRNG(`${seedKey}:${stage.key}:${slotIndex}`);
  const { invocation, focus, method, cost, mutation } = chooseActionComponents(rand, stage.key);
  const primaryMagnitude = roundTo(0.7 + rand() * 0.95, 1);
  const secondaryMagnitude = roundTo(0.25 + rand() * 0.7, 1);
  const penaltyMagnitude = roundTo(0.3 + rand() * 0.95, 1);
  const mutationScale = roundTo(0.7 + rand() * 0.8, 2);
  const progressGain = roundTo(0.82 + rand() * 0.55 + invocation.progressBonus + method.progressBonus - cost.drag, 1);
  const crossStageGain = stage.key === "intelligence" || rand() < 0.68 ? 0 : roundTo(0.15 + rand() * 0.45, 1);
  const effects = {
    temperatureC: 0,
    water: 0,
    atmosphere: 0,
    geology: 0,
    magneticField: 0,
    lifePotential: 0,
  };

  effects[focus.primary] = roundTo(effects[focus.primary] + primaryMagnitude, 1);
  effects[focus.secondary] = roundTo(effects[focus.secondary] + secondaryMagnitude * method.secondaryWeight, 1);
  effects[cost.parameter] = roundTo(effects[cost.parameter] - penaltyMagnitude * cost.weight, 1);
  effects[mutation.parameter] = roundTo(effects[mutation.parameter] + mutation.amount * mutationScale, 1);

  if (focus.tempBias) {
    effects.temperatureC = roundTo(effects.temperatureC + focus.tempBias * (1.4 + rand() * 2.4), 1);
  }
  if (cost.temperatureBias) {
    effects.temperatureC = roundTo(effects.temperatureC + cost.temperatureBias, 1);
  }

  const progress = {
    [stage.track]: progressGain,
  };

  const nextStage = STAGES.find((entry, index) => STAGES[index - 1]?.key === stage.key);
  if (nextStage && crossStageGain > 0) {
    progress[nextStage.track] = crossStageGain;
  }

  const summary = buildActionSummary(effects, progress);
  const magnitudeId = `${Math.round(primaryMagnitude * 10)}${Math.round(secondaryMagnitude * 10)}${Math.round(penaltyMagnitude * 10)}`;

  return {
    id: `${stage.key}:${slotIndex}:${focus.primary}:${cost.parameter}:${mutation.parameter}:${magnitudeId}`,
    title: `${invocation.title}${focus.title}${method.suffix}`,
    flavor: `${invocation.flavor}${focus.flavor}${method.flavor}${cost.flavor}${mutation.flavor}`,
    effects,
    progress,
    effectsPreview: summary.preview,
    positiveEffects: summary.positive,
    negativeEffects: summary.negative,
  };
}

function pickThreeActions(seedKey, stage) {
  return [0, 1, 2].map((slotIndex) => buildProceduralAction(seedKey, stage, slotIndex));
}

function getStageByIndex(stageIndex) {
  return STAGES[Math.min(STAGES.length - 1, Math.max(0, stageIndex))];
}

function formatObjective(stage, progress, turn, turnLimit) {
  const current = roundTo(progress[stage.track], 1);
  return `${stage.objective} ${current} / ${stage.target} · 剩余 ${Math.max(turnLimit - turn + 1, 0)} 回合`;
}

function determineEnding(environment, progress, stageIndex, turn, turnLimit) {
  if (environment.temperatureC <= -150) {
    return {
      status: "failed",
      title: "永冻墓园",
      description: "行星温度跌破生存窗口，海洋与大气循环一起坍缩。",
    };
  }

  if (environment.temperatureC >= 260) {
    return {
      status: "failed",
      title: "失控熔炉",
      description: "热失控吞没了水与气候，世界被迫退回炽热荒星。",
    };
  }

  if (environment.atmosphere <= 0.8 && environment.magneticField <= 1.2) {
    return {
      status: "failed",
      title: "剥离死星",
      description: "大气与磁层同时崩塌，恒星风直接洗掉了生命窗口。",
    };
  }

  if (environment.water <= 0.7 && environment.lifePotential <= 1.1 && turn >= 5) {
    return {
      status: "failed",
      title: "枯竭荒核",
      description: "水循环和生态都没有挺过开局，演化链条提前断代。",
    };
  }

  const finalStage = STAGES[STAGES.length - 1];
  if (stageIndex === STAGES.length - 1 && progress[finalStage.track] >= finalStage.target) {
    if (environment.lifePotential >= 7.6 && environment.atmosphere >= 5.2 && environment.water >= 4.6) {
      return {
        status: "completed",
        title: "文明摇篮",
        description: "母星成功穿过智慧门槛，稳定生态与早期文明同时点亮。",
      };
    }

    if (environment.geology >= 6.4 || environment.temperatureC >= 55) {
      return {
        status: "completed",
        title: "烈潮文明",
        description: "文明在更恶劣的地质和气候压力下被强行锻出来了。",
      };
    }

    return {
      status: "completed",
      title: "脆弱文明",
      description: "文明被成功点燃，但它仍然建立在一颗需要精细维持的行星上。",
    };
  }

  if (turn > turnLimit) {
    return {
      status: "failed",
      title: "演化停滞",
      description: "你耗尽了本局回合，但母星没能突破下一阶段门槛。",
    };
  }

  return null;
}

function describeOutcome(action, stage, advancedStage, ending) {
  if (ending?.status === "completed") {
    return `执行“${action.title}”后，母星达成终局：${ending.title}。${ending.description}`;
  }

  if (ending?.status === "failed") {
    return `执行“${action.title}”后，母星陷入${ending.title}。${ending.description}`;
  }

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
  const environmentModifiers = {
    temperatureC: 0,
    water: 0,
    atmosphere: 0,
    geology: 0,
    magneticField: 0,
    lifePotential: 0,
  };
  const adjustedEnvironment = applyEffects(targetPlanet.environment, environmentModifiers);
  const turnLimit = 18;

  return {
    targetPlanetIndex,
    currentStage: stage,
    turn: 1,
    turnLimit,
    stageIndex: 0,
    stageLabel: stage.label,
    targetPlanetName: targetPlanet.name,
    progress,
    environmentModifiers,
    adjustedEnvironment,
    objectiveLabel: formatObjective(stage, progress, 1, turnLimit),
    lastOutcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}。`,
    actions: pickThreeActions(`${system.inputSeed}:turn:1`, stage),
    parameterGuides: getParameterGuideEntries(adjustedEnvironment),
    generatorSpaceLabel: formatGeneratorSpace(),
    status: "active",
    outcome: `玩家母星 ${targetPlanet.name} 已进入${stage.label}。`,
    resultTitle: "",
    resultDescription: "",
  };
}

export function applyGameplayAction(system, gameplayState, actionId) {
  if (!gameplayState || gameplayState.status !== "active") {
    return gameplayState;
  }

  const targetPlanet = system.planets[gameplayState.targetPlanetIndex];
  const stage = getStageByIndex(gameplayState.stageIndex);
  const action = gameplayState.actions.find((entry) => entry.id === actionId);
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
  const ending = determineEnding(adjustedEnvironment, progress, stageIndex, nextTurn, gameplayState.turnLimit);
  const status = ending?.status ?? "active";
  const resultTitle = ending?.title ?? "";
  const resultDescription = ending?.description ?? "";

  return {
    ...gameplayState,
    currentStage: status === "active" ? nextStage : null,
    turn: nextTurn,
    stageIndex,
    stageLabel: status === "active" ? nextStage.label : resultTitle,
    progress,
    environmentModifiers,
    adjustedEnvironment,
    objectiveLabel:
      status === "active"
        ? formatObjective(nextStage, progress, nextTurn, gameplayState.turnLimit)
        : `${resultTitle} · ${resultDescription}`,
    lastOutcome: describeOutcome(action, nextStage, advancedTo, ending),
    actions: status === "active" ? pickThreeActions(`${system.inputSeed}:turn:${nextTurn}`, nextStage) : [],
    parameterGuides: getParameterGuideEntries(adjustedEnvironment),
    generatorSpaceLabel: formatGeneratorSpace(),
    status,
    outcome: describeOutcome(action, nextStage, advancedTo, ending),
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
