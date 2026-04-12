import { roundTo } from "../../core/math.js";
import { createPRNG } from "../../core/random.js";

const HIGH = "high";
const LOW = "low";
const BAND = "band";
const MAX_EVOLUTION_DEPTH = 10;
const VARIANT_TOKENS = [
  "玄",
  "曜",
  "岚",
  "烬",
  "霁",
  "澜",
  "穹",
  "棘",
  "渊",
  "星",
  "霜",
  "潮",
  "焰",
  "陵",
  "镜",
  "脊",
  "弧",
  "泽",
  "曙",
  "壳",
  "湾",
  "礁",
  "矢",
  "羽",
  "砂",
  "岳",
  "钛",
  "弦",
  "雾",
  "辉",
  "塔",
  "核",
];
const ADAPTATION_KEYS = ["temperatureC", "water", "atmosphere", "geology", "magneticField", "lifePotential"];
const ADAPTATION_LABELS = {
  temperatureC: "温度适应",
  water: "水循环适应",
  atmosphere: "大气适应",
  geology: "地质适应",
  magneticField: "磁场适应",
  lifePotential: "生境适应",
};

function createEmptyAdaptationProfile() {
  return ADAPTATION_KEYS.reduce((profile, key) => {
    profile[key] = 0;
    return profile;
  }, {});
}

function adaptationPressure(key, environment) {
  const value = environment[key] ?? 0;

  if (key === "temperatureC") {
    return Math.max(0, Math.abs(value) - 28) / 92;
  }
  if (key === "water") {
    return value < 2.8 ? (2.8 - value) / 3.6 : value > 7.6 ? (value - 7.6) / 3.2 : 0.08;
  }
  if (key === "atmosphere") {
    return value < 2.8 ? (2.8 - value) / 3.2 : value > 7.6 ? (value - 7.6) / 3.2 : 0.06;
  }
  if (key === "geology") {
    return value < 2.2 ? (2.2 - value) / 3 : value > 7.4 ? (value - 7.4) / 2.6 : 0.04;
  }
  if (key === "magneticField") {
    return value < 2.8 ? (2.8 - value) / 3 : value > 7.8 ? (value - 7.8) / 2.4 : 0.04;
  }
  if (key === "lifePotential") {
    return value < 3.8 ? (3.8 - value) / 3.8 : value > 7.8 ? (value - 7.8) / 2.2 : 0.08;
  }
  return 0;
}

function selectAdaptiveKey(lineage, environment, node, evolutionLevel, turn = 0) {
  const profile = lineage.adaptationProfile ?? createEmptyAdaptationProfile();
  const random = createPRNG(`${lineage.id}:adapt:${evolutionLevel}:${turn}`);
  const entries = ADAPTATION_KEYS.map((key) => {
    const primaryBoost = node.primaryKeys?.includes(key) ? 0.42 : 0;
    const secondaryBoost = node.secondaryKeys?.includes(key) ? 0.18 : 0;
    const targetBoost = node.envTargets?.some((target) => target.key === key) ? 0.26 : 0;
    const existingPenalty = (profile[key] ?? 0) * 0.14;
    const score = adaptationPressure(key, environment) + primaryBoost + secondaryBoost + targetBoost - existingPenalty + random() * 0.04;
    return { key, score };
  }).sort((left, right) => right.score - left.score);

  return entries[0]?.key ?? "lifePotential";
}

function dominantAdaptationKeyFromProfile(profile) {
  return ADAPTATION_KEYS.slice().sort((left, right) => (profile[right] ?? 0) - (profile[left] ?? 0))[0] ?? null;
}

function getEvolutionConfig(source) {
  return source?.evolution ?? source ?? {};
}

function getEvolutionFamilies(source) {
  return getEvolutionConfig(source).families ?? [];
}

function getEvolutionDepth(source) {
  return Math.min(getEvolutionConfig(source).maxDepth ?? MAX_EVOLUTION_DEPTH, MAX_EVOLUTION_DEPTH);
}

function getRootFamilyIndexes(source) {
  const families = getEvolutionFamilies(source);
  const fallback = families.length > 1 ? [0, 1] : [0, 0];
  return getEvolutionConfig(source).rootFamilyIndexes ?? fallback;
}

