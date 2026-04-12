import { clamp, roundTo } from "../../core/math.js";

const TROPHIC_LABELS = {
  producer: "生产者",
  symbiont: "共生者",
  grazer: "植食者",
  detritivore: "腐食者",
  predator: "捕食者",
  apex: "顶级掠食者",
  sapient: "智慧杂食者",
  microbe: "微型消费者",
};

function classifyTrophicRole(lineage) {
  const branchRole = lineage.evolutionPath?.[Math.max((lineage.evolutionLevel ?? 1) - 1, 0)]?.trophicRoleKey ?? null;
  const rootSproutPhase =
    (lineage.evolutionLevel ?? 0) <= 0 &&
    (lineage.complexity ?? 0) < 2.6 &&
    (lineage.cognition ?? 0) < 2.4 &&
    (lineage.technology ?? 0) < 2.2;
  const earlyDifferentiation =
    (lineage.evolutionLevel ?? 0) <= 1 &&
    (lineage.complexity ?? 0) < 3.6 &&
    (lineage.cognition ?? 0) < 3.4 &&
    (lineage.technology ?? 0) < 3;

  if (rootSproutPhase) {
    if (lineage.roleKey === "phototrophic") {
      return "producer";
    }
    if (lineage.roleKey === "symbiotic") {
      return "symbiont";
    }
    if (lineage.roleKey === "chemosynthetic") {
      return "detritivore";
    }
    return "microbe";
  }

  if (lineage.evolutionTrophicRoleKey) {
    return lineage.evolutionTrophicRoleKey;
  }
  if (branchRole) {
    if ((lineage.evolutionLevel ?? 0) <= 0) {
      return branchRole === "producer" || branchRole === "symbiont" ? branchRole : "microbe";
    }
    if (branchRole === "sapient" && (lineage.cognition ?? 0) < 5 && (lineage.technology ?? 0) < 4.8) {
      return (lineage.complexity ?? 0) >= 4.2 ? "grazer" : "microbe";
    }
    if ((lineage.cognition ?? 0) >= 5 || (lineage.technology ?? 0) >= 4.8) {
      return "sapient";
    }
    return branchRole;
  }
  if ((lineage.technology ?? 0) >= 4.8 || (lineage.cognition ?? 0) >= 5.8) {
    return "sapient";
  }

  if (lineage.roleKey === "phototrophic") {
    return "producer";
  }
  if (lineage.roleKey === "symbiotic") {
    return "symbiont";
  }
  if (lineage.roleKey === "grazer") {
    return "grazer";
  }
  if (lineage.roleKey === "predatory") {
    if (earlyDifferentiation) {
      return "microbe";
    }
    return (lineage.complexity ?? 0) >= 5.8 ? "apex" : "predator";
  }
  if (lineage.roleKey === "toolbearing" || lineage.roleKey === "orbital") {
    if (earlyDifferentiation) {
      return "microbe";
    }
    return "sapient";
  }
  if (lineage.roleKey === "chemosynthetic" || ["subsurface", "cryo", "hydrothermal"].includes(lineage.nicheKey)) {
    return "detritivore";
  }
  if ((lineage.complexity ?? 0) >= 4.4) {
    return "grazer";
  }
  return "microbe";
}

function roleSupplyFactor(role, lineage) {
  const vitality = lineage.vitality ?? 0;
  const resilience = lineage.resilience ?? 0;
  const population = lineage.population ?? 0;
  if (role === "producer") {
    return population * (0.26 + vitality * 0.018);
  }
  if (role === "symbiont") {
    return population * (0.18 + resilience * 0.014);
  }
  if (role === "detritivore") {
    return population * (0.1 + resilience * 0.012);
  }
  return 0;
}

function roleDemandFactor(role, lineage) {
  const population = lineage.population ?? 0;
  const vitality = lineage.vitality ?? 0;
  const complexity = lineage.complexity ?? 0;
  const cognition = lineage.cognition ?? 0;
  if (role === "grazer") {
    return population * (0.18 + vitality * 0.012);
  }
  if (role === "predator") {
    return population * (0.14 + vitality * 0.012 + complexity * 0.01);
  }
  if (role === "apex") {
    return population * (0.18 + vitality * 0.014 + complexity * 0.014);
  }
  if (role === "sapient") {
    return population * (0.12 + cognition * 0.008 + complexity * 0.006);
  }
  if (role === "microbe") {
    return population * 0.08;
  }
  return 0;
}

