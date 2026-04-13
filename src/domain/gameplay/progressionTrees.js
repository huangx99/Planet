const CIVILIZATION_NODES = [
  {
    id: "civ_hearth_pacts",
    tree: "civilization",
    branch: "cohesion",
    tier: 1,
    label: "火种盟约",
    treeLabel: "文明树",
    description: "把零散群体收束为长期协作共同体，文明第一次拥有可继承的秩序。",
    unlockHint: "需要进入智慧萌芽，或凝聚达到 1.2。",
    requirements: { minStageIndex: 3, anyMetrics: [{ key: "cohesion", value: 1.2 }] },
    focus: { sourceKeys: ["civilization"], civilizationKey: "cohesion", progressKeys: ["intelligence", "civilization"] },
    passives: {
      civilizationEffects: { cohesion: 0.14 },
      marketBiases: { source: { civilization: 0.6 }, civilization: { cohesion: 0.9 } },
      trait: "火种盟约",
    },
  },
  {
    id: "civ_tide_calendars",
    tree: "civilization",
    branch: "cohesion",
    tier: 2,
    label: "潮汐历法",
    treeLabel: "文明树",
    description: "文明开始用天象、季节和粮食节律统一社会时间。",
    unlockHint: "需要火种盟约，且凝聚达到 2.6。",
    requirements: { requires: ["civ_hearth_pacts"], allMetrics: [{ key: "cohesion", value: 2.6 }] },
    focus: { sourceKeys: ["civilization"], civilizationKey: "cohesion", environmentKey: "water", progressKeys: ["civilization"] },
    passives: {
      civilizationEffects: { cohesion: 0.18, science: 0.06 },
      marketBiases: { civilization: { cohesion: 1 }, environment: { water: 0.4 } },
      trait: "潮汐历法",
    },
  },
  {
    id: "civ_city_leagues",
    tree: "civilization",
    branch: "cohesion",
    tier: 3,
    label: "城邦同盟",
    treeLabel: "文明树",
    description: "多个聚居点形成共享规则与航路，文明开始以网络而非部落运转。",
    unlockHint: "需要潮汐历法，且凝聚达到 4.2。",
    requirements: { requires: ["civ_tide_calendars"], allMetrics: [{ key: "cohesion", value: 4.2 }] },
    focus: { sourceKeys: ["civilization"], civilizationKey: "cohesion", progressKeys: ["civilization", "interstellar"] },
    passives: {
      civilizationEffects: { cohesion: 0.2, industry: 0.08 },
      marketBiases: { source: { civilization: 0.7 }, civilization: { cohesion: 1.2, industry: 0.3 } },
      starEnergyBonus: 1,
      trait: "城邦同盟",
    },
  },
  {
    id: "civ_biosphere_creed",
    tree: "civilization",
    branch: "ecology",
    tier: 1,
    label: "生境戒律",
    treeLabel: "文明树",
    description: "文明把生态维持写进共同规范，开始主动为母星留出恢复余量。",
    unlockHint: "需要智慧萌芽，或科研达到 1.2。",
    requirements: { minStageIndex: 3, anyMetrics: [{ key: "science", value: 1.2 }] },
    focus: { sourceKeys: ["environment", "civilization"], environmentKey: "lifePotential", civilizationKey: "science" },
    passives: {
      civilizationEffects: { science: 0.08, cohesion: 0.08 },
      marketBiases: { source: { environment: 0.5, civilization: 0.2 }, environment: { lifePotential: 0.9, water: 0.4 } },
      trait: "生境戒律",
    },
  },
  {
    id: "civ_planetary_charter",
    tree: "civilization",
    branch: "ecology",
    tier: 2,
    label: "行星宪章",
    treeLabel: "文明树",
    description: "文明把生态平衡、资源边界和灾害应对提升到整颗母星的制度层。",
    unlockHint: "需要生境戒律，且凝聚与科研都达到 3.6。",
    requirements: {
      requires: ["civ_biosphere_creed"],
      allMetrics: [{ key: "cohesion", value: 3.6 }, { key: "science", value: 3.6 }],
    },
    focus: { sourceKeys: ["environment", "civilization"], civilizationKey: "science", environmentKey: "atmosphere" },
    passives: {
      civilizationEffects: { cohesion: 0.1, science: 0.12 },
      marketBiases: { source: { environment: 0.7, civilization: 0.3 }, environment: { atmosphere: 0.8, lifePotential: 0.8 } },
      starEnergyBonus: 1,
      trait: "行星宪章",
    },
  },
  {
    id: "civ_orbital_commonwealth",
    tree: "civilization",
    branch: "expansion",
    tier: 4,
    label: "轨道共治",
    treeLabel: "文明树",
    description: "母星与轨道空间形成统一治理框架，文明不再只属于地表。",
    unlockHint: "需要城邦同盟，且远航达到 4.8。",
    requirements: { requires: ["civ_city_leagues"], allMetrics: [{ key: "astral", value: 4.8 }] },
    focus: { sourceKeys: ["civilization"], civilizationKey: "astral", progressKeys: ["civilization", "interstellar"] },
    passives: {
      civilizationEffects: { astral: 0.18, cohesion: 0.08 },
      marketBiases: { source: { civilization: 0.8 }, civilization: { astral: 1.2, science: 0.3 } },
      starEnergyBonus: 2,
      trait: "轨道共治",
    },
  },
];