function scoreTarget(value, target) {
  if (target.mode === HIGH) {
    return value >= target.min ? 1 : Math.max(0, value / Math.max(target.min, 0.1));
  }

  if (target.mode === LOW) {
    return value <= target.max ? 1 : Math.max(0, 1 - (value - target.max) / Math.max(Math.abs(target.max), 1));
  }

  if (value >= target.min && value <= target.max) {
    return 1;
  }

  if (value < target.min) {
    return Math.max(0, 1 - (target.min - value) / Math.max(Math.abs(target.min), 1));
  }

  return Math.max(0, 1 - (value - target.max) / Math.max(Math.abs(10 - target.max), 1));
}

function hashDirections(directions) {
  return directions.reduce((hash, direction, index) => ((hash * 33) + (direction === "left" ? index + 7 : index + 19)) % 32768, 17);
}

function pickToken(pool, index, fallback = "") {
  if (!pool?.length) {
    return fallback;
  }

  return pool[index % pool.length] ?? fallback;
}

function clipText(value, length = 1, fallback = "") {
  const clipped = Array.from(value ?? "").slice(0, length).join("");
  return clipped || fallback;
}

function phaseKeyForDepth(depth, maxDepth) {
  if (depth <= Math.max(2, Math.floor(maxDepth * 0.3))) {
    return "microbe";
  }
  if (depth <= Math.max(5, Math.floor(maxDepth * 0.6))) {
    return "fauna";
  }
  if (depth <= Math.max(7, Math.floor(maxDepth * 0.8))) {
    return "sapient";
  }
  return "astral";
}

function phaseMarkerForKey(phaseKey) {
  return {
    microbe: "胞",
    fauna: "兽",
    sapient: "民",
    astral: "裔",
  }[phaseKey] ?? "体";
}

function formKeyForPhase(phaseKey) {
  return {
    microbe: "microbe",
    fauna: "fauna",
    sapient: "sapient",
    astral: "starfaring",
  }[phaseKey] ?? "microbe";
}

function formLabelForPhase(family, phaseKey, habitatToken) {
  const familyLabel = family.label?.replace("线", "") ?? "异形";
  if (phaseKey === "microbe") {
    return `${habitatToken}${familyLabel}菌群`;
  }
  if (phaseKey === "fauna") {
    return `${habitatToken}${familyLabel}异兽`;
  }
  if (phaseKey === "sapient") {
    return `${habitatToken}${familyLabel}智族`;
  }
  return `${habitatToken}${familyLabel}星裔`;
}

function trophicRoleForPhase(family, phaseKey) {
  if (phaseKey === "microbe") {
    if (family.trophicRoleKey === "producer") {
      return "producer";
    }
    if (family.trophicRoleKey === "symbiont") {
      return "symbiont";
    }
    return "microbe";
  }
  if (phaseKey === "fauna") {
    if (family.trophicRoleKey === "predator" || family.trophicRoleKey === "apex") {
      return family.trophicRoleKey;
    }
    if (family.trophicRoleKey === "sapient") {
      return "grazer";
    }
    return family.trophicRoleKey ?? "grazer";
  }
  if (phaseKey === "sapient" || phaseKey === "astral") {
    return "sapient";
  }
  return family.trophicRoleKey ?? "microbe";
}

function branchPointForParent(source, parentDirections, parentFamilyIndex = null) {
  const families = getEvolutionFamilies(source);
  if (!families.length) {
    return [0, 0];
  }

  if (parentFamilyIndex === null || !parentDirections.length) {
    const root = getRootFamilyIndexes(source);
    return [
      Math.min(root[0] ?? 0, families.length - 1),
      Math.min(root[1] ?? Math.min(1, families.length - 1), families.length - 1),
    ];
  }

  const hash = hashDirections(parentDirections);
  const shift = 1 + ((hash + parentDirections.length) % Math.max(families.length - 1, 1));
  const alternateFamilyIndex = (parentFamilyIndex + shift) % families.length;

  if ((hash + parentDirections.length) % 2 === 0) {
    return [parentFamilyIndex, alternateFamilyIndex];
  }

  return [alternateFamilyIndex, parentFamilyIndex];
}

