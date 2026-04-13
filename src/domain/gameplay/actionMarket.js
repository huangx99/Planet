import { clamp } from "../../core/math.js";
import { createPRNG } from "../../core/random.js";
import { generateActionCandidates } from "./actionGenerator.js";
import { getAvailableProgressionNodes, getProgressionPassives, getProgressionNode, getRoutePriorities } from "./progressionTrees.js";

const MARKET_SIZE = 6;
const MAX_LOCKED_OFFERS = 2;
const SHORTLIST_SIZE = 6;

function sumMagnitude(values = []) {
  return values.reduce((sum, value) => sum + Math.abs(value ?? 0), 0);
}

function inferMarketFamily(candidate) {
  if (candidate.unlockNodeTree) {
    return candidate.unlockNodeTree;
  }
  if (["planet", "environment"].includes(candidate.cardSourceKey)) {
    return "basic";
  }
  if (["evolution", "lineage"].includes(candidate.cardSourceKey)) {
    return "life";
  }
  if (
    (candidate.progress?.interstellar ?? 0) > 0 ||
    (candidate.civilizationEffects?.science ?? 0) > 0.25 ||
    (candidate.civilizationEffects?.industry ?? 0) > 0.25 ||
    (candidate.civilizationEffects?.astral ?? 0) > 0.25
  ) {
    return "technology";
  }
  if (candidate.cardSourceKey === "civilization" || (candidate.civilizationEffects?.cohesion ?? 0) > 0.2) {
    return "civilization";
  }
  return "life";
}

function familyLabel(family) {
  return {
    basic: "基础卡",
    life: "生命卡",
    civilization: "文明卡",
    technology: "科技卡",
  }[family] ?? "世界卡";
}

function countActiveLineages(lineages = []) {
  return lineages.filter((lineage) => !lineage.extinct && (lineage.population ?? 0) > 0).length;
}

function computeStarEnergyCost(candidate, stageIndex, unlockNode = null) {
  const baseCost = {
    planet: 2,
    environment: 2,
    evolution: 3,
    lineage: 4,
    civilization: 5,
  }[candidate.cardSourceKey] ?? 3;
  const magnitude =
    sumMagnitude(Object.values(candidate.effects ?? {})) * 0.35 +
    sumMagnitude(Object.values(candidate.progress ?? {})) * 0.55 +
    sumMagnitude(Object.values(candidate.civilizationEffects ?? {})) * 0.85 +
    sumMagnitude(Object.values(candidate.lineageEffects ?? {})) * 0.5 +
    (candidate.effectBundle?.mechanics?.length ?? 0) * 0.28;
  return Math.round(clamp(baseCost + magnitude + stageIndex * 0.25 + (unlockNode ? 1 : 0), 1, 12));
}

function candidateBiasScore(candidate, progressionPassives) {
  return (
    (progressionPassives.marketBiases.source[candidate.cardSourceKey] ?? 0) +
    Object.entries(candidate.civilizationEffects ?? {}).reduce((sum, [key, value]) => sum + (value > 0 ? (progressionPassives.marketBiases.civilization[key] ?? 0) : 0), 0) +
    Object.entries(candidate.effects ?? {}).reduce((sum, [key, value]) => sum + (value > 0 ? (progressionPassives.marketBiases.environment[key] ?? 0) : 0), 0)
  );
}

function nodeMatchScore(candidate, node, progressionPassives) {
  const focus = node.focus ?? {};
  let score = candidate.drawWeight + candidateBiasScore(candidate, progressionPassives);
  if ((focus.sourceKeys ?? []).includes(candidate.cardSourceKey)) {
    score += 2.2;
  }
  if (focus.civilizationKey && (candidate.civilizationEffects?.[focus.civilizationKey] ?? 0) > 0) {
    score += 2.8 + (candidate.civilizationEffects?.[focus.civilizationKey] ?? 0) * 2;
  }
  if (focus.environmentKey && (candidate.effects?.[focus.environmentKey] ?? 0) > 0) {
    score += 1.6 + (candidate.effects?.[focus.environmentKey] ?? 0);
  }
  if ((focus.progressKeys ?? []).some((key) => (candidate.progress?.[key] ?? 0) > 0)) {
    score += 1.6;
  }
  return score;
}