function foodWebLabel({ producerShare, predatorShare, topShare, imbalanceScore }) {
  if (imbalanceScore <= 0.18) {
    return "先锋生态";
  }
  if (producerShare < 0.18) {
    return "生产者短缺";
  }
  if (predatorShare > 0.42) {
    return "捕食过载";
  }
  if (topShare > 0.58) {
    return "单一霸权";
  }
  if (imbalanceScore >= 0.42) {
    return "食物网偏斜";
  }
  return "食物网稳定";
}

function foodWebDetail(label, topLineageName) {
  if (label === "先锋生态") {
    return "生物圈还在起步，当前主要依靠地化循环和先锋微生物先把生态底盘撑起来。";
  }
  if (label === "生产者短缺") {
    return "基础产能不够，植食者、杂食者和高阶捕食者都会被连锁饿死。";
  }
  if (label === "捕食过载") {
    return "捕食谱系增长过快，猎物恢复速度跟不上，系统会反噬所有高阶消费者。";
  }
  if (label === "单一霸权") {
    return `${topLineageName || "主导谱系"} 独占过多生物量，其他支系难以补位，任何事故都会被放大。`;
  }
  if (label === "食物网偏斜") {
    return "食物链各层不再均衡，局部生态一旦崩口，整网会一起掉。";
  }
  return "生产者、消费者和捕食者暂时维持了可持续比例。";
}

function lineageFoodState(role, support, predationPressure, imbalanceScore) {
  const stress = Math.max(0, 1 - support) + predationPressure * 0.45 + imbalanceScore * 0.4;
  if (stress >= 0.85) {
    return "崩解";
  }
  if (stress >= 0.48) {
    return "失衡";
  }
  if (support >= 1.18) {
    return role === "predator" || role === "apex" ? "猎获丰盛" : "食源充足";
  }
  return "基本平衡";
}