function buildNode(source, parentDirections, direction, familyIndex) {
  const config = getEvolutionConfig(source);
  const families = getEvolutionFamilies(source);
  const directions = [...parentDirections, direction];
  const depth = directions.length;
  const maxDepth = getEvolutionDepth(source);
  const family = families[familyIndex] ?? families[0] ?? {};
  const pathHash = hashDirections(directions);
  const phaseKey = phaseKeyForDepth(depth, maxDepth);
  const phasePool = family.phases?.[phaseKey] ?? [];
  const phaseSeed = pickToken(phasePool, pathHash, phaseMarkerForKey(phaseKey));
  const familyStem = clipText(pickToken(family.titleTokens, pathHash, family.label?.replace("线", "")), 1, "异");
  const variantA = pickToken(VARIANT_TOKENS, pathHash, "玄");
  const variantB = pickToken(VARIANT_TOKENS, Math.floor(pathHash / VARIANT_TOKENS.length), "曜");
  const pathKey = directions.map((entry) => entry[0]).join("");

  return {
    key: `path:${pathKey}`,
    depth,
    direction,
    pathKey,
    familyIndex,
    familyKey: family.key,
    familyLabel: family.label,
    familySummary: family.summary,
    choiceLabel: family.label ?? "未定向",
    label: family.label ?? "未定向",
    name: `${config.basePrefix ?? ""}${variantA}${variantB}${familyStem}`,
    title: clipText(phaseSeed, 2, phaseMarkerForKey(phaseKey)),
    formKey: formKeyForPhase(phaseKey),
    formLabel: formLabelForPhase(family, phaseKey, config.habitatToken ?? "异域"),
    formSummary:
      phaseKey === "microbe"
        ? `${config.speciesName ?? "该谱系"} 仍处于微观生境，当前分叉偏向 ${family.label ?? "未知路线"}。`
        : phaseKey === "fauna"
          ? `${config.speciesName ?? "该谱系"} 已进入大型生命阶段，开始用 ${family.label ?? "当前路线"} 争夺生态位。`
          : phaseKey === "sapient"
            ? `${config.speciesName ?? "该谱系"} 已形成稳定智慧结构，路线重心是 ${family.label ?? "当前路线"}。`
            : `${config.speciesName ?? "该谱系"} 已迈入星际生命阶段，并保留 ${family.label ?? "当前路线"} 的核心特征。`,
    summary: `${config.speciesName ?? "该谱系"} 在深度 ${depth} 进入 ${family.label ?? "未知路线"} 分支，当前路径 ${pathKey.toUpperCase()}。`,
    trophicRoleKey: trophicRoleForPhase(family, phaseKey),
    envTargets: family.envTargets ?? [],
    statWeights: family.statWeights ?? {},
    preferredStat: family.preferredStat ?? null,
    civilizationStat: family.civilizationStat ?? null,
    primaryKeys: family.primaryKeys ?? [],
    secondaryKeys: family.secondaryKeys ?? [],
    costKeys: family.costKeys ?? [],
    titleTokens: family.titleTokens ?? [],
    operationTitles: family.operationTitles ?? {},
    operationWeights: family.operationWeights ?? {},
    flavor: family.summary ?? "",
  };
}

function resolveNodeByDirections(source, directions) {
  if (!directions.length) {
    return null;
  }

  let parentDirections = [];
  let parentFamilyIndex = null;
  let node = null;

  directions.forEach((direction) => {
    const [leftFamilyIndex, rightFamilyIndex] = branchPointForParent(source, parentDirections, parentFamilyIndex);
    const familyIndex = direction === "right" ? rightFamilyIndex : leftFamilyIndex;
    node = buildNode(source, parentDirections, direction, familyIndex);
    parentDirections = [...parentDirections, direction];
    parentFamilyIndex = familyIndex;
  });

  return node;
}

