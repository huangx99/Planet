import { roundTo } from "../../core/math.js";
import { createPRNG, pick } from "../../core/random.js";

const HIGH = "high";
const LOW = "low";
const BAND = "band";
const MAX_SPROUT_EVOLUTION_DEPTH = 5;

const ROOT_ARCHETYPES = [
  {
    key: "forge",
    label: "熔种",
    roleKey: "chemosynthetic",
    growthFocus: "resilience",
    nicheKeys: ["hydrothermal", "subsurface"],
    traits: ["耐热代谢", "矿物流汲取"],
    familyBias: ["forge", "burrow", "storm"],
  },
  {
    key: "drift",
    label: "漂种",
    roleKey: "phototrophic",
    growthFocus: "vitality",
    nicheKeys: ["pelagic", "aerial"],
    traits: ["浮游扩张", "光能捕获"],
    familyBias: ["reef", "sky", "verdant"],
  },
  {
    key: "shore",
    label: "岸种",
    roleKey: "symbiotic",
    growthFocus: "complexity",
    nicheKeys: ["littoral", "continental"],
    traits: ["边界共栖", "潮汐适应"],
    familyBias: ["reef", "burrow", "hive"],
  },
  {
    key: "burrow",
    label: "穴种",
    roleKey: "chemosynthetic",
    growthFocus: "resilience",
    nicheKeys: ["subsurface", "continental"],
    traits: ["地下休眠", "裂隙迁移"],
    familyBias: ["burrow", "forge", "frost"],
  },
  {
    key: "frost",
    label: "霜种",
    roleKey: "symbiotic",
    growthFocus: "resilience",
    nicheKeys: ["cryo", "subsurface"],
    traits: ["低耗休眠", "冰缘复苏"],
    familyBias: ["frost", "burrow", "verdant"],
  },
  {
    key: "reef",
    label: "潮种",
    roleKey: "grazer",
    growthFocus: "vitality",
    nicheKeys: ["littoral", "pelagic"],
    traits: ["群游滤食", "潮岸迁移"],
    familyBias: ["reef", "predator", "verdant"],
  },
  {
    key: "sky",
    label: "云种",
    roleKey: "phototrophic",
    growthFocus: "complexity",
    nicheKeys: ["aerial", "pelagic"],
    traits: ["高空飘浮", "气流迁徙"],
    familyBias: ["sky", "orbital", "verdant"],
  },
  {
    key: "predator",
    label: "猎种",
    roleKey: "predatory",
    growthFocus: "complexity",
    nicheKeys: ["continental", "pelagic"],
    traits: ["快速竞争", "猎食突进"],
    familyBias: ["predator", "hive", "forge"],
  },
  {
    key: "hive",
    label: "巢种",
    roleKey: "toolbearing",
    growthFocus: "cognition",
    nicheKeys: ["continental", "littoral"],
    traits: ["协作筑巢", "长期记忆"],
    familyBias: ["hive", "verdant", "orbital"],
  },
  {
    key: "orbital",
    label: "星种",
    roleKey: "orbital",
    growthFocus: "technology",
    nicheKeys: ["aerial", "continental"],
    traits: ["远距感知", "结构偏好"],
    familyBias: ["orbital", "sky", "hive"],
  },
];