function routeFocusScore(candidate, routePriorities) {
  const routeWeights = [...(routePriorities.civilization ?? []), ...(routePriorities.technology ?? [])];
  return routeWeights.reduce((score, route, index) => {
    const weight = Math.max(1.1 - index * 0.2, 0.32) * Math.max(route.count, 1);
    if (route.branch === "cohesion") {
      if ((candidate.civilizationEffects?.cohesion ?? 0) > 0) {
        score += 2.2 * weight;
      }
      if ((candidate.progress?.civilization ?? 0) > 0) {
        score += 1.1 * weight;
      }
    } else if (route.branch === "ecology") {
      if ((candidate.effects?.lifePotential ?? 0) > 0 || (candidate.effects?.water ?? 0) > 0 || (candidate.effects?.atmosphere ?? 0) > 0) {
        score += 2.1 * weight;
      }
    } else if (route.branch === "expansion" || route.branch === "astral") {
      if ((candidate.civilizationEffects?.astral ?? 0) > 0 || (candidate.progress?.interstellar ?? 0) > 0) {
        score += 2.4 * weight;
      }
    } else if (route.branch === "industry") {
      if ((candidate.civilizationEffects?.industry ?? 0) > 0 || (candidate.effects?.geology ?? 0) > 0) {
        score += 2.1 * weight;
      }
    } else if (route.branch === "science") {
      if ((candidate.civilizationEffects?.science ?? 0) > 0 || (candidate.progress?.intelligence ?? 0) > 0 || (candidate.progress?.interstellar ?? 0) > 0) {
        score += 2.2 * weight;
      }
    }
    return score;
  }, 0);
}

function familyPreferenceScore(candidate, stageIndex, lineages = [], civilization = {}) {
  const family = inferMarketFamily(candidate);
  const activeLineages = countActiveLineages(lineages);
  const civilizationTotal =
    (civilization?.cohesion ?? 0) +
    (civilization?.science ?? 0) +
    (civilization?.industry ?? 0) +
    (civilization?.astral ?? 0);

  if (stageIndex <= 0) {
    return { basic: 1.4, life: -1.2, civilization: -2.4, technology: -2.8 }[family] ?? 0;
  }

  if (stageIndex === 1) {
    return {
      basic: activeLineages ? 0.2 : 0.8,
      life: activeLineages ? 1.8 : 1.1,
      civilization: -1.4,
      technology: -1.8,
    }[family] ?? 0;
  }

  if (stageIndex === 2) {
    return {
      basic: activeLineages ? -0.1 : 0.5,
      life: activeLineages ? 1.4 : 0.8,
      civilization: civilizationTotal >= 1 ? 0.4 : -0.8,
      technology: -1,
    }[family] ?? 0;
  }

  if (stageIndex === 3) {
    return {
      basic: -0.2,
      life: activeLineages ? 0.9 : 0.2,
      civilization: 1.5,
      technology: 0.4,
    }[family] ?? 0;
  }

  return {
    basic: -0.35,
    life: activeLineages ? 0.5 : -0.1,
    civilization: 1,
    technology: 1.8,
  }[family] ?? 0;
}