function resolveBranchPoint(source, parentDirections) {
  const parentNode = resolveNodeByDirections(source, parentDirections);
  const [leftFamilyIndex, rightFamilyIndex] = branchPointForParent(source, parentDirections, parentNode?.familyIndex ?? null);
  return {
    depth: parentDirections.length + 1,
    left: buildNode(source, parentDirections, "left", leftFamilyIndex),
    right: buildNode(source, parentDirections, "right", rightFamilyIndex),
  };
}

function nodeDelta(node, lineage, { environment, action, stageIndex }) {
  let score = 0;

  (node.envTargets ?? []).forEach((target) => {
    score += scoreTarget(environment[target.key] ?? 0, target) * (target.weight ?? 0);
  });

  Object.entries(node.statWeights ?? {}).forEach(([key, weight]) => {
    score += ((lineage[key] ?? 0) / 10) * weight;
  });

  if ((action?.focusLineageId ?? null) === lineage.id) {
    score += 0.14;
  }
  if ((action?.focusNicheKey ?? null) === lineage.nicheKey) {
    score += 0.08;
  }
  if ((action?.lineageEffects?.[node.preferredStat] ?? 0) > 0) {
    score += (action.lineageEffects[node.preferredStat] ?? 0) * 0.22;
  }
  if (node.civilizationStat && (action?.civilizationEffects?.[node.civilizationStat] ?? 0) > 0) {
    score += (action.civilizationEffects[node.civilizationStat] ?? 0) * 0.18;
  }

  (node.primaryKeys ?? []).forEach((key) => {
    if ((action?.effects?.[key] ?? 0) > 0) {
      score += (action.effects[key] ?? 0) * 0.08;
    }
  });

  if (node.preferredStat === "resilience" && lineage.extinctionRiskLabel === "灭绝警报") {
    score += 0.12;
  }
  if (node.preferredStat === "technology" && stageIndex >= 4) {
    score += 0.12;
  }
  if (node.preferredStat === "cognition" && stageIndex >= 3) {
    score += 0.1;
  }
  if (node.trophicRoleKey === "producer" && (environment.water ?? 0) >= 5) {
    score += 0.08;
  }
  if (["predator", "apex"].includes(node.trophicRoleKey) && (lineage.populationDelta ?? 0) >= 4) {
    score += 0.08;
  }

  return roundTo(score, 2);
}

function evolutionThreshold(level) {
  return roundTo(1.1 + level * 0.26, 2);
}

function currentPath(lineage) {
  return Array.isArray(lineage.evolutionPath) ? lineage.evolutionPath : [];
}

function currentDirections(lineage) {
  return currentPath(lineage).map((entry) => entry.direction).filter(Boolean);
}

export function getEvolutionThreshold(level) {
  return evolutionThreshold(level);
}

export function createInitialEvolutionState(source = null) {
  return {
    evolutionBranchKey: null,
    evolutionBranchLabel: "原生型",
    evolutionBranchSummary: "这条谱系还没有形成稳定的定向进化路径。",
    evolutionLevel: 0,
    evolutionProgress: 0,
    nextEvolutionThreshold: evolutionThreshold(0),
    evolutionProgressRatio: 0,
    evolutionLevels: [],
    evolutionMaxDepth: getEvolutionDepth(source),
    evolutionPath: [],
    adaptationProfile: createEmptyAdaptationProfile(),
    adaptationHistory: [],
    dominantAdaptationKey: null,
    dominantAdaptationLabel: "尚未形成",
    fullEvolution: false,
  };
}

function buildEvolutionStateSnapshot({
  source,
  evolutionLevel,
  evolutionProgress,
  evolutionPath,
  adaptationProfile,
  adaptationHistory,
  fullEvolution,
}) {
  const maxDepth = getEvolutionDepth(source);
  const currentNode = evolutionPath[evolutionLevel - 1] ?? null;
  const nextEvolutionThreshold = evolutionLevel >= maxDepth ? 0 : evolutionThreshold(evolutionLevel);
  const evolutionProgressRatio =
    nextEvolutionThreshold <= 0 ? 1 : roundTo(Math.min(evolutionProgress / nextEvolutionThreshold, 1), 2);
  const dominantAdaptationKey = dominantAdaptationKeyFromProfile(adaptationProfile);

  return {
    evolutionBranchKey: currentNode?.key ?? null,
    evolutionBranchLabel: currentNode?.choiceLabel ?? "原生型",
    evolutionBranchSummary: currentNode?.summary ?? "这条谱系还没有形成稳定的定向进化路径。",
    evolutionLevel,
    evolutionProgress,
    nextEvolutionThreshold,
    evolutionProgressRatio,
    evolutionLevels: [],
    evolutionMaxDepth: maxDepth,
    evolutionPath,
    adaptationProfile,
    adaptationHistory,
    dominantAdaptationKey,
    dominantAdaptationLabel: dominantAdaptationKey ? ADAPTATION_LABELS[dominantAdaptationKey] : "尚未形成",
    fullEvolution,
  };
}

