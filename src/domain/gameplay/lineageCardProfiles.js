import { createPRNG } from "../../core/random.js";
import { getEvolutionBranch } from "./evolutionBranches.js";

const ROLE_CARD_STYLES = {
  chemosynthetic: {
    tokens: ["硫", "渊", "矿", "脊", "炉", "阱", "壳", "烬"],
    primaryKeys: ["geology", "lifePotential", "magneticField"],
    secondaryKeys: ["water", "magneticField", "atmosphere"],
    costKeys: ["atmosphere", "water", "temperatureC"],
    operationTitles: {
      adapt: ["耐壳", "换壳", "硫护"],
      dormancy: ["矿眠", "封脉", "渊伏"],
      expand: ["渗殖", "裂域", "脉殖"],
      differentiate: ["硫裂", "炉分", "矿织"],
      organize: ["热议", "渊序", "链炉"],
    },
    operationWeights: { adapt: 1.2, dormancy: 1.08, expand: 0.96, differentiate: 1.08, organize: 0.88 },
    statBias: { resilience: 1.2, vitality: 0.92, complexity: 1.04, cognition: 0.82, technology: 0.8 },
    flavor: ["它偏爱地热、矿脉和深层裂隙。", "这条谱系的代谢核心仍围绕矿物流展开。"],
  },
  phototrophic: {
    tokens: ["辉", "镜", "潮", "幕", "虹", "藻", "光", "霁"],
    primaryKeys: ["atmosphere", "water", "lifePotential"],
    secondaryKeys: ["water", "magneticField", "atmosphere"],
    costKeys: ["temperatureC", "water", "magneticField"],
    operationTitles: {
      adapt: ["固光", "折幕", "映壳"],
      dormancy: ["眠幕", "雾伏", "藏辉"],
      expand: ["光潮", "铺幕", "涨辉"],
      differentiate: ["裂幕", "分藻", "映群"],
      organize: ["群耀", "曜序", "镜群"],
    },
    operationWeights: { adapt: 0.92, dormancy: 0.88, expand: 1.22, differentiate: 1.08, organize: 0.94 },
    statBias: { resilience: 0.88, vitality: 1.22, complexity: 1.04, cognition: 0.86, technology: 0.8 },
    flavor: ["它把光能捕获和表层扩张放在第一位。", "这条谱系更擅长借顺风窗口暴增。"],
  },
  symbiotic: {
    tokens: ["织", "栖", "寄", "链", "巢", "网", "联", "簇"],
    primaryKeys: ["lifePotential", "water", "atmosphere"],
    secondaryKeys: ["water", "geology", "atmosphere"],
    costKeys: ["temperatureC", "geology", "magneticField"],
    operationTitles: {
      adapt: ["互护", "连壳", "结蔽"],
      dormancy: ["锁群", "潜巢", "静寄"],
      expand: ["织域", "铺巢", "联簇"],
      differentiate: ["寄链", "分巢", "裂网"],
      organize: ["共序", "联议", "群契"],
    },
    operationWeights: { adapt: 0.98, dormancy: 0.94, expand: 1.04, differentiate: 1.18, organize: 1.08 },
    statBias: { resilience: 0.9, vitality: 1, complexity: 1.26, cognition: 0.92, technology: 0.84 },
    flavor: ["它通过互利与嵌套网络扩展自己。", "这条谱系更擅长把多个生命节点绑成一体。"],
  },
  grazer: {
    tokens: ["涌", "潮", "滤", "鳍", "群", "洄", "湾", "膜"],
    primaryKeys: ["water", "lifePotential", "atmosphere"],
    secondaryKeys: ["water", "temperatureC", "lifePotential"],
    costKeys: ["lifePotential", "water", "atmosphere"],
    operationTitles: {
      adapt: ["滤护", "稳鳍", "护洄"],
      dormancy: ["缓游", "伏湾", "静群"],
      expand: ["洄涨", "扩湾", "漫游"],
      differentiate: ["裂鳍", "分滤", "变湾"],
      organize: ["群洄", "湾序", "潮议"],
    },
    operationWeights: { adapt: 0.98, dormancy: 0.88, expand: 1.18, differentiate: 1.04, organize: 0.98 },
    statBias: { resilience: 0.92, vitality: 1.18, complexity: 1.08, cognition: 0.88, technology: 0.82 },
    flavor: ["它围绕滤食、群游和迁徙窗口扩大自己的生物量。", "这条谱系擅长把底层产能转成中层消费者浪潮。"],
  },
  predatory: {
    tokens: ["猎", "锋", "裂", "喉", "獠", "跃", "噬", "脊"],
    primaryKeys: ["lifePotential", "temperatureC", "water"],
    secondaryKeys: ["temperatureC", "water", "atmosphere"],
    costKeys: ["lifePotential", "water", "atmosphere"],
    operationTitles: {
      adapt: ["猎壳", "硬鳞", "伏跃"],
      dormancy: ["伏猎", "潜锋", "静噬"],
      expand: ["夺域", "裂潮", "掠场"],
      differentiate: ["裂喉", "分锋", "跃猎"],
      organize: ["群猎", "袭序", "锋议"],
    },
    operationWeights: { adapt: 0.94, dormancy: 0.82, expand: 1.14, differentiate: 1.18, organize: 0.96 },
    statBias: { resilience: 0.86, vitality: 1.08, complexity: 1.18, cognition: 0.96, technology: 0.82 },
    flavor: ["它会把竞争和捕食压力直接转成演化速度。", "这条谱系更愿意牺牲稳态去换取支配权。"],
  },
  toolbearing: {
    tokens: ["模", "锻", "刻", "工", "械", "塔", "序", "案"],
    primaryKeys: ["geology", "atmosphere", "magneticField"],
    secondaryKeys: ["lifePotential", "water", "magneticField"],
    costKeys: ["temperatureC", "water", "lifePotential"],
    operationTitles: {
      adapt: ["校模", "补件", "整列"],
      dormancy: ["存档", "封仓", "停转"],
      expand: ["拓械", "铺塔", "展模"],
      differentiate: ["铸型", "分工", "裂案"],
      organize: ["编序", "工议", "联构"],
    },
    operationWeights: { adapt: 1, dormancy: 0.86, expand: 1.02, differentiate: 1.08, organize: 1.22 },
    statBias: { resilience: 0.92, vitality: 0.84, complexity: 1.02, cognition: 1.18, technology: 1.06 },
    flavor: ["它偏爱把环境变成可复用的工具链。", "这条谱系会优先把混乱压成结构和流程。"],
  },
  orbital: {
    tokens: ["轨", "帆", "舱", "环", "锚", "栈", "桥", "穹"],
    primaryKeys: ["magneticField", "atmosphere", "geology"],
    secondaryKeys: ["lifePotential", "atmosphere", "water"],
    costKeys: ["water", "lifePotential", "temperatureC"],
    operationTitles: {
      adapt: ["校轨", "稳舱", "补环"],
      dormancy: ["封舱", "静轨", "冷栈"],
      expand: ["展帆", "铺环", "张桥"],
      differentiate: ["裂轨", "分舱", "拓栈"],
      organize: ["联星", "轨议", "群桥"],
    },
    operationWeights: { adapt: 1.02, dormancy: 0.9, expand: 1.08, differentiate: 1.02, organize: 1.24 },
    statBias: { resilience: 0.98, vitality: 0.82, complexity: 0.94, cognition: 1.08, technology: 1.24 },
    flavor: ["它会把母星尺度的问题视为轨道工程问题。", "这条谱系天然倾向于把生存网络推向更大尺度。"],
  },
};