const FAMILY_LIBRARY = [
  {
    key: "forge",
    label: "熔泉线",
    summary: "偏向热泉、地幔裂口和极端化学代谢。",
    trophicRoleKey: "producer",
    preferredStat: "resilience",
    primaryKeys: ["geology", "lifePotential"],
    secondaryKeys: ["water", "magneticField"],
    costKeys: ["atmosphere", "water"],
    titleTokens: ["熔", "泉", "核", "裂"],
    phases: { microbe: ["菌", "芽"], fauna: ["脊", "壳"], sapient: ["巢", "议"], astral: ["舰", "裔"] },
    envTargets: [
      { key: "geology", mode: HIGH, min: 5.2, weight: 0.28 },
      { key: "temperatureC", mode: BAND, min: -20, max: 110, weight: 0.16 },
      { key: "water", mode: BAND, min: 2.2, max: 8.4, weight: 0.12 },
    ],
    statWeights: { resilience: 0.28, vitality: 0.08, complexity: 0.08 },
    operationTitles: {
      adapt: ["熔护", "泉稳", "裂壳"],
      dormancy: ["封泉", "潜核", "眠壳"],
      expand: ["熔殖", "泉涌", "裂扩"],
      differentiate: ["熔裂", "泉分", "裂脉"],
      organize: ["核议", "泉序", "熔构"],
    },
    operationWeights: { adapt: 1.18, dormancy: 1.04, expand: 0.94, differentiate: 1.08, organize: 0.88 },
  },
  {
    key: "reef",
    label: "潮岸线",
    summary: "偏向海岸、远洋和边界高生物量扩张。",
    trophicRoleKey: "producer",
    preferredStat: "vitality",
    primaryKeys: ["water", "lifePotential"],
    secondaryKeys: ["atmosphere", "temperatureC"],
    costKeys: ["geology", "magneticField"],
    titleTokens: ["潮", "岸", "湾", "汐"],
    phases: { microbe: ["藻", "膜"], fauna: ["鳍", "潮"], sapient: ["城", "族"], astral: ["港", "潮"] },
    envTargets: [
      { key: "water", mode: HIGH, min: 4.6, weight: 0.28 },
      { key: "atmosphere", mode: BAND, min: 3.8, max: 7.2, weight: 0.14 },
      { key: "lifePotential", mode: HIGH, min: 4.4, weight: 0.2 },
    ],
    statWeights: { vitality: 0.28, complexity: 0.12, resilience: 0.06 },
    operationTitles: {
      adapt: ["潮护", "岸稳", "汐转"],
      dormancy: ["伏潮", "潜湾", "静汐"],
      expand: ["涨潮", "漫岸", "扩湾"],
      differentiate: ["裂鳍", "分湾", "变潮"],
      organize: ["潮序", "岸议", "湾构"],
    },
    operationWeights: { adapt: 0.96, dormancy: 0.86, expand: 1.2, differentiate: 1.06, organize: 0.98 },
  },
  {
    key: "burrow",
    label: "穴壳线",
    summary: "偏向地下孔隙、岩层空腔和长期休眠。",
    trophicRoleKey: "symbiont",
    preferredStat: "resilience",
    primaryKeys: ["geology", "magneticField"],
    secondaryKeys: ["water", "lifePotential"],
    costKeys: ["atmosphere", "temperatureC"],
    titleTokens: ["穴", "壳", "岩", "阱"],
    phases: { microbe: ["胞", "芽"], fauna: ["壳", "穴"], sapient: ["庭", "族"], astral: ["穹", "舰"] },
    envTargets: [
      { key: "geology", mode: HIGH, min: 4.8, weight: 0.24 },
      { key: "magneticField", mode: HIGH, min: 3.6, weight: 0.12 },
      { key: "temperatureC", mode: BAND, min: -50, max: 90, weight: 0.16 },
    ],
    statWeights: { resilience: 0.28, complexity: 0.08, vitality: 0.06 },
    operationTitles: {
      adapt: ["穴护", "壳稳", "岩闭"],
      dormancy: ["封穴", "岩眠", "潜壳"],
      expand: ["钻殖", "拓穴", "蔓岩"],
      differentiate: ["裂穴", "分壳", "层变"],
      organize: ["穴序", "岩议", "层构"],
    },
    operationWeights: { adapt: 1.18, dormancy: 1.1, expand: 0.92, differentiate: 1.02, organize: 0.92 },
  },
  {
    key: "frost",
    label: "冰眠线",
    summary: "偏向低温环境、周期性冻结和缓慢代谢。",
    trophicRoleKey: "symbiont",
    preferredStat: "resilience",
    primaryKeys: ["temperatureC", "water"],
    secondaryKeys: ["lifePotential", "magneticField"],
    costKeys: ["atmosphere", "geology"],
    titleTokens: ["霜", "冰", "眠", "棱"],
    phases: { microbe: ["眠", "孢"], fauna: ["蹄", "壳"], sapient: ["庭", "智"], astral: ["冠", "裔"] },
    envTargets: [
      { key: "temperatureC", mode: LOW, max: 8, weight: 0.26 },
      { key: "water", mode: BAND, min: 2.2, max: 8.4, weight: 0.14 },
      { key: "magneticField", mode: HIGH, min: 2.8, weight: 0.1 },
    ],
    statWeights: { resilience: 0.24, vitality: 0.06, complexity: 0.08 },
    operationTitles: {
      adapt: ["霜护", "冰稳", "眠壳"],
      dormancy: ["寒眠", "封晶", "潜霜"],
      expand: ["霜殖", "扩冰", "雪涌"],
      differentiate: ["裂晶", "分霜", "寒变"],
      organize: ["寒序", "晶议", "霜构"],
    },
    operationWeights: { adapt: 1.2, dormancy: 1.08, expand: 0.9, differentiate: 1.04, organize: 0.9 },
  },
  {
    key: "sky",
    label: "云帆线",
    summary: "偏向高空、云幕层和大气承托。",
    trophicRoleKey: "producer",
    preferredStat: "complexity",
    primaryKeys: ["atmosphere", "magneticField"],
    secondaryKeys: ["water", "lifePotential"],
    costKeys: ["geology", "temperatureC"],
    titleTokens: ["云", "帆", "穹", "羽"],
    phases: { microbe: ["浮", "雾"], fauna: ["羽", "帆"], sapient: ["塔", "民"], astral: ["桥", "翼"] },
    envTargets: [
      { key: "atmosphere", mode: HIGH, min: 5.1, weight: 0.28 },
      { key: "magneticField", mode: HIGH, min: 4.2, weight: 0.14 },
      { key: "water", mode: BAND, min: 3.2, max: 8.8, weight: 0.1 },
    ],
    statWeights: { complexity: 0.24, vitality: 0.1, cognition: 0.06 },
    operationTitles: {
      adapt: ["云护", "穹稳", "翼转"],
      dormancy: ["悬眠", "封穹", "静翼"],
      expand: ["扬帆", "铺云", "展穹"],
      differentiate: ["裂翼", "分穹", "云变"],
      organize: ["云序", "穹议", "翼构"],
    },
    operationWeights: { adapt: 1, dormancy: 0.88, expand: 1.08, differentiate: 1.14, organize: 1.04 },
  },
  {
    key: "predator",
    label: "猎潮线",
    summary: "偏向捕食、竞争和高压演化。",
    trophicRoleKey: "predator",
    preferredStat: "complexity",
    primaryKeys: ["lifePotential", "temperatureC"],
    secondaryKeys: ["water", "atmosphere"],
    costKeys: ["lifePotential", "water"],
    titleTokens: ["猎", "锋", "潮", "喉"],
    phases: { microbe: ["噬", "刺"], fauna: ["锋", "喉"], sapient: ["团", "群"], astral: ["旗", "裔"] },
    envTargets: [
      { key: "lifePotential", mode: HIGH, min: 4.8, weight: 0.26 },
      { key: "temperatureC", mode: BAND, min: -12, max: 80, weight: 0.12 },
      { key: "water", mode: BAND, min: 2.4, max: 8.2, weight: 0.08 },
    ],
    statWeights: { complexity: 0.22, vitality: 0.12, cognition: 0.08 },
    operationTitles: {
      adapt: ["伏猎", "硬喉", "锋转"],
      dormancy: ["潜锋", "静猎", "伏潮"],
      expand: ["掠场", "夺域", "扑潮"],
      differentiate: ["裂喉", "分锋", "猎变"],
      organize: ["群猎", "锋议", "袭构"],
    },
    operationWeights: { adapt: 0.94, dormancy: 0.84, expand: 1.14, differentiate: 1.16, organize: 1 },
  },
  {
    key: "verdant",
    label: "群林线",
    summary: "偏向共生网络、植被覆盖和多层生物量。",
    trophicRoleKey: "producer",
    preferredStat: "vitality",
    primaryKeys: ["lifePotential", "water"],
    secondaryKeys: ["atmosphere", "geology"],
    costKeys: ["temperatureC", "magneticField"],
    titleTokens: ["林", "芽", "蔓", "巢"],
    phases: { microbe: ["芽", "膜"], fauna: ["蹄", "冠"], sapient: ["庭", "民"], astral: ["环", "裔"] },
    envTargets: [
      { key: "lifePotential", mode: HIGH, min: 5.1, weight: 0.28 },
      { key: "water", mode: HIGH, min: 4.2, weight: 0.14 },
      { key: "atmosphere", mode: BAND, min: 4.1, max: 7.4, weight: 0.1 },
    ],
    statWeights: { vitality: 0.24, complexity: 0.1, cognition: 0.06 },
    operationTitles: {
      adapt: ["芽护", "蔓稳", "林转"],
      dormancy: ["伏芽", "藏蔓", "静林"],
      expand: ["蔓延", "铺林", "涨芽"],
      differentiate: ["裂蔓", "分冠", "林变"],
      organize: ["林序", "庭议", "蔓构"],
    },
    operationWeights: { adapt: 0.96, dormancy: 0.88, expand: 1.18, differentiate: 1.1, organize: 1.02 },
  },
  {
    key: "hive",
    label: "巢群线",
    summary: "偏向群体协作、社会分工和工具萌芽。",
    trophicRoleKey: "sapient",
    preferredStat: "cognition",
    civilizationStat: "cohesion",
    primaryKeys: ["geology", "atmosphere"],
    secondaryKeys: ["lifePotential", "water"],
    costKeys: ["temperatureC", "lifePotential"],
    titleTokens: ["巢", "群", "构", "庭"],
    phases: { microbe: ["簇", "网"], fauna: ["巢", "群"], sapient: ["庭", "族"], astral: ["城", "环"] },
    envTargets: [
      { key: "atmosphere", mode: BAND, min: 4.4, max: 7.4, weight: 0.16 },
      { key: "geology", mode: BAND, min: 3.2, max: 6.8, weight: 0.12 },
      { key: "lifePotential", mode: HIGH, min: 4.8, weight: 0.14 },
    ],
    statWeights: { cognition: 0.24, complexity: 0.12, technology: 0.06 },
    operationTitles: {
      adapt: ["巢护", "群稳", "构整"],
      dormancy: ["封巢", "静群", "停构"],
      expand: ["扩巢", "铺群", "展庭"],
      differentiate: ["裂庭", "分工", "群变"],
      organize: ["群议", "巢序", "构联"],
    },
    operationWeights: { adapt: 1.02, dormancy: 0.86, expand: 1, differentiate: 1.08, organize: 1.24 },
  },
  {
    key: "storm",
    label: "磁暴线",
    summary: "偏向磁场、辐射耐受和高能感知。",
    trophicRoleKey: "symbiont",
    preferredStat: "resilience",
    primaryKeys: ["magneticField", "atmosphere"],
    secondaryKeys: ["temperatureC", "lifePotential"],
    costKeys: ["water", "geology"],
    titleTokens: ["磁", "暴", "极", "穹"],
    phases: { microbe: ["极", "孢"], fauna: ["鳍", "穹"], sapient: ["塔", "智"], astral: ["环", "帆"] },
    envTargets: [
      { key: "magneticField", mode: HIGH, min: 4.8, weight: 0.26 },
      { key: "atmosphere", mode: HIGH, min: 4.2, weight: 0.12 },
      { key: "temperatureC", mode: BAND, min: -40, max: 80, weight: 0.08 },
    ],
    statWeights: { resilience: 0.22, cognition: 0.1, technology: 0.06 },
    operationTitles: {
      adapt: ["磁护", "穹稳", "极转"],
      dormancy: ["静磁", "潜穹", "封极"],
      expand: ["展极", "铺磁", "涨穹"],
      differentiate: ["裂极", "分磁", "暴变"],
      organize: ["极议", "穹序", "磁构"],
    },
    operationWeights: { adapt: 1.16, dormancy: 0.96, expand: 0.96, differentiate: 1.04, organize: 1.08 },
  },
  {
    key: "orbital",
    label: "远航线",
    summary: "偏向结构感知、轨道扩展和星海文明。",
    trophicRoleKey: "sapient",
    preferredStat: "technology",
    civilizationStat: "astral",
    primaryKeys: ["magneticField", "geology"],
    secondaryKeys: ["atmosphere", "lifePotential"],
    costKeys: ["water", "temperatureC"],
    titleTokens: ["轨", "帆", "桥", "星"],
    phases: { microbe: ["针", "膜"], fauna: ["翼", "桥"], sapient: ["城", "航"], astral: ["轨", "裔"] },
    envTargets: [
      { key: "magneticField", mode: HIGH, min: 4.2, weight: 0.16 },
      { key: "geology", mode: BAND, min: 3.4, max: 7.2, weight: 0.12 },
      { key: "atmosphere", mode: HIGH, min: 4.2, weight: 0.08 },
    ],
    statWeights: { technology: 0.26, cognition: 0.12, complexity: 0.06 },
    operationTitles: {
      adapt: ["校轨", "稳桥", "护帆"],
      dormancy: ["封轨", "静帆", "冷桥"],
      expand: ["升轨", "铺桥", "展帆"],
      differentiate: ["裂轨", "分桥", "星变"],
      organize: ["轨议", "联桥", "星构"],
    },
    operationWeights: { adapt: 1.04, dormancy: 0.88, expand: 1.04, differentiate: 1, organize: 1.26 },
  },
];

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