export function resolveFoodWebEffects(lineages, { ecosystem, environment }) {
  const activeLineages = lineages.filter((lineage) => !lineage.extinct && (lineage.population ?? 0) > 0);
  const totalPopulation = activeLineages.reduce((sum, lineage) => sum + (lineage.population ?? 0), 0);

  if (!activeLineages.length || totalPopulation <= 0) {
    return {
      lineages,
      foodWeb: {
        label: "空白生态",
        detail: "当前还没有足够的活跃种群形成食物链。",
        imbalanceScore: 0,
        producerShare: 0,
        predatorShare: 0,
        topShare: 0,
        alertEntry: null,
      },
    };
  }

  const records = activeLineages.map((lineage) => ({
    id: lineage.id,
    role: classifyTrophicRole(lineage),
    population: lineage.population ?? 0,
    lineage,
  }));

  const totals = records.reduce(
    (result, record) => {
      result[record.role] += record.population;
      return result;
    },
    { producer: 0, symbiont: 0, grazer: 0, detritivore: 0, predator: 0, apex: 0, sapient: 0, microbe: 0 },
  );

  const producerSupply =
    records.reduce((sum, record) => sum + roleSupplyFactor(record.role, record.lineage), 0) +
    Math.max(environment.lifePotential ?? 0, 0) * 4.6 +
    ecosystem.activeCount * 2.2;
  const grazerDemand =
    records.reduce((sum, record) => sum + (["grazer", "sapient", "microbe"].includes(record.role) ? roleDemandFactor(record.role, record.lineage) : 0), 0) +
    Math.max(totals.detritivore * 0.08, 0);
  const preyPool =
    totals.producer * 0.52 + totals.symbiont * 0.38 + totals.grazer * 0.92 + totals.detritivore * 0.64 + totals.microbe * 0.26 + totals.sapient * 0.22;
  const predatorDemand = records.reduce((sum, record) => sum + (["predator", "apex", "sapient"].includes(record.role) ? roleDemandFactor(record.role, record.lineage) : 0), 0);
  const advancedConsumers = totals.grazer + totals.predator + totals.apex + totals.sapient;
  const differentiatedCount = activeLineages.filter(
    (lineage) => (lineage.evolutionLevel ?? 0) >= 1 || (lineage.complexity ?? 0) >= 3.4 || (lineage.population ?? 0) >= 60,
  ).length;
  const matureWeb = differentiatedCount >= 3 || advancedConsumers >= 18;

  const topShare = activeLineages.length ? Math.max(...activeLineages.map((lineage) => (lineage.population ?? 0) / totalPopulation)) : 0;
  const producerShare = (totals.producer + totals.symbiont * 0.7) / totalPopulation;
  const predatorShare = (totals.predator + totals.apex + totals.sapient * 0.35) / totalPopulation;
  const imbalanceScore = roundTo(
    clamp(
      (matureWeb && producerShare < 0.18 ? (0.18 - producerShare) * 3.8 : 0) +
        (matureWeb && predatorShare > 0.42 ? (predatorShare - 0.42) * 3.2 : 0) +
        (matureWeb && activeLineages.length >= 5 && topShare > 0.58 ? (topShare - 0.58) * 2.6 : 0) +
        (matureWeb && ecosystem.activeCount <= 2 ? 0.18 : 0) +
        ((environment.lifePotential ?? 0) <= 4.2 ? 0.12 : 0),
      0,
      1.2,
    ),
    2,
  );
  const label = foodWebLabel({ producerShare, predatorShare, topShare, imbalanceScore });
  const detail = foodWebDetail(label, activeLineages.sort((left, right) => (right.population ?? 0) - (left.population ?? 0))[0]?.name);
  const alertEntry =
    matureWeb && imbalanceScore >= 0.42
      ? {
          title: label,
          detail,
          state: "warning",
        }
      : null;

  const adjustedById = Object.fromEntries(
    records.map((record) => {
      const { lineage, role } = record;
      let support = 1;

      if (role === "producer") {
        support = 0.92 + (environment.lifePotential - 5) * 0.06 - predatorShare * 0.16 - imbalanceScore * 0.24;
      } else if (role === "symbiont") {
        support = 0.9 + producerShare * 0.34 + ecosystem.activeCount * 0.03 - imbalanceScore * 0.22;
      } else if (role === "grazer" || role === "microbe") {
        support = producerSupply / Math.max(grazerDemand, 1);
      } else if (role === "detritivore") {
        support = 0.84 + ecosystem.activeCount * 0.06 + (environment.geology >= 5 ? 0.08 : 0) - imbalanceScore * 0.16;
      } else if (role === "predator") {
        support = preyPool / Math.max(predatorDemand * 1.05, 1);
      } else if (role === "apex") {
        support = preyPool / Math.max(predatorDemand * 1.28, 1);
      } else if (role === "sapient") {
        support = producerSupply / Math.max(grazerDemand, 1) * 0.52 + preyPool / Math.max(predatorDemand, 1) * 0.38 + (lineage.technology ?? 0) * 0.04;
      }

      if (!matureWeb && ["producer", "symbiont", "detritivore", "microbe"].includes(role)) {
        support = Math.max(support, 1.16 + Math.max(environment.lifePotential - 4, 0) * 0.04);
      }

      const predationPressure =
        ["producer", "symbiont", "grazer", "microbe", "detritivore"].includes(role)
          ? clamp(predatorShare * (role === "producer" ? 0.7 : 0.52), 0, 0.7)
          : clamp(predatorShare * 0.24, 0, 0.35);
      const foodDelta = Math.round(clamp((support - 1) * 8 - predationPressure * 8 - imbalanceScore * 3.2, -10, 7));

      return [
        lineage.id,
        {
          trophicRoleKey: role,
          trophicRoleLabel: TROPHIC_LABELS[role] ?? "未知位阶",
          foodSupport: roundTo(support, 2),
          predationPressure: roundTo(predationPressure, 2),
          ecologyImbalance: imbalanceScore,
          foodChainLabel: lineageFoodState(role, support, predationPressure, imbalanceScore),
          foodChainSummary: `${TROPHIC_LABELS[role] ?? "未知位阶"}当前${lineageFoodState(role, support, predationPressure, imbalanceScore)}，${detail}`,
          foodChainDelta: foodDelta,
          population: Math.max(0, (lineage.population ?? 0) + foodDelta),
          populationDelta: (lineage.populationDelta ?? 0) + foodDelta,
        },
      ];
    }),
  );

  return {
    lineages: lineages.map((lineage) => ({
      ...lineage,
      ...(adjustedById[lineage.id] ?? {
        trophicRoleKey: "microbe",
        trophicRoleLabel: TROPHIC_LABELS.microbe,
        foodSupport: 1,
        predationPressure: 0,
        ecologyImbalance: imbalanceScore,
        foodChainLabel: "未入网",
        foodChainSummary: "这条谱系尚未真正进入完整食物链。",
        foodChainDelta: 0,
      }),
    })),
    foodWeb: {
      label,
      detail,
      imbalanceScore,
      producerShare: roundTo(producerShare, 2),
      predatorShare: roundTo(predatorShare, 2),
      topShare: roundTo(topShare, 2),
      alertEntry,
    },
  };
}