const TECHNOLOGY_NODES = [
  {
    id: "tech_tool_embers",
    tree: "technology",
    branch: "industry",
    tier: 1,
    label: "工具火种",
    treeLabel: "科技树",
    description: "文明开始把工具与材料处理固化为可复制工艺。",
    unlockHint: "需要进入智慧萌芽，或工业达到 1.2。",
    requirements: { minStageIndex: 3, anyMetrics: [{ key: "industry", value: 1.2 }] },
    focus: { sourceKeys: ["lineage", "civilization"], civilizationKey: "industry", environmentKey: "geology" },
    passives: {
      civilizationEffects: { industry: 0.14 },
      marketBiases: { civilization: { industry: 0.9 }, environment: { geology: 0.5 } },
      trait: "工具火种",
    },
  },
  {
    id: "tech_planetary_archives",
    tree: "technology",
    branch: "science",
    tier: 2,
    label: "行星档案",
    treeLabel: "科技树",
    description: "观察、测量和记录从零散经验变成跨代知识基础设施。",
    unlockHint: "需要工具火种，且科研达到 2.8。",
    requirements: { requires: ["tech_tool_embers"], allMetrics: [{ key: "science", value: 2.8 }] },
    focus: { sourceKeys: ["civilization"], civilizationKey: "science", progressKeys: ["civilization"] },
    passives: {
      civilizationEffects: { science: 0.18 },
      marketBiases: { source: { civilization: 0.7 }, civilization: { science: 1.1 } },
      trait: "行星档案",
    },
  },
  {
    id: "tech_foundry_grid",
    tree: "technology",
    branch: "industry",
    tier: 2,
    label: "熔炉网络",
    treeLabel: "科技树",
    description: "能量、采冶和制造被缝成连续生产网，行星工业开始成形。",
    unlockHint: "需要工具火种，且工业达到 3.2。",
    requirements: { requires: ["tech_tool_embers"], allMetrics: [{ key: "industry", value: 3.2 }] },
    focus: { sourceKeys: ["civilization"], civilizationKey: "industry", environmentKey: "geology", progressKeys: ["civilization"] },
    passives: {
      civilizationEffects: { industry: 0.2 },
      marketBiases: { source: { civilization: 0.6 }, civilization: { industry: 1.2 }, environment: { geology: 0.5 } },
      trait: "熔炉网络",
    },
  },
  {
    id: "tech_orbital_lift",
    tree: "technology",
    branch: "astral",
    tier: 3,
    label: "轨道升梯",
    treeLabel: "科技树",
    description: "地表和轨道之间出现稳定物流通道，远航不再是一次性壮举。",
    unlockHint: "需要熔炉网络，且远航达到 3.6。",
    requirements: { requires: ["tech_foundry_grid"], allMetrics: [{ key: "astral", value: 3.6 }] },
    focus: { sourceKeys: ["civilization"], civilizationKey: "astral", environmentKey: "magneticField", progressKeys: ["interstellar"] },
    passives: {
      civilizationEffects: { astral: 0.2, industry: 0.08 },
      marketBiases: { source: { civilization: 0.8 }, civilization: { astral: 1.2 }, environment: { magneticField: 0.5 } },
      starEnergyBonus: 1,
      trait: "轨道升梯",
    },
  },
  {
    id: "tech_theory_drive",
    tree: "technology",
    branch: "science",
    tier: 3,
    label: "理论跃迁",
    treeLabel: "科技树",
    description: "文明开始用统一理论重写技术树，突破变得系统化。",
    unlockHint: "需要行星档案，且科研达到 5.2。",
    requirements: { requires: ["tech_planetary_archives"], allMetrics: [{ key: "science", value: 5.2 }] },
    focus: { sourceKeys: ["civilization"], civilizationKey: "science", progressKeys: ["interstellar", "civilization"] },
    passives: {
      civilizationEffects: { science: 0.22, astral: 0.08 },
      marketBiases: { source: { civilization: 0.8 }, civilization: { science: 1.3, astral: 0.4 } },
      trait: "理论跃迁",
    },
  },
  {
    id: "tech_stellar_sails",
    tree: "technology",
    branch: "astral",
    tier: 4,
    label: "恒星帆阵",
    treeLabel: "科技树",
    description: "文明把能量、轨道工程和深空航行合成一条真正的星际路线。",
    unlockHint: "需要轨道升梯与理论跃迁，且远航达到 6。",
    requirements: {
      requires: ["tech_orbital_lift", "tech_theory_drive"],
      allMetrics: [{ key: "astral", value: 6 }],
    },
    focus: { sourceKeys: ["civilization"], civilizationKey: "astral", progressKeys: ["interstellar"], environmentKey: "magneticField" },
    passives: {
      civilizationEffects: { astral: 0.26, science: 0.1 },
      marketBiases: { source: { civilization: 0.9 }, civilization: { astral: 1.4, science: 0.3 } },
      starEnergyBonus: 2,
      trait: "恒星帆阵",
    },
  },
];