function habitatTokenForPlanet(planet, ecosystem) {
  const dominantKey = ecosystem?.dominantNiche?.key;
  const map = {
    hydrothermal: "泉",
    pelagic: "海",
    littoral: "湾",
    continental: "陆",
    aerial: "云",
    cryo: "冰",
    subsurface: "穴",
  };
  return map[dominantKey] ?? (planet?.kind === "oceanic" ? "海" : planet?.kind === "ice" ? "冰" : "陆");
}

function basePrefixForStar(star) {
  if (star?.typeLabel?.includes("F型")) {
    return "曜";
  }
  if (star?.typeLabel?.includes("K型")) {
    return "砂";
  }
  if (star?.typeLabel?.includes("M型")) {
    return "赤";
  }
  return "青";
}

function familyScore(family, archetype, environment, ecosystem, star, planet, rand) {
  const targetScore = (family.envTargets ?? []).reduce(
    (sum, target) => sum + scoreTarget(environment[target.key] ?? 0, target) * (target.weight ?? 0),
    0,
  );
  const biasScore = archetype.familyBias.includes(family.key) ? 0.32 : 0;
  const nicheScore = archetype.nicheKeys.includes(ecosystem?.dominantNiche?.key) ? 0.12 : 0;
  const orbitScore =
    family.key === "orbital"
      ? Math.max((planet?.environment?.magneticField ?? environment.magneticField ?? 0) - 4, 0) * 0.04 + (star?.luminosity ?? 0) * 0.03
      : 0;
  const coldScore = family.key === "frost" ? Math.max(-(environment.temperatureC ?? 0), 0) * 0.004 : 0;
  const heatScore = family.key === "forge" ? Math.max(environment.temperatureC ?? 0, 0) * 0.003 : 0;
  return roundTo(targetScore + biasScore + nicheScore + orbitScore + coldScore + heatScore + rand() * 0.04, 3);
}