function chooseEvolutionNode(lineage, context, evolutionPath, preferredDirection = null) {
  const parentDirections = evolutionPath.map((entry) => entry.direction);
  const branchPoint = resolveBranchPoint(lineage, parentDirections);
  const leftScore = nodeDelta(branchPoint.left, lineage, context);
  const rightScore = nodeDelta(branchPoint.right, lineage, context);

  if (preferredDirection === "left") {
    return branchPoint.left;
  }
  if (preferredDirection === "right") {
    return branchPoint.right;
  }

  return rightScore > leftScore ? branchPoint.right : branchPoint.left;
}

export function getEvolutionBranch(source, branchKey) {
  if (!branchKey) {
    return null;
  }

  return currentPath(source).find((entry) => entry.key === branchKey) ?? null;
}

export function getEvolutionNode(lineage, level = lineage?.evolutionLevel ?? 0) {
  if (!level || level <= 0) {
    return null;
  }

  return currentPath(lineage)[level - 1] ?? null;
}

export function buildEvolutionTreeView(lineage) {
  if (!getEvolutionFamilies(lineage).length) {
    return [];
  }

  const maxDepth = getEvolutionDepth(lineage);
  const directions = currentDirections(lineage);

  return Array.from({ length: maxDepth }, (_, index) => {
    const depth = index + 1;
    const chosen = directions[index] ?? null;
    const available = depth <= directions.length + 1;
    const parentDirections = directions.slice(0, Math.max(0, depth - 1));
    const branchPoint = available ? resolveBranchPoint(lineage, parentDirections) : null;

    return {
      depth,
      chosen,
      current: depth === Math.min((lineage.evolutionLevel ?? 0) + 1, maxDepth),
      unlocked: depth <= (lineage.evolutionLevel ?? 0),
      available,
      left: branchPoint
        ? {
            ...branchPoint.left,
            selected: chosen === "left",
          }
        : null,
      right: branchPoint
        ? {
            ...branchPoint.right,
            selected: chosen === "right",
          }
        : null,
    };
  });
}