const PROGRESSION_NODES = [...CIVILIZATION_NODES, ...TECHNOLOGY_NODES];
const BRANCH_LABELS = {
  cohesion: "协作系",
  ecology: "生态系",
  expansion: "远拓系",
  industry: "工业系",
  science: "科研系",
  astral: "轨道系",
};

function meetsMetricRequirements(civilization, requirements = []) {
  return requirements.every((requirement) => (civilization?.[requirement.key] ?? 0) >= requirement.value);
}

function meetsAnyMetricRequirements(civilization, requirements = []) {
  return !requirements.length || requirements.some((requirement) => (civilization?.[requirement.key] ?? 0) >= requirement.value);
}

function isNodeAvailable(node, progressionState, civilization, stageIndex) {
  const unlocked = new Set(progressionState?.unlockedNodeIds ?? []);
  if (unlocked.has(node.id)) {
    return false;
  }
  if ((node.requirements?.minStageIndex ?? -1) > stageIndex) {
    return false;
  }
  if ((node.requirements?.requires ?? []).some((requiredId) => !unlocked.has(requiredId))) {
    return false;
  }
  if (!meetsMetricRequirements(civilization, node.requirements?.allMetrics ?? [])) {
    return false;
  }
  if (!meetsAnyMetricRequirements(civilization, node.requirements?.anyMetrics ?? [])) {
    return false;
  }
  return true;
}

export function createInitialProgressionState() {
  return {
    unlockedNodeIds: [],
  };
}

export function getBranchLabel(branch) {
  return BRANCH_LABELS[branch] ?? branch;
}

export function getProgressionNode(nodeId) {
  return PROGRESSION_NODES.find((node) => node.id === nodeId) ?? null;
}