function distinctTopFamilies(scoredFamilies, count = 6) {
  return scoredFamilies
    .slice()
    .sort((left, right) => right.score - left.score)
    .slice(0, count)
    .map((entry) => entry.family);
}

function rootFamilyIndexes(families, scoredFamilies) {
  const topTwo = scoredFamilies
    .slice()
    .sort((left, right) => right.score - left.score)
    .slice(0, 2)
    .map((entry) => families.findIndex((family) => family.key === entry.family.key))
    .filter((index) => index >= 0);

  if (topTwo.length >= 2) {
    return topTwo;
  }
  return [0, Math.min(1, families.length - 1)];
}

function pickNicheForArchetype(archetype, ecosystem) {
  const preferred = ecosystem.niches.find((niche) => archetype.nicheKeys.includes(niche.key) && niche.score >= 3);
  return preferred?.key ?? ecosystem.niches.find((niche) => archetype.nicheKeys.includes(niche.key))?.key ?? ecosystem.dominantNiche.key;
}

function evolutionConfigForArchetype(seedKey, archetype, environment, ecosystem, star, planet, index) {
  const rand = createPRNG(`${seedKey}:sprout-evo:${archetype.key}:${index}`);
  const scoredFamilies = FAMILY_LIBRARY.map((family) => ({
    family,
    score: familyScore(family, archetype, environment, ecosystem, star, planet, rand),
  }));
  const families = distinctTopFamilies(scoredFamilies, 6);
  const roots = rootFamilyIndexes(families, scoredFamilies);

  return {
    basePrefix: basePrefixForStar(star),
    habitatToken: habitatTokenForPlanet(planet, ecosystem),
    speciesName: `${planet?.name ?? "母星"}${archetype.label}`,
    maxDepth: MAX_SPROUT_EVOLUTION_DEPTH,
    rootFamilyIndexes: roots,
    families,
  };
}