function decorateOffer(candidate, { marketFamily, unlockNode = null, stageIndex }) {
  const starEnergyCost = computeStarEnergyCost(candidate, stageIndex, unlockNode);
  const positiveEffects = [...(candidate.positiveEffects ?? [])];
  let title = candidate.title;
  let cardSubtitle = candidate.cardSubtitle;
  let contextSummary = candidate.contextSummary;

  if (unlockNode) {
    title = unlockNode.label;
    cardSubtitle = `${unlockNode.treeLabel}项目 · ${familyLabel(marketFamily)} · ${candidate.cardSourceLabel}`;
    contextSummary = `购入后点亮${unlockNode.treeLabel}：${unlockNode.label}。${unlockNode.description} ${candidate.contextSummary}`;
    positiveEffects.unshift(`点亮${unlockNode.treeLabel}·${unlockNode.label}`);
  }

  return {
    ...candidate,
    title,
    cardSubtitle,
    contextSummary,
    positiveEffects,
    marketFamily,
    marketFamilyLabel: familyLabel(marketFamily),
    starEnergyCost,
    unlockNodeId: unlockNode?.id ?? null,
    unlockNodeTree: unlockNode?.tree ?? null,
    unlockNodeLabel: unlockNode?.label ?? null,
    unlockNodeDescription: unlockNode?.description ?? null,
  };
}

function ensureAffordableOffer(offers, economy) {
  const currentEnergy = economy?.starEnergy ?? 0;
  if (!offers.length || currentEnergy <= 0 || offers.some((offer) => (offer.starEnergyCost ?? 0) <= currentEnergy)) {
    return offers;
  }

  const cheapestIndex = offers.reduce((bestIndex, offer, index, list) => {
    if (bestIndex < 0) {
      return index;
    }
    return (offer.starEnergyCost ?? 99) < (list[bestIndex].starEnergyCost ?? 99) ? index : bestIndex;
  }, -1);
  if (cheapestIndex < 0) {
    return offers;
  }

  const discountedOffer = {
    ...offers[cheapestIndex],
    starEnergyCost: currentEnergy,
    contextSummary: `星能低压保底已触发，当前项目临时压缩到 ${currentEnergy} 星能。${offers[cheapestIndex].contextSummary}`,
    positiveEffects: [`低星能保底：当前可用 ${currentEnergy} 星能时仍可执行`, ...(offers[cheapestIndex].positiveEffects ?? [])].slice(0, 6),
  };
  return offers.map((offer, index) => (index === cheapestIndex ? discountedOffer : offer));
}

function pickCandidate(pool, usedIds, usedTitles, rand, filterFn = null, scorer = null, allowUsedTitles = false) {
  const candidates = pool.filter(
    (candidate) => !usedIds.has(candidate.id) && (allowUsedTitles || !usedTitles.has(candidate.title)) && (!filterFn || filterFn(candidate)),
  );
  if (!candidates.length) {
    return null;
  }
  if (scorer) {
    const ranked = [...candidates]
      .map((candidate) => ({ candidate, score: scorer(candidate) }))
      .sort((left, right) => right.score - left.score || right.candidate.drawWeight - left.candidate.drawWeight)
      .slice(0, Math.min(SHORTLIST_SIZE, candidates.length));
    const minimumScore = ranked.reduce((min, entry) => Math.min(min, entry.score), Number.POSITIVE_INFINITY);
    const totalWeight = ranked.reduce((sum, entry) => sum + Math.max(0.18, entry.score - minimumScore + 0.35), 0);
    let cursor = rand() * totalWeight;

    for (const entry of ranked) {
      cursor -= Math.max(0.18, entry.score - minimumScore + 0.35);
      if (cursor <= 0) {
        return entry.candidate;
      }
    }

    return ranked[0]?.candidate ?? null;
  }
  const ranked = [...candidates].sort((left, right) => right.drawWeight - left.drawWeight);
  return ranked[Math.floor(rand() * Math.min(ranked.length, 3))] ?? ranked[0] ?? null;
}