export function unlockProgressionNode(progressionState, nodeId) {
  if (!nodeId || (progressionState?.unlockedNodeIds ?? []).includes(nodeId)) {
    return progressionState;
  }
  return {
    ...progressionState,
    unlockedNodeIds: [...(progressionState?.unlockedNodeIds ?? []), nodeId],
  };
}

export function getAvailableProgressionNodes(progressionState, civilization, stageIndex, tree = null) {
  return PROGRESSION_NODES
    .filter((node) => (tree ? node.tree === tree : true))
    .filter((node) => isNodeAvailable(node, progressionState, civilization, stageIndex))
    .sort((left, right) => left.tier - right.tier || left.label.localeCompare(right.label, "zh-Hans-CN"));
}

export function getProgressionPassives(progressionState) {
  return (progressionState?.unlockedNodeIds ?? [])
    .map((nodeId) => getProgressionNode(nodeId))
    .filter(Boolean)
    .reduce(
      (result, node) => {
        Object.entries(node.passives?.civilizationEffects ?? {}).forEach(([key, value]) => {
          result.civilizationEffects[key] = (result.civilizationEffects[key] ?? 0) + value;
        });
        Object.entries(node.passives?.marketBiases?.source ?? {}).forEach(([key, value]) => {
          result.marketBiases.source[key] = (result.marketBiases.source[key] ?? 0) + value;
        });
        Object.entries(node.passives?.marketBiases?.civilization ?? {}).forEach(([key, value]) => {
          result.marketBiases.civilization[key] = (result.marketBiases.civilization[key] ?? 0) + value;
        });
        Object.entries(node.passives?.marketBiases?.environment ?? {}).forEach(([key, value]) => {
          result.marketBiases.environment[key] = (result.marketBiases.environment[key] ?? 0) + value;
        });
        result.starEnergyBonus += node.passives?.starEnergyBonus ?? 0;
        if (node.passives?.trait) {
          result.traits.push(node.passives.trait);
        }
        return result;
      },
      {
        civilizationEffects: { cohesion: 0, science: 0, industry: 0, astral: 0 },
        marketBiases: { source: {}, civilization: {}, environment: {} },
        starEnergyBonus: 0,
        traits: [],
      },
    );
}

export function getRoutePriorities(progressionState) {
  const branchCounts = (progressionState?.unlockedNodeIds ?? [])
    .map((nodeId) => getProgressionNode(nodeId))
    .filter(Boolean)
    .reduce((result, node) => {
      const treeBucket = result[node.tree];
      treeBucket[node.branch] = (treeBucket[node.branch] ?? 0) + 1;
      return result;
    }, { civilization: {}, technology: {} });

  return {
    civilization: Object.entries(branchCounts.civilization)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "zh-Hans-CN"))
      .map(([branch, count]) => ({ branch, count, label: getBranchLabel(branch) })),
    technology: Object.entries(branchCounts.technology)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "zh-Hans-CN"))
      .map(([branch, count]) => ({ branch, count, label: getBranchLabel(branch) })),
  };
}

export function buildProgressionViewModel(progressionState, civilization, stageIndex) {
  const unlocked = new Set(progressionState?.unlockedNodeIds ?? []);
  const availableIds = new Set(getAvailableProgressionNodes(progressionState, civilization, stageIndex).map((node) => node.id));

  const buildNodeView = (node) => ({
    ...node,
    status: unlocked.has(node.id) ? "unlocked" : availableIds.has(node.id) ? "available" : "locked",
    statusLabel: unlocked.has(node.id) ? "已点亮" : availableIds.has(node.id) ? "可点亮" : "未解锁",
    tooltip: `${node.description} ${node.unlockHint}`,
  });

  const civilizationTree = CIVILIZATION_NODES.map(buildNodeView);
  const technologyTree = TECHNOLOGY_NODES.map(buildNodeView);
  const unlockedTraits = getProgressionPassives(progressionState).traits.slice(0, 6);

  return {
    civilizationTree,
    technologyTree,
    unlockedTraits,
    routePriorities: getRoutePriorities(progressionState),
  };
}