export function createSproutSeedProfiles({ seedKey, environment, ecosystem, star, planet }) {
  return ROOT_ARCHETYPES.map((archetype, index) => {
    const rand = createPRNG(`${seedKey}:sprout:${archetype.key}:${index}`);
    const nicheKey = pickNicheForArchetype(archetype, ecosystem);
    const nicheLabel = ecosystem.niches.find((niche) => niche.key === nicheKey)?.label ?? ecosystem.dominantNiche.label;
    const evolution = evolutionConfigForArchetype(seedKey, archetype, environment, ecosystem, star, planet, index);

    return {
      key: `sprout:${archetype.key}:${index + 1}`,
      label: `${planet?.name ?? "母星"}${archetype.label}`,
      summary: `${planet?.name ?? "母星"}的 ${archetype.label} 生命萌芽，当前更容易在 ${nicheLabel} 打开第一条进化路。`,
      roleKey: archetype.roleKey,
      roleLabel: "生命萌芽",
      nicheKey,
      traits: [...archetype.traits, `${star?.typeLabel ?? "恒星"} 辐照适应`, `${planet?.typeLabel ?? "母星"}环境塑形`],
      unlockStageIndex: 1,
      growthFocus: archetype.growthFocus,
      statBase: {
        vitality: roundTo(1.1 + rand() * 0.8 + (environment.lifePotential ?? 0) * 0.06, 1),
        complexity: roundTo(0.3 + rand() * 0.5, 1),
        resilience: roundTo(1.2 + rand() * 0.9 + (environment.magneticField ?? 0) * 0.04, 1),
      },
      evolution,
    };
  });
}