export function buildActionMarket(seedKey, stage, worldModel, stageIndex, {
  environment,
  lineages,
  targetPlanetName,
  civilization,
  progressionState,
  guideSet,
  economy = null,
  lockedOffers = [],
}) {
  const candidatePool = generateActionCandidates(seedKey, stage, worldModel, stageIndex, {
    environment,
    lineages,
    targetPlanetName,
    civilization,
    guideSet,
  });
  const rand = createPRNG(`${seedKey}:market`);
  const progressionPassives = getProgressionPassives(progressionState);
  const routePriorities = getRoutePriorities(progressionState);
  const availableCivilizationNodes = getAvailableProgressionNodes(progressionState, civilization, stageIndex, "civilization");
  const availableTechnologyNodes = getAvailableProgressionNodes(progressionState, civilization, stageIndex, "technology");
  const activeLineages = countActiveLineages(lineages);
  const usedIds = new Set((lockedOffers ?? []).map((offer) => offer.id));
  const usedTitles = new Set((lockedOffers ?? []).map((offer) => offer.title));
  const offers = [...(lockedOffers ?? []).slice(0, MAX_LOCKED_OFFERS)];

  const addOffer = (candidate, configuration = {}) => {
    if (!candidate || usedIds.has(candidate.id)) {
      return;
    }
    usedIds.add(candidate.id);
    usedTitles.add(candidate.title);
    offers.push(decorateOffer(candidate, { stageIndex, ...configuration }));
  };

  const defaultScorer = (candidate) =>
    candidate.drawWeight +
    candidateBiasScore(candidate, progressionPassives) +
    routeFocusScore(candidate, routePriorities) +
    familyPreferenceScore(candidate, stageIndex, lineages, civilization);

  const civilizationSlotFilter = (candidate) => {
    const family = inferMarketFamily(candidate);
    return family === "civilization" || family === "life" || candidate.cardSourceKey === "civilization";
  };
  const technologySlotFilter = (candidate) => {
    const family = inferMarketFamily(candidate);
    return (
      family === "technology" ||
      family === "civilization" ||
      (candidate.civilizationEffects?.science ?? 0) > 0 ||
      (candidate.civilizationEffects?.astral ?? 0) > 0 ||
      (candidate.progress?.interstellar ?? 0) > 0
    );
  };
  const desiredBasicSlots = stageIndex <= 0 ? 2 : 1;
  const desiredLifeSlots = stageIndex >= 1 && activeLineages > 0 ? 2 : 1;

  for (let index = 0; index < desiredBasicSlots; index += 1) {
    addOffer(
      pickCandidate(candidatePool, usedIds, usedTitles, rand, (candidate) => ["planet", "environment"].includes(candidate.cardSourceKey), defaultScorer)
        ?? pickCandidate(candidatePool, usedIds, usedTitles, rand, (candidate) => ["planet", "environment"].includes(candidate.cardSourceKey), defaultScorer, true),
      { marketFamily: "basic" },
    );
  }

  for (let index = 0; index < desiredLifeSlots; index += 1) {
    addOffer(
      pickCandidate(candidatePool, usedIds, usedTitles, rand, (candidate) => ["evolution", "lineage"].includes(candidate.cardSourceKey), defaultScorer)
        ?? pickCandidate(candidatePool, usedIds, usedTitles, rand, (candidate) => ["evolution", "lineage"].includes(candidate.cardSourceKey), defaultScorer, true),
      { marketFamily: "life" },
    );
  }

  if (availableCivilizationNodes.length) {
    const node = availableCivilizationNodes[0];
    addOffer(
      pickCandidate(candidatePool, usedIds, usedTitles, rand, civilizationSlotFilter, (candidate) => nodeMatchScore(candidate, node, progressionPassives) + routeFocusScore(candidate, routePriorities) + familyPreferenceScore(candidate, stageIndex, lineages, civilization))
        ?? pickCandidate(candidatePool, usedIds, usedTitles, rand, civilizationSlotFilter, (candidate) => nodeMatchScore(candidate, node, progressionPassives) + routeFocusScore(candidate, routePriorities) + familyPreferenceScore(candidate, stageIndex, lineages, civilization), true),
      { marketFamily: "civilization", unlockNode: node },
    );
  }

  if (availableTechnologyNodes.length) {
    const node = availableTechnologyNodes[0];
    addOffer(
      pickCandidate(candidatePool, usedIds, usedTitles, rand, technologySlotFilter, (candidate) => nodeMatchScore(candidate, node, progressionPassives) + routeFocusScore(candidate, routePriorities) + familyPreferenceScore(candidate, stageIndex, lineages, civilization))
        ?? pickCandidate(candidatePool, usedIds, usedTitles, rand, technologySlotFilter, (candidate) => nodeMatchScore(candidate, node, progressionPassives) + routeFocusScore(candidate, routePriorities) + familyPreferenceScore(candidate, stageIndex, lineages, civilization), true),
      { marketFamily: "technology", unlockNode: node },
    );
  }

  const featuredRoute = routePriorities.technology[0]
    ? { ...routePriorities.technology[0], family: "technology" }
    : routePriorities.civilization[0]
      ? { ...routePriorities.civilization[0], family: "civilization" }
      : null;
  if (featuredRoute && offers.length < MARKET_SIZE) {
    addOffer(
      pickCandidate(candidatePool, usedIds, usedTitles, rand, null, (candidate) => routeFocusScore(candidate, routePriorities) * 2 + defaultScorer(candidate))
        ?? pickCandidate(candidatePool, usedIds, usedTitles, rand, null, (candidate) => routeFocusScore(candidate, routePriorities) * 2 + defaultScorer(candidate), true),
      { marketFamily: featuredRoute.family },
    );
  }

  while (offers.length < MARKET_SIZE) {
    const candidate = pickCandidate(
      candidatePool,
      usedIds,
      usedTitles,
      rand,
      null,
      defaultScorer,
    ) ?? pickCandidate(
      candidatePool,
      usedIds,
      usedTitles,
      rand,
      null,
      defaultScorer,
      true,
    );
    if (!candidate) {
      break;
    }
    addOffer(candidate, { marketFamily: inferMarketFamily(candidate) });
  }

  return ensureAffordableOffer(offers.slice(0, MARKET_SIZE), economy);
}