function pickByIndex(items, rand) {
  return items[Math.floor(rand() * items.length)] ?? items[0];
}

function orderedUnique(items) {
  return [...new Set(items.filter(Boolean))];
}

function blendNumber(baseValue, branchValue, influence) {
  return Number((((baseValue ?? 1) * (1 - influence)) + ((branchValue ?? baseValue ?? 1) * influence)).toFixed(2));
}

function branchInfluence(lineage) {
  if (!lineage.evolutionBranchKey || (lineage.evolutionLevel ?? 0) <= 0) {
    return 0;
  }

  return Math.min(0.88, 0.34 + (lineage.evolutionLevel ?? 0) * 0.025);
}

function branchStatBias(branch) {
  const bias = {
    vitality: 0.94,
    complexity: 0.94,
    cognition: 0.94,
    technology: 0.94,
    resilience: 0.94,
  };

  Object.entries(branch?.statWeights ?? {}).forEach(([key, weight]) => {
    bias[key] = Number((0.9 + weight * 1.6).toFixed(2));
  });

  if (branch?.preferredStat) {
    bias[branch.preferredStat] = Number(((bias[branch.preferredStat] ?? 1) + 0.18).toFixed(2));
  }

  return bias;
}

function mergeOperationTitles(baseTitles, branchTitles) {
  return {
    adapt: orderedUnique([...(branchTitles?.adapt ?? []), ...(baseTitles?.adapt ?? [])]),
    dormancy: orderedUnique([...(branchTitles?.dormancy ?? []), ...(baseTitles?.dormancy ?? [])]),
    expand: orderedUnique([...(branchTitles?.expand ?? []), ...(baseTitles?.expand ?? [])]),
    differentiate: orderedUnique([...(branchTitles?.differentiate ?? []), ...(baseTitles?.differentiate ?? [])]),
    organize: orderedUnique([...(branchTitles?.organize ?? []), ...(baseTitles?.organize ?? [])]),
  };
}