export function advanceEvolutionState(lineage, context) {
  const maxDepth = getEvolutionDepth(lineage);
  if (maxDepth <= 0 || !getEvolutionFamilies(lineage).length) {
    return createInitialEvolutionState();
  }

  let evolutionLevel = lineage.evolutionLevel ?? 0;
  const population = lineage.population ?? 0;
  const resilience = lineage.resilience ?? 0;
  const vitality = lineage.vitality ?? 0;
  const complexity = lineage.complexity ?? 0;
  const cognition = lineage.cognition ?? 0;
  const technology = lineage.technology ?? 0;
  const stabilityBonus = (lineage.populationDelta ?? 0) >= 0 ? 0.04 : 0;
  const survivalGain =
    0.04 +
    Math.max(0, population - 8) * 0.004 +
    Math.max(0, resilience - 2.4) * 0.018 +
    Math.max(0, vitality - 2.8) * 0.022 +
    Math.max(0, complexity - 3.4) * 0.026 +
    Math.max(0, cognition - 4.4) * 0.03 +
    Math.max(0, technology - 4.8) * 0.03 +
    stabilityBonus * 0.5;
  let evolutionProgress = roundTo(
    (lineage.evolutionProgress ?? 0) +
      survivalGain +
      ((context.action?.focusLineageId === lineage.id) ? 0.05 : 0) +
      ((lineage.populationDelta ?? 0) >= 4 ? 0.04 : 0),
    2,
  );
  const evolutionPath = [...currentPath(lineage)];
  const adaptationProfile = { ...createEmptyAdaptationProfile(), ...(lineage.adaptationProfile ?? {}) };
  const adaptationHistory = [...(lineage.adaptationHistory ?? [])];
  let fullEvolution = lineage.fullEvolution ?? false;

  if (context.progressOnly ?? false) {
    return buildEvolutionStateSnapshot({
      source: lineage,
      evolutionLevel,
      evolutionProgress,
      evolutionPath,
      adaptationProfile,
      adaptationHistory,
      fullEvolution,
    });
  }

  while (evolutionLevel < maxDepth && evolutionProgress >= evolutionThreshold(evolutionLevel)) {
    const chosenNode = chooseEvolutionNode(lineage, context, evolutionPath);

    evolutionProgress = roundTo(evolutionProgress - evolutionThreshold(evolutionLevel), 2);
    evolutionLevel += 1;
    evolutionPath.push(chosenNode);
    const adaptationKey = selectAdaptiveKey(lineage, context.environment ?? {}, chosenNode, evolutionLevel, context.turn ?? 0);
    adaptationProfile[adaptationKey] = Math.min((adaptationProfile[adaptationKey] ?? 0) + 1, 6);
    adaptationHistory.push({
      level: evolutionLevel,
      key: adaptationKey,
      label: ADAPTATION_LABELS[adaptationKey],
      nodeName: chosenNode.name,
      branchLabel: chosenNode.choiceLabel ?? chosenNode.label ?? "未定向",
    });
    if ((context.forceFullEvolution ?? false) && evolutionLevel >= 1) {
      fullEvolution = true;
    }
  }

  return buildEvolutionStateSnapshot({
    source: lineage,
    evolutionLevel,
    evolutionProgress,
    evolutionPath,
    adaptationProfile,
    adaptationHistory,
    fullEvolution,
  });
}

export function evolveLineageState(lineage, context = {}, options = {}) {
  const maxDepth = getEvolutionDepth(lineage);
  if (maxDepth <= 0 || !getEvolutionFamilies(lineage).length) {
    return createInitialEvolutionState(lineage);
  }

  let evolutionLevel = lineage.evolutionLevel ?? 0;
  let evolutionProgress = roundTo(lineage.evolutionProgress ?? 0, 2);
  const evolutionPath = [...currentPath(lineage)];
  const adaptationProfile = { ...createEmptyAdaptationProfile(), ...(lineage.adaptationProfile ?? {}) };
  const adaptationHistory = [...(lineage.adaptationHistory ?? [])];
  let fullEvolution = options.fullEvolution ?? lineage.fullEvolution ?? false;
  let remainingLevels = Math.max(1, options.levels ?? 1);

  while (remainingLevels > 0 && evolutionLevel < maxDepth && evolutionProgress >= evolutionThreshold(evolutionLevel)) {
    const chosenNode = chooseEvolutionNode(lineage, context, evolutionPath, options.preferredDirection ?? null);
    const adaptationKey = selectAdaptiveKey(lineage, context.environment ?? {}, chosenNode, evolutionLevel + 1, context.turn ?? 0);

    evolutionProgress = roundTo(evolutionProgress - evolutionThreshold(evolutionLevel), 2);
    evolutionLevel += 1;
    evolutionPath.push(chosenNode);
    adaptationProfile[adaptationKey] = Math.min((adaptationProfile[adaptationKey] ?? 0) + 1, 6);
    adaptationHistory.push({
      level: evolutionLevel,
      key: adaptationKey,
      label: ADAPTATION_LABELS[adaptationKey],
      nodeName: chosenNode.name,
      branchLabel: chosenNode.choiceLabel ?? chosenNode.label ?? "未定向",
    });
    remainingLevels -= 1;
  }

  return buildEvolutionStateSnapshot({
    source: lineage,
    evolutionLevel,
    evolutionProgress,
    evolutionPath,
    adaptationProfile,
    adaptationHistory,
    fullEvolution,
  });
}