export function createInitialShopState() {
  return {
    rerollCount: 0,
    refreshCost: 2,
    lockedActionIds: [],
  };
}

export function canRefreshMarket(economy, shopState) {
  return (economy?.starEnergy ?? 0) >= (shopState?.refreshCost ?? 2);
}

export function getLockedOffers(actions = [], shopState = {}) {
  const lockedIds = new Set(shopState.lockedActionIds ?? []);
  return actions.filter((action) => lockedIds.has(action.id)).slice(0, MAX_LOCKED_OFFERS);
}

export function toggleActionMarketLock(shopState, actionId, actions = []) {
  if (!actionId || !actions.some((action) => action.id === actionId)) {
    return shopState;
  }

  const lockedIds = new Set(shopState?.lockedActionIds ?? []);
  if (lockedIds.has(actionId)) {
    lockedIds.delete(actionId);
  } else if (lockedIds.size < MAX_LOCKED_OFFERS) {
    lockedIds.add(actionId);
  }

  return {
    ...shopState,
    lockedActionIds: [...lockedIds],
  };
}

export function advanceShopRefreshState(shopState) {
  const rerollCount = (shopState?.rerollCount ?? 0) + 1;
  return {
    ...shopState,
    rerollCount,
    refreshCost: clamp(2 + Math.floor(rerollCount / 2), 2, 6),
  };
}

export function resetShopRefreshState(shopState, lockedActionIds = []) {
  return {
    ...shopState,
    rerollCount: 0,
    refreshCost: 2,
    lockedActionIds: lockedActionIds.slice(0, MAX_LOCKED_OFFERS),
  };
}

export function getActionMarketLabel(actions = []) {
  if (!actions.length) {
    return "星能商店 · 等待补货";
  }
  const counts = actions.reduce(
    (result, action) => {
      const key = action.marketFamily ?? inferMarketFamily(action);
      result[key] = (result[key] ?? 0) + 1;
      return result;
    },
    { basic: 0, life: 0, civilization: 0, technology: 0 },
  );
  return `星能商店 · 基础 ${counts.basic} / 生命 ${counts.life} / 文明 ${counts.civilization} / 科技 ${counts.technology}`;
}

export function describeUnlockNode(nodeId) {
  const node = getProgressionNode(nodeId);
  return node ? `${node.treeLabel}·${node.label}` : "";
}