function boostedOperationWeights(lineage, baseWeights) {
  const weights = { ...baseWeights };

  if (lineage.extinctionRiskLabel === "灭绝警报") {
    weights.adapt += 0.22;
    weights.dormancy += 0.18;
  }
  if ((lineage.populationDelta ?? 0) >= 4) {
    weights.expand += 0.18;
  }
  if ((lineage.complexity ?? 0) >= 4.5) {
    weights.differentiate += 0.18;
  }
  if ((lineage.cognition ?? 0) >= 4.8) {
    weights.organize += 0.18;
  }

  return weights;
}

function preferredLineStat(lineage, style) {
  const scores = {
    vitality: (lineage.vitality ?? 0) * (style.statBias.vitality ?? 1),
    complexity: (lineage.complexity ?? 0) * (style.statBias.complexity ?? 1),
    cognition: (lineage.cognition ?? 0) * (style.statBias.cognition ?? 1),
    technology: (lineage.technology ?? 0) * (style.statBias.technology ?? 1),
    resilience: (lineage.resilience ?? 0) * (style.statBias.resilience ?? 1),
  };

  return Object.entries(scores).sort((left, right) => right[1] - left[1])[0]?.[0] ?? lineage.growthFocus ?? "vitality";
}

export function deriveLineageCardProfile(lineage) {
  const style = ROLE_CARD_STYLES[lineage.roleKey] ?? ROLE_CARD_STYLES.symbiotic;
  const branch = getEvolutionBranch(lineage, lineage.evolutionBranchKey);
  const influence = branchInfluence(lineage);
  const branchBias = branchStatBias(branch);
  const rand = createPRNG(`${lineage.id}:${lineage.name}:${lineage.nicheKey}:${lineage.birthTurn ?? 0}`);
  const styleTokens = orderedUnique([...(branch?.titleTokens ?? []), ...style.tokens, ...Array.from(lineage.name).slice(0, 2)]);
  const tokenA = pickByIndex(styleTokens, rand);
  const tokenB = pickByIndex(styleTokens.filter((token) => token !== tokenA), rand);
  const primaryPool = orderedUnique([...(branch?.primaryKeys ?? []), ...style.primaryKeys]);
  const secondaryPool = orderedUnique([...(branch?.secondaryKeys ?? []), ...style.secondaryKeys]);
  const costPool = orderedUnique([...(branch?.costKeys ?? []), ...style.costKeys]);
  const primaryKey = pickByIndex(primaryPool, rand);
  const secondaryKey = pickByIndex(secondaryPool.filter((key) => key !== primaryKey), rand);
  const costKey = pickByIndex(costPool.filter((key) => key !== primaryKey && key !== secondaryKey), rand);
  const mergedOperationWeights = Object.fromEntries(
    Object.keys(style.operationWeights).map((key) => [
      key,
      blendNumber(style.operationWeights[key], branch?.operationWeights?.[key] ?? style.operationWeights[key], influence),
    ]),
  );
  const operationWeights = boostedOperationWeights(lineage, mergedOperationWeights);
  const statBias = Object.fromEntries(
    Object.keys(style.statBias).map((key) => [key, blendNumber(style.statBias[key], branchBias[key] ?? style.statBias[key], influence)]),
  );
  const mergedStyle = { statBias };

  return {
    signature: `${tokenA}${tokenB}`,
    titleTokens: orderedUnique([
      ...(branch?.titleTokens ?? []),
      `${tokenA}${tokenB}`,
      `${tokenA}${Array.from(lineage.name)[0] ?? ""}`,
      `${Array.from(lineage.name)[0] ?? tokenA}${tokenB}`,
    ]),
    primaryKey,
    secondaryKey,
    costKey,
    operationWeights,
    preferredStat: influence >= 0.28 && branch?.preferredStat ? branch.preferredStat : preferredLineStat(lineage, mergedStyle),
    operationTitles: mergeOperationTitles(style.operationTitles, branch?.operationTitles),
    flavor: pickByIndex(orderedUnique([branch?.flavor, branch?.summary, ...style.flavor]), rand),
    civilizationStat:
      branch?.civilizationStat ??
      ((lineage.technology ?? 0) >= 5.2 ? "astral" : (lineage.cognition ?? 0) >= 5 ? "science" : (lineage.complexity ?? 0) >= 5 ? "cohesion" : null),
    statBias,
    branchKey: branch?.key ?? null,
    branchLabel: branch?.label ?? lineage.evolutionBranchLabel ?? "原生型",
    branchSummary: branch?.summary ?? lineage.evolutionBranchSummary ?? "这条谱系还没有形成稳定的定向进化路径。",
    evolutionLevel: lineage.evolutionLevel ?? 0,
  };
}
