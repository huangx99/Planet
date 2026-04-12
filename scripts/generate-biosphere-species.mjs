import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BIOSPHERE_TEMPLATES } from "../src/domain/gameplay/biospheres.js";
import { EARTH_SPECIES_TEMPLATES } from "../src/domain/gameplay/biosphereSpecies/earthData.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const outputRoot = path.join(repoRoot, "src/domain/gameplay/biosphereSpecies/generated");

const CLIMATE_TAG = {
  glacial: "霜",
  cold: "寒",
  temperate: "青",
  warm: "曜",
  searing: "熔",
};

const HYDROLOGY_TAG = {
  wastes: "荒",
  coast: "潮",
  ocean: "海",
  cloudsea: "云",
  rift: "裂",
};

const ENGINE_TAG = {
  stable: "域",
  volatile: "潮",
};

const NICHE_TOKEN = {
  hydrothermal: "泉",
  pelagic: "洋",
  littoral: "岸",
  continental: "陆",
  aerial: "云",
  cryo: "冰",
  subsurface: "穴",
};

const VARIANT_PREFIXES = ["玄", "曜", "岚", "烁", "澈", "弦", "陵", "泽", "棘", "穹"];
const VARIANT_SUFFIXES = ["体", "群", "种", "簇", "裔"];
const VARIANT_TRAITS = ["群体漂移", "局地定殖", "季节迁移", "耐压壳层", "快速扩张", "低耗休眠", "高繁殖率", "长寿谱系", "共栖依赖", "脉冲爆发"];

const ROLE_ARCHETYPES = [
  {
    key: "chemosynthetic",
    roleLabel: "化能菌幕",
    unlockStageIndex: 1,
    growthFocus: "resilience",
    nicheKeys: ["hydrothermal", "subsurface"],
    traits: ["矿物流代谢", "耐压胞壁", "裂隙休眠"],
    statBase: { vitality: 1.4, resilience: 2.2, complexity: 0.5 },
    speciesCore: "菌",
    speciesTail: "群",
    branchConfigs: [
      {
        key: "bastion",
        label: "壳垒线",
        summary: "向厚壳、堡垒化和极端耐受演化。",
        niches: ["subsurface", "cryo", "hydrothermal"],
        envTargets: [
          { key: "geology", mode: "high", min: 4.8, weight: 0.26 },
          { key: "temperatureC", mode: "band", min: -220, max: 70, weight: 0.22 },
          { key: "magneticField", mode: "band", min: 2.4, max: 8.6, weight: 0.14 },
        ],
        statWeights: { resilience: 0.34, vitality: 0.12, complexity: 0.12, cognition: 0.06, technology: 0.04 },
        preferredStat: "resilience",
        civilizationStat: null,
        primaryKeys: ["geology", "temperatureC", "lifePotential"],
        secondaryKeys: ["magneticField", "water"],
        costKeys: ["atmosphere", "water", "lifePotential"],
        titleTokens: ["壳垒", "晶堡", "穴城"],
        operationTitles: { adapt: ["硬壳", "固壁", "冻甲"], dormancy: ["封眠", "伏穴", "静壳"], expand: ["裂殖", "筑垒", "扩层"], differentiate: ["分壳", "生棘", "裂甲"], organize: ["壳议", "堡序", "层盟"] },
        operationWeights: { adapt: 1.18, dormancy: 1.06, expand: 0.92, differentiate: 0.96, organize: 0.84 },
        trophicRoleKey: "detritivore",
        phases: {
          microbe: ["囊体", "膜簇", "壳芽", "晶群", "脊孢"],
          fauna: ["穴虫", "甲兽", "脊兽", "堡兽", "裂壳兽"],
          sapient: ["壳手民", "穴议民", "脊城民", "地穹民", "堡主民"],
          astral: ["环垒裔", "轨窟裔", "远征裔", "星垒裔", "播种裔"],
        },
      },
      {
        key: "burrowmind",
        label: "穴智线",
        summary: "向穴居协作、长期记忆和地下智慧体演化。",
        niches: ["subsurface", "hydrothermal", "continental"],
        envTargets: [
          { key: "geology", mode: "high", min: 5, weight: 0.22 },
          { key: "atmosphere", mode: "low", max: 6.2, weight: 0.12 },
          { key: "lifePotential", mode: "high", min: 4.4, weight: 0.18 },
        ],
        statWeights: { resilience: 0.18, complexity: 0.18, cognition: 0.24, technology: 0.08, vitality: 0.08 },
        preferredStat: "cognition",
        civilizationStat: "science",
        primaryKeys: ["geology", "lifePotential", "magneticField"],
        secondaryKeys: ["water", "atmosphere"],
        costKeys: ["temperatureC", "water", "atmosphere"],
        titleTokens: ["穴智", "地录", "岩议"],
        operationTitles: { adapt: ["稳穴", "补层", "护巢"], dormancy: ["潜眠", "深伏", "静层"], expand: ["铺穴", "拓层", "裂域"], differentiate: ["分巢", "增脑", "织穴"], organize: ["穴议", "岩录", "层序"] },
        operationWeights: { adapt: 1.04, dormancy: 0.96, expand: 0.94, differentiate: 1.1, organize: 1.2 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["潜胞", "矿丝", "穴团", "静膜", "巢核"],
          fauna: ["掘虫", "巢兽", "穴蜥", "岩脊兽", "巢主兽"],
          sapient: ["穴民", "岩录者", "层议民", "地穹族", "矿史王"],
          astral: ["环穴裔", "轨录裔", "远矿裔", "星窟裔", "播穴裔"],
        },
      },
      {
        key: "forgebeast",
        label: "熔脊线",
        summary: "向大型甲脊异兽和高压运动体演化。",
        niches: ["hydrothermal", "subsurface", "continental"],
        envTargets: [
          { key: "temperatureC", mode: "band", min: -80, max: 140, weight: 0.22 },
          { key: "geology", mode: "high", min: 5.6, weight: 0.24 },
          { key: "lifePotential", mode: "high", min: 4.2, weight: 0.12 },
        ],
        statWeights: { vitality: 0.22, resilience: 0.18, complexity: 0.22, cognition: 0.08, technology: 0.04 },
        preferredStat: "complexity",
        civilizationStat: null,
        primaryKeys: ["geology", "temperatureC", "water"],
        secondaryKeys: ["lifePotential", "magneticField"],
        costKeys: ["atmosphere", "water", "lifePotential"],
        titleTokens: ["熔脊", "炉脉", "裂兽"],
        operationTitles: { adapt: ["固脊", "锻甲", "护脉"], dormancy: ["炉眠", "封脊", "静棘"], expand: ["裂场", "拓脉", "涨群"], differentiate: ["分棘", "裂颚", "铸形"], organize: ["群猎", "脊序", "炉盟"] },
        operationWeights: { adapt: 1, dormancy: 0.88, expand: 1.1, differentiate: 1.16, organize: 0.94 },
        trophicRoleKey: "predator",
        phases: {
          microbe: ["热囊", "熔丝", "炉芽", "脊膜", "裂群"],
          fauna: ["脉虫", "炉兽", "甲蜥", "裂脊兽", "熔冠兽"],
          sapient: ["炉手民", "脊王族", "熔议民", "裂冠主", "地焰王"],
          astral: ["环炉裔", "轨焰裔", "远脊裔", "星炉裔", "播焰裔"],
        },
      },
    ],
  },
  {
    key: "phototrophic",
    roleLabel: "光合浮膜",
    unlockStageIndex: 1,
    growthFocus: "vitality",
    nicheKeys: ["pelagic", "littoral", "aerial"],
    traits: ["光捕获", "潮汐铺面", "群游扩张"],
    statBase: { vitality: 1.8, resilience: 1.4, complexity: 0.6 },
    speciesCore: "藻",
    speciesTail: "幕",
    branchConfigs: [
      {
        key: "bloom",
        label: "光幕线",
        summary: "向大规模光幕、生物海和高产能体系演化。",
        niches: ["pelagic", "littoral", "aerial"],
        envTargets: [
          { key: "water", mode: "high", min: 4.6, weight: 0.24 },
          { key: "atmosphere", mode: "high", min: 4.2, weight: 0.18 },
          { key: "lifePotential", mode: "high", min: 5, weight: 0.24 },
        ],
        statWeights: { vitality: 0.34, complexity: 0.12, cognition: 0.08, resilience: 0.08, technology: 0.04 },
        preferredStat: "vitality",
        civilizationStat: null,
        primaryKeys: ["water", "lifePotential", "atmosphere"],
        secondaryKeys: ["magneticField", "temperatureC"],
        costKeys: ["geology", "temperatureC", "magneticField"],
        titleTokens: ["光幕", "潮藻", "海辉"],
        operationTitles: { adapt: ["稳幕", "固辉", "护藻"], dormancy: ["眠潮", "静幕", "藏辉"], expand: ["铺海", "涨幕", "播辉"], differentiate: ["分藻", "裂幕", "映潮"], organize: ["群耀", "潮序", "曜盟"] },
        operationWeights: { adapt: 0.9, dormancy: 0.82, expand: 1.26, differentiate: 1.06, organize: 0.94 },
        trophicRoleKey: "producer",
        phases: {
          microbe: ["藻点", "辉膜", "潮簇", "映团", "群幕"],
          fauna: ["浮鳐", "潮鳍兽", "云滑兽", "巨帆兽", "海曜兽"],
          sapient: ["潮歌民", "辉议民", "海盟族", "天湾民", "海王民"],
          astral: ["环辉裔", "轨潮裔", "远洋裔", "星帆裔", "播光裔"],
        },
      },
      {
        key: "reefmind",
        label: "潮民线",
        summary: "向海岸工具种、海民城邦和远洋文明演化。",
        niches: ["littoral", "pelagic", "continental"],
        envTargets: [
          { key: "water", mode: "band", min: 3.8, max: 8.8, weight: 0.22 },
          { key: "lifePotential", mode: "high", min: 5.2, weight: 0.18 },
          { key: "atmosphere", mode: "band", min: 4.2, max: 7.6, weight: 0.12 },
        ],
        statWeights: { vitality: 0.14, complexity: 0.16, cognition: 0.24, technology: 0.14, resilience: 0.06 },
        preferredStat: "cognition",
        civilizationStat: "cohesion",
        primaryKeys: ["water", "atmosphere", "lifePotential"],
        secondaryKeys: ["magneticField", "geology"],
        costKeys: ["temperatureC", "lifePotential", "geology"],
        titleTokens: ["潮民", "海歌", "湾议"],
        operationTitles: { adapt: ["稳湾", "护潮", "整群"], dormancy: ["封湾", "静潮", "伏汐"], expand: ["拓岸", "联湾", "涨群"], differentiate: ["分潮", "裂歌", "织湾"], organize: ["海议", "潮盟", "港序"] },
        operationWeights: { adapt: 0.94, dormancy: 0.88, expand: 1.02, differentiate: 1.08, organize: 1.18 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["潮胞", "湾膜", "歌团", "汐群", "辉巢"],
          fauna: ["湾虫", "海翼兽", "潮鳐兽", "歌帆兽", "湾主兽"],
          sapient: ["海民", "潮议者", "湾港民", "远洋民", "海统王"],
          astral: ["环海裔", "轨歌裔", "远潮裔", "星港裔", "播海裔"],
        },
      },
      {
        key: "sunfliers",
        label: "曜翼线",
        summary: "向高空浮游、云海异兽和光帆远航种演化。",
        niches: ["aerial", "pelagic", "littoral"],
        envTargets: [
          { key: "atmosphere", mode: "high", min: 5.2, weight: 0.24 },
          { key: "water", mode: "high", min: 4.6, weight: 0.16 },
          { key: "magneticField", mode: "band", min: 3.4, max: 8.2, weight: 0.12 },
        ],
        statWeights: { vitality: 0.18, complexity: 0.18, cognition: 0.2, technology: 0.1, resilience: 0.06 },
        preferredStat: "complexity",
        civilizationStat: "science",
        primaryKeys: ["atmosphere", "water", "magneticField"],
        secondaryKeys: ["lifePotential", "temperatureC"],
        costKeys: ["geology", "temperatureC", "lifePotential"],
        titleTokens: ["曜翼", "云帆", "辉翔"],
        operationTitles: { adapt: ["整翼", "稳帆", "护幕"], dormancy: ["伏云", "静帆", "藏翼"], expand: ["张帆", "铺云", "越潮"], differentiate: ["裂翼", "增鳍", "映羽"], organize: ["云议", "帆盟", "翼序"] },
        operationWeights: { adapt: 0.92, dormancy: 0.86, expand: 1.04, differentiate: 1.1, organize: 1.14 },
        trophicRoleKey: "grazer",
        phases: {
          microbe: ["辉点", "云膜", "翼团", "浮簇", "曜群"],
          fauna: ["翔虫", "帆鳐", "云翼兽", "穹帆兽", "天曜兽"],
          sapient: ["云民", "帆议者", "穹港民", "天航民", "曜主民"],
          astral: ["环云裔", "轨翼裔", "远帆裔", "星穹裔", "播曜裔"],
        },
      },
    ],
  },
  {
    key: "symbiotic",
    roleLabel: "共生网群",
    unlockStageIndex: 2,
    growthFocus: "complexity",
    nicheKeys: ["littoral", "continental", "subsurface"],
    traits: ["共生节点", "资源互换", "巢体拼接"],
    statBase: { vitality: 1.5, resilience: 1.6, complexity: 0.9 },
    speciesCore: "巢",
    speciesTail: "群",
    branchConfigs: [
      {
        key: "hive",
        label: "联巢线",
        summary: "向巨型共巢体、群体器官和蜂巢社会演化。",
        niches: ["littoral", "continental", "subsurface"],
        envTargets: [
          { key: "lifePotential", mode: "high", min: 5, weight: 0.26 },
          { key: "water", mode: "band", min: 3.2, max: 7.4, weight: 0.16 },
          { key: "atmosphere", mode: "band", min: 3.8, max: 7.4, weight: 0.12 },
        ],
        statWeights: { complexity: 0.34, vitality: 0.12, resilience: 0.12, cognition: 0.12, technology: 0.04 },
        preferredStat: "complexity",
        civilizationStat: "cohesion",
        primaryKeys: ["lifePotential", "water", "atmosphere"],
        secondaryKeys: ["geology", "magneticField"],
        costKeys: ["temperatureC", "geology", "water"],
        titleTokens: ["联巢", "群巢", "织盟"],
        operationTitles: { adapt: ["固巢", "护群", "稳链"], dormancy: ["封巢", "潜群", "静寄"], expand: ["铺巢", "织域", "联群"], differentiate: ["分巢", "裂链", "织体"], organize: ["巢议", "群盟", "巢序"] },
        operationWeights: { adapt: 0.96, dormancy: 0.92, expand: 1.08, differentiate: 1.18, organize: 1.16 },
        trophicRoleKey: "symbiont",
        phases: {
          microbe: ["寄胞", "联团", "巢膜", "织群", "共核"],
          fauna: ["巢虫", "群兽", "结脊兽", "母巢兽", "联冠兽"],
          sapient: ["巢民", "群议者", "联邦民", "巢脑民", "共主民"],
          astral: ["环巢裔", "轨群裔", "远盟裔", "星巢裔", "播巢裔"],
        },
      },
      {
        key: "broodbeast",
        label: "群兽线",
        summary: "向复合躯体、共生巨兽和多器官群落演化。",
        niches: ["continental", "littoral", "subsurface"],
        envTargets: [
          { key: "lifePotential", mode: "high", min: 5.2, weight: 0.2 },
          { key: "geology", mode: "band", min: 3, max: 8.2, weight: 0.14 },
          { key: "water", mode: "band", min: 2.8, max: 7.4, weight: 0.14 },
        ],
        statWeights: { complexity: 0.26, vitality: 0.18, resilience: 0.12, cognition: 0.1, technology: 0.04 },
        preferredStat: "vitality",
        civilizationStat: null,
        primaryKeys: ["lifePotential", "geology", "water"],
        secondaryKeys: ["atmosphere", "magneticField"],
        costKeys: ["temperatureC", "lifePotential", "atmosphere"],
        titleTokens: ["群兽", "巢冠", "共躯"],
        operationTitles: { adapt: ["补群", "护躯", "整膜"], dormancy: ["静巢", "伏团", "封巢"], expand: ["裂巢", "涨群", "蔓域"], differentiate: ["分躯", "生冠", "裂颚"], organize: ["群猎", "巢卫", "体序"] },
        operationWeights: { adapt: 0.94, dormancy: 0.86, expand: 1.1, differentiate: 1.12, organize: 0.98 },
        trophicRoleKey: "grazer",
        phases: {
          microbe: ["群胞", "寄簇", "巢芽", "链群", "合核"],
          fauna: ["群虫", "冠兽", "巢脊兽", "合躯兽", "母王兽"],
          sapient: ["群工民", "巢卫民", "共冠民", "合城民", "群王民"],
          astral: ["环群裔", "轨巢裔", "远躯裔", "星冠裔", "播群裔"],
        },
      },
      {
        key: "chorusmind",
        label: "群脑线",
        summary: "向分布式意识、群脑文明和远距同步网络演化。",
        niches: ["continental", "aerial", "littoral"],
        envTargets: [
          { key: "atmosphere", mode: "band", min: 4, max: 7.8, weight: 0.14 },
          { key: "lifePotential", mode: "high", min: 5, weight: 0.2 },
          { key: "magneticField", mode: "band", min: 3.2, max: 8.6, weight: 0.12 },
        ],
        statWeights: { cognition: 0.3, complexity: 0.18, technology: 0.12, vitality: 0.08, resilience: 0.08 },
        preferredStat: "cognition",
        civilizationStat: "science",
        primaryKeys: ["lifePotential", "atmosphere", "magneticField"],
        secondaryKeys: ["water", "geology"],
        costKeys: ["temperatureC", "water", "lifePotential"],
        titleTokens: ["群脑", "巢歌", "联意"],
        operationTitles: { adapt: ["稳链", "护意", "固网"], dormancy: ["静意", "封网", "藏声"], expand: ["播意", "联群", "扩网"], differentiate: ["分脑", "裂网", "增巢"], organize: ["群议", "脑盟", "意序"] },
        operationWeights: { adapt: 0.96, dormancy: 0.88, expand: 0.98, differentiate: 1.08, organize: 1.22 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["声胞", "意团", "脑芽", "歌群", "网核"],
          fauna: ["鸣虫", "联脑兽", "歌脊兽", "群眼兽", "巢脑兽"],
          sapient: ["歌民", "网议者", "意盟民", "群脑民", "联意王"],
          astral: ["环歌裔", "轨意裔", "远网裔", "星脑裔", "播意裔"],
        },
      },
    ],
  },
  {
    key: "grazer",
    roleLabel: "滤食游群",
    unlockStageIndex: 2,
    growthFocus: "vitality",
    nicheKeys: ["pelagic", "littoral", "continental"],
    traits: ["滤食器官", "迁徙群游", "繁殖潮汐"],
    statBase: { vitality: 1.8, resilience: 1.4, complexity: 0.8 },
    speciesCore: "鳍",
    speciesTail: "群",
    branchConfigs: [
      {
        key: "shoal",
        label: "洄游线",
        summary: "向超大迁徙群、行星级洄游和草食大群演化。",
        niches: ["pelagic", "littoral", "continental"],
        envTargets: [
          { key: "water", mode: "high", min: 4.4, weight: 0.2 },
          { key: "lifePotential", mode: "high", min: 5, weight: 0.22 },
          { key: "temperatureC", mode: "band", min: -100, max: 90, weight: 0.12 },
        ],
        statWeights: { vitality: 0.32, complexity: 0.16, resilience: 0.08, cognition: 0.08, technology: 0.04 },
        preferredStat: "vitality",
        civilizationStat: null,
        primaryKeys: ["water", "lifePotential", "temperatureC"],
        secondaryKeys: ["atmosphere", "magneticField"],
        costKeys: ["geology", "lifePotential", "atmosphere"],
        titleTokens: ["洄游", "群鳍", "湾潮"],
        operationTitles: { adapt: ["稳鳍", "护群", "整潮"], dormancy: ["静游", "伏湾", "缓群"], expand: ["涨群", "漫游", "铺湾"], differentiate: ["分鳍", "增鳃", "裂潮"], organize: ["群游", "湾议", "潮序"] },
        operationWeights: { adapt: 0.92, dormancy: 0.84, expand: 1.24, differentiate: 1.02, organize: 0.94 },
        trophicRoleKey: "grazer",
        phases: {
          microbe: ["滤胞", "鳍团", "洄芽", "潮簇", "湾群"],
          fauna: ["游虫", "滤兽", "群鳍兽", "迁湾兽", "环洋兽"],
          sapient: ["湾民", "群议者", "迁城民", "洄盟民", "海廷王"],
          astral: ["环湾裔", "轨鳍裔", "远洄裔", "星潮裔", "播游裔"],
        },
      },
      {
        key: "tuskwave",
        label: "巨鳍线",
        summary: "向大型海陆草食兽、角冠巨兽和迁徙霸群演化。",
        niches: ["continental", "littoral", "pelagic"],
        envTargets: [
          { key: "lifePotential", mode: "high", min: 5.2, weight: 0.18 },
          { key: "water", mode: "band", min: 3.2, max: 7.6, weight: 0.16 },
          { key: "atmosphere", mode: "band", min: 3.8, max: 7.8, weight: 0.14 },
        ],
        statWeights: { vitality: 0.24, complexity: 0.24, resilience: 0.12, cognition: 0.1, technology: 0.04 },
        preferredStat: "complexity",
        civilizationStat: null,
        primaryKeys: ["lifePotential", "water", "atmosphere"],
        secondaryKeys: ["temperatureC", "geology"],
        costKeys: ["lifePotential", "temperatureC", "magneticField"],
        titleTokens: ["巨鳍", "湾冠", "潮角"],
        operationTitles: { adapt: ["固角", "厚鳍", "护脊"], dormancy: ["缓行", "封湾", "静牧"], expand: ["涨群", "拓场", "越岸"], differentiate: ["分角", "生冠", "裂喉"], organize: ["护群", "牧议", "冠序"] },
        operationWeights: { adapt: 0.96, dormancy: 0.86, expand: 1.12, differentiate: 1.1, organize: 0.96 },
        trophicRoleKey: "grazer",
        phases: {
          microbe: ["牧胞", "角团", "鳍芽", "湾核", "冠群"],
          fauna: ["草虫", "鳍兽", "巨角兽", "湾冠兽", "迁霸兽"],
          sapient: ["牧民", "角议者", "迁湾民", "群冠主", "牧王民"],
          astral: ["环牧裔", "轨角裔", "远冠裔", "星湾裔", "播牧裔"],
        },
      },
      {
        key: "reefcrown",
        label: "海民线",
        summary: "向海洋智慧民、港湾文明和浮城远航种演化。",
        niches: ["littoral", "pelagic", "aerial"],
        envTargets: [
          { key: "water", mode: "high", min: 5.2, weight: 0.24 },
          { key: "atmosphere", mode: "band", min: 4.2, max: 8.4, weight: 0.12 },
          { key: "magneticField", mode: "band", min: 3.4, max: 8.6, weight: 0.1 },
        ],
        statWeights: { vitality: 0.12, complexity: 0.16, cognition: 0.24, technology: 0.14, resilience: 0.06 },
        preferredStat: "technology",
        civilizationStat: "industry",
        primaryKeys: ["water", "atmosphere", "magneticField"],
        secondaryKeys: ["lifePotential", "temperatureC"],
        costKeys: ["geology", "lifePotential", "temperatureC"],
        titleTokens: ["海民", "港湾", "浮城"],
        operationTitles: { adapt: ["整港", "护潮", "稳鳍"], dormancy: ["封港", "静泊", "伏湾"], expand: ["拓港", "联湾", "涨帆"], differentiate: ["分工", "裂鳍", "增帆"], organize: ["海议", "港盟", "帆序"] },
        operationWeights: { adapt: 0.94, dormancy: 0.84, expand: 1.04, differentiate: 1.08, organize: 1.22 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["港胞", "湾膜", "汐团", "帆群", "海核"],
          fauna: ["湾虫", "浮鳐兽", "潮帆兽", "港冠兽", "海王兽"],
          sapient: ["海民", "港议者", "浮城民", "远湾民", "海皇民"],
          astral: ["环港裔", "轨湾裔", "远帆裔", "星潮裔", "播湾裔"],
        },
      },
    ],
  },
  {
    key: "predatory",
    roleLabel: "捕食脉系",
    unlockStageIndex: 2,
    growthFocus: "complexity",
    nicheKeys: ["pelagic", "continental", "cryo"],
    traits: ["高速竞争", "器官分化", "群猎突袭"],
    statBase: { vitality: 1.7, resilience: 1.3, complexity: 1 },
    speciesCore: "喉",
    speciesTail: "系",
    branchConfigs: [
      {
        key: "stalker",
        label: "伏猎线",
        summary: "向潜伏、包抄与精密狩猎演化。",
        niches: ["continental", "pelagic", "cryo"],
        envTargets: [
          { key: "lifePotential", mode: "high", min: 5, weight: 0.2 },
          { key: "temperatureC", mode: "band", min: -180, max: 90, weight: 0.16 },
          { key: "water", mode: "band", min: 2.6, max: 7.8, weight: 0.16 },
        ],
        statWeights: { complexity: 0.28, vitality: 0.18, resilience: 0.1, cognition: 0.12, technology: 0.04 },
        preferredStat: "complexity",
        civilizationStat: null,
        primaryKeys: ["lifePotential", "temperatureC", "water"],
        secondaryKeys: ["atmosphere", "magneticField"],
        costKeys: ["lifePotential", "water", "atmosphere"],
        titleTokens: ["伏猎", "裂喉", "潜袭"],
        operationTitles: { adapt: ["伏壳", "护喉", "整脊"], dormancy: ["静伏", "潜猎", "封群"], expand: ["夺域", "裂场", "掠湾"], differentiate: ["分喉", "增颚", "裂翼"], organize: ["群猎", "猎序", "伏盟"] },
        operationWeights: { adapt: 0.94, dormancy: 0.8, expand: 1.14, differentiate: 1.18, organize: 0.94 },
        trophicRoleKey: "predator",
        phases: {
          microbe: ["猎胞", "喉团", "潜芽", "裂群", "影核"],
          fauna: ["伏虫", "裂喉兽", "袭脊兽", "潜冠兽", "猎主兽"],
          sapient: ["猎民", "伏议者", "裂冠主", "影廷民", "猎王民"],
          astral: ["环猎裔", "轨影裔", "远袭裔", "星喉裔", "播猎裔"],
        },
      },
      {
        key: "tyrant",
        label: "霸喉线",
        summary: "向顶级掠食者、霸主巨兽和高压统御种演化。",
        niches: ["continental", "cryo", "pelagic"],
        envTargets: [
          { key: "lifePotential", mode: "high", min: 5.6, weight: 0.22 },
          { key: "temperatureC", mode: "band", min: -160, max: 120, weight: 0.14 },
          { key: "geology", mode: "band", min: 2.4, max: 8.8, weight: 0.1 },
        ],
        statWeights: { complexity: 0.22, vitality: 0.22, resilience: 0.12, cognition: 0.12, technology: 0.04 },
        preferredStat: "vitality",
        civilizationStat: null,
        primaryKeys: ["lifePotential", "temperatureC", "geology"],
        secondaryKeys: ["water", "atmosphere"],
        costKeys: ["lifePotential", "water", "magneticField"],
        titleTokens: ["霸喉", "冠猎", "王袭"],
        operationTitles: { adapt: ["固颚", "厚甲", "护脊"], dormancy: ["静伏", "封喉", "伏雪"], expand: ["涨域", "夺场", "压群"], differentiate: ["分颚", "生冠", "裂爪"], organize: ["霸群", "王序", "猎廷"] },
        operationWeights: { adapt: 0.96, dormancy: 0.82, expand: 1.16, differentiate: 1.2, organize: 0.98 },
        trophicRoleKey: "apex",
        phases: {
          microbe: ["王胞", "霸膜", "冠团", "刃群", "喉核"],
          fauna: ["刃虫", "霸兽", "冠喉兽", "极主兽", "灾冠兽"],
          sapient: ["王民", "冠议者", "霸城民", "极廷王", "掠世王"],
          astral: ["环王裔", "轨冠裔", "远极裔", "星霸裔", "播猎王"],
        },
      },
      {
        key: "huntermind",
        label: "猎主线",
        summary: "向智慧狩猎者、工具猎民和星际猎团演化。",
        niches: ["continental", "pelagic", "aerial"],
        envTargets: [
          { key: "lifePotential", mode: "high", min: 5, weight: 0.18 },
          { key: "atmosphere", mode: "band", min: 3.8, max: 7.8, weight: 0.1 },
          { key: "magneticField", mode: "band", min: 3, max: 8.8, weight: 0.1 },
        ],
        statWeights: { cognition: 0.24, complexity: 0.16, vitality: 0.14, technology: 0.16, resilience: 0.06 },
        preferredStat: "technology",
        civilizationStat: "science",
        primaryKeys: ["lifePotential", "atmosphere", "magneticField"],
        secondaryKeys: ["temperatureC", "water"],
        costKeys: ["geology", "lifePotential", "water"],
        titleTokens: ["猎主", "刃议", "影团"],
        operationTitles: { adapt: ["整阵", "校颚", "护影"], dormancy: ["伏阵", "静猎", "封域"], expand: ["扩猎", "联阵", "越场"], differentiate: ["分工", "增刃", "裂翼"], organize: ["猎议", "王团", "刃序"] },
        operationWeights: { adapt: 0.94, dormancy: 0.82, expand: 1.02, differentiate: 1.08, organize: 1.2 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["刃胞", "影膜", "猎团", "伏核", "阵群"],
          fauna: ["猎虫", "刃兽", "影喉兽", "阵猎兽", "王猎兽"],
          sapient: ["猎民", "刃议者", "影城民", "阵王民", "狩世王"],
          astral: ["环猎主", "轨刃裔", "远阵裔", "星狩裔", "播猎裔"],
        },
      },
    ],
  },
  {
    key: "toolbearing",
    roleLabel: "工具谱系",
    unlockStageIndex: 3,
    growthFocus: "cognition",
    nicheKeys: ["continental", "littoral", "subsurface"],
    traits: ["精细操控", "长期记忆", "协作工具"],
    statBase: { vitality: 1.4, resilience: 1.5, complexity: 1.1 },
    speciesCore: "民",
    speciesTail: "族",
    branchConfigs: [
      {
        key: "mason",
        label: "石手线",
        summary: "向工匠、石手民与地表工程种演化。",
        niches: ["continental", "subsurface", "littoral"],
        envTargets: [
          { key: "geology", mode: "high", min: 4.4, weight: 0.22 },
          { key: "atmosphere", mode: "band", min: 4, max: 7.8, weight: 0.1 },
          { key: "lifePotential", mode: "high", min: 4.8, weight: 0.14 },
        ],
        statWeights: { cognition: 0.24, complexity: 0.18, technology: 0.18, resilience: 0.08, vitality: 0.06 },
        preferredStat: "technology",
        civilizationStat: "industry",
        primaryKeys: ["geology", "atmosphere", "lifePotential"],
        secondaryKeys: ["water", "magneticField"],
        costKeys: ["temperatureC", "lifePotential", "water"],
        titleTokens: ["石手", "工巢", "匠城"],
        operationTitles: { adapt: ["修具", "补城", "护工"], dormancy: ["封坊", "静仓", "伏城"], expand: ["拓工", "铺城", "联坊"], differentiate: ["分工", "增械", "裂城"], organize: ["工议", "城盟", "匠序"] },
        operationWeights: { adapt: 1, dormancy: 0.84, expand: 1.02, differentiate: 1.08, organize: 1.18 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["石胞", "匠团", "手芽", "工群", "具核"],
          fauna: ["手虫", "匠兽", "石臂兽", "坊冠兽", "地工兽"],
          sapient: ["石手民", "工议者", "坊城民", "匠廷民", "匠王民"],
          astral: ["环工裔", "轨匠裔", "远坊裔", "星城裔", "播匠裔"],
        },
      },
      {
        key: "city",
        label: "城邦线",
        summary: "向类人智族、城邦网络和全球制度演化。",
        niches: ["continental", "littoral", "aerial"],
        envTargets: [
          { key: "atmosphere", mode: "band", min: 4.2, max: 7.6, weight: 0.12 },
          { key: "water", mode: "band", min: 2.8, max: 7.2, weight: 0.1 },
          { key: "lifePotential", mode: "high", min: 5, weight: 0.16 },
        ],
        statWeights: { cognition: 0.3, complexity: 0.14, technology: 0.16, resilience: 0.06, vitality: 0.06 },
        preferredStat: "cognition",
        civilizationStat: "cohesion",
        primaryKeys: ["lifePotential", "water", "atmosphere"],
        secondaryKeys: ["geology", "magneticField"],
        costKeys: ["temperatureC", "lifePotential", "geology"],
        titleTokens: ["城邦", "议廷", "人潮"],
        operationTitles: { adapt: ["稳城", "整律", "护民"], dormancy: ["封城", "静纪", "潜邦"], expand: ["筑城", "联邦", "拓境"], differentiate: ["分业", "裂邦", "增学"], organize: ["议廷", "盟序", "邦典"] },
        operationWeights: { adapt: 0.96, dormancy: 0.86, expand: 1.04, differentiate: 1.1, organize: 1.24 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["民胞", "议团", "律芽", "城群", "典核"],
          fauna: ["手兽", "群臂兽", "议喉兽", "城冠兽", "人形兽"],
          sapient: ["类人民", "城议者", "邦廷民", "全球民", "人皇民"],
          astral: ["环城裔", "轨民裔", "远邦裔", "星廷裔", "播人民"],
        },
      },
      {
        key: "starwright",
        label: "星匠线",
        summary: "向轨道工匠、行星改造者和星际工程族演化。",
        niches: ["continental", "aerial", "subsurface"],
        envTargets: [
          { key: "magneticField", mode: "high", min: 4.6, weight: 0.18 },
          { key: "geology", mode: "high", min: 4.8, weight: 0.16 },
          { key: "atmosphere", mode: "band", min: 4.2, max: 7.8, weight: 0.08 },
        ],
        statWeights: { technology: 0.32, cognition: 0.18, complexity: 0.08, resilience: 0.08, vitality: 0.04 },
        preferredStat: "technology",
        civilizationStat: "astral",
        primaryKeys: ["magneticField", "geology", "atmosphere"],
        secondaryKeys: ["lifePotential", "water"],
        costKeys: ["temperatureC", "water", "lifePotential"],
        titleTokens: ["星匠", "轨炉", "环城"],
        operationTitles: { adapt: ["校环", "补件", "稳港"], dormancy: ["封仓", "静站", "冷栈"], expand: ["拓轨", "铺环", "联港"], differentiate: ["分工", "增械", "裂舰"], organize: ["轨议", "匠序", "星盟"] },
        operationWeights: { adapt: 1.02, dormancy: 0.88, expand: 1.08, differentiate: 1.06, organize: 1.26 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["轨胞", "匠核", "环芽", "械群", "港核"],
          fauna: ["械虫", "匠兽", "轨臂兽", "港冠兽", "环工兽"],
          sapient: ["轨匠民", "环议者", "星港民", "轨廷民", "星匠王"],
          astral: ["环港裔", "轨匠裔", "远环裔", "星炉裔", "播匠裔"],
        },
      },
    ],
  },
  {
    key: "orbital",
    roleLabel: "轨道母群",
    unlockStageIndex: 4,
    growthFocus: "technology",
    nicheKeys: ["continental", "aerial", "littoral"],
    traits: ["系统工程", "群体叙事", "近轨适应"],
    statBase: { vitality: 1.2, resilience: 1.5, complexity: 1 },
    speciesCore: "裔",
    speciesTail: "群",
    branchConfigs: [
      {
        key: "ringwalk",
        label: "环行线",
        summary: "向轨道栖居者、环城种与天际移民演化。",
        niches: ["aerial", "continental", "littoral"],
        envTargets: [
          { key: "magneticField", mode: "high", min: 4.8, weight: 0.2 },
          { key: "atmosphere", mode: "band", min: 4.2, max: 8.2, weight: 0.14 },
          { key: "lifePotential", mode: "high", min: 5, weight: 0.12 },
        ],
        statWeights: { technology: 0.24, cognition: 0.18, resilience: 0.1, complexity: 0.08, vitality: 0.06 },
        preferredStat: "technology",
        civilizationStat: "astral",
        primaryKeys: ["magneticField", "atmosphere", "lifePotential"],
        secondaryKeys: ["geology", "water"],
        costKeys: ["temperatureC", "water", "lifePotential"],
        titleTokens: ["环行", "天环", "轨居"],
        operationTitles: { adapt: ["稳环", "护轨", "校舱"], dormancy: ["封舱", "静环", "冷栈"], expand: ["铺环", "列站", "拓轨"], differentiate: ["分舱", "裂翼", "增站"], organize: ["轨议", "环序", "栈盟"] },
        operationWeights: { adapt: 1.04, dormancy: 0.9, expand: 1.08, differentiate: 1.04, organize: 1.22 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["环胞", "轨团", "舱芽", "站群", "港核"],
          fauna: ["环虫", "轨翼兽", "天舱兽", "港冠兽", "轨居兽"],
          sapient: ["环居民", "轨议者", "天城民", "环廷民", "天环王"],
          astral: ["环民裔", "轨居裔", "远环裔", "星栈裔", "播环裔"],
        },
      },
      {
        key: "skyark",
        label: "天幕线",
        summary: "向高空生态船、云幕文明和方舟母群演化。",
        niches: ["aerial", "littoral", "continental"],
        envTargets: [
          { key: "atmosphere", mode: "high", min: 5.4, weight: 0.2 },
          { key: "magneticField", mode: "band", min: 4, max: 8.8, weight: 0.12 },
          { key: "water", mode: "band", min: 3.2, max: 8.8, weight: 0.08 },
        ],
        statWeights: { technology: 0.18, cognition: 0.18, vitality: 0.1, complexity: 0.12, resilience: 0.1 },
        preferredStat: "cognition",
        civilizationStat: "science",
        primaryKeys: ["atmosphere", "magneticField", "water"],
        secondaryKeys: ["lifePotential", "temperatureC"],
        costKeys: ["geology", "temperatureC", "lifePotential"],
        titleTokens: ["天幕", "云舟", "方舟"],
        operationTitles: { adapt: ["稳幕", "补翼", "护舟"], dormancy: ["静舟", "伏幕", "冷栈"], expand: ["列舟", "铺幕", "越云"], differentiate: ["分翼", "增帆", "裂舟"], organize: ["舟议", "幕盟", "帆序"] },
        operationWeights: { adapt: 1, dormancy: 0.92, expand: 1.04, differentiate: 1.06, organize: 1.18 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["幕胞", "舟团", "翼芽", "帆群", "穹核"],
          fauna: ["幕虫", "帆翼兽", "云舟兽", "穹港兽", "方舟兽"],
          sapient: ["云舟民", "幕议者", "穹港民", "方舟民", "云皇民"],
          astral: ["环舟裔", "轨幕裔", "远舟裔", "星穹裔", "播舟裔"],
        },
      },
      {
        key: "farreach",
        label: "远航线",
        summary: "向真正的星际生命、跨星播种者和远航族演化。",
        niches: ["aerial", "continental", "littoral"],
        envTargets: [
          { key: "magneticField", mode: "high", min: 5.2, weight: 0.18 },
          { key: "lifePotential", mode: "high", min: 5.4, weight: 0.12 },
          { key: "atmosphere", mode: "band", min: 4.6, max: 7.8, weight: 0.1 },
        ],
        statWeights: { technology: 0.34, cognition: 0.16, resilience: 0.08, complexity: 0.06, vitality: 0.04 },
        preferredStat: "technology",
        civilizationStat: "astral",
        primaryKeys: ["magneticField", "lifePotential", "atmosphere"],
        secondaryKeys: ["geology", "water"],
        costKeys: ["temperatureC", "water", "lifePotential"],
        titleTokens: ["远航", "星帆", "播种"],
        operationTitles: { adapt: ["校航", "稳帆", "补舱"], dormancy: ["冷眠", "封舱", "静航"], expand: ["远航", "列港", "铺桥"], differentiate: ["分舰", "裂帆", "增栈"], organize: ["星议", "航盟", "播序"] },
        operationWeights: { adapt: 1.02, dormancy: 0.9, expand: 1.12, differentiate: 1.04, organize: 1.24 },
        trophicRoleKey: "sapient",
        phases: {
          microbe: ["航胞", "帆团", "桥芽", "星群", "舰核"],
          fauna: ["航虫", "帆翼兽", "跃空兽", "桥港兽", "星舰兽"],
          sapient: ["远航民", "星议者", "桥港民", "星帆民", "远航王"],
          astral: ["环航裔", "轨帆裔", "远星裔", "播种裔", "星海裔"],
        },
      },
    ],
  },
];

function firstOrDefault(list, fallback) {
  return list[0] ?? fallback;
}

function orderedUnique(list) {
  return [...new Set(list.filter(Boolean))];
}

function preferredNicheForSpecies(biosphere, archetype, offset) {
  const biospherePreferred = biosphere.preferredNiches ?? [];
  const match = archetype.nicheKeys.find((key) => biospherePreferred.includes(key));
  if (match) {
    return match;
  }

  return archetype.nicheKeys[offset % archetype.nicheKeys.length] ?? firstOrDefault(biospherePreferred, "continental");
}

function biospherePrefix(biosphere) {
  return `${CLIMATE_TAG[biosphere.climateKey] ?? "异"}${HYDROLOGY_TAG[biosphere.hydrologyKey] ?? "域"}`;
}

function roleSpeciesName(biosphere, archetype, nicheKey) {
  const prefix = biospherePrefix(biosphere);
  const niche = NICHE_TOKEN[nicheKey] ?? "域";
  return `${prefix}${niche}${archetype.speciesCore}`;
}

function createVariantSlot(index) {
  return {
    index,
    prefix: VARIANT_PREFIXES[index % VARIANT_PREFIXES.length],
    suffix: VARIANT_SUFFIXES[Math.floor(index / VARIANT_PREFIXES.length) % VARIANT_SUFFIXES.length],
    trait: VARIANT_TRAITS[index % VARIANT_TRAITS.length],
  };
}

function variantSpeciesName(biosphere, archetype, nicheKey, slot) {
  return `${biospherePrefix(biosphere)}${NICHE_TOKEN[nicheKey] ?? "域"}${slot.prefix}${archetype.speciesCore}${slot.suffix}`;
}

function tuneStatBase(statBase, slot) {
  const cycle = slot.index % 5;
  return {
    vitality: Number(((statBase.vitality ?? 1) + (cycle === 0 ? 0.2 : cycle === 3 ? -0.1 : 0)).toFixed(1)),
    resilience: Number(((statBase.resilience ?? 1) + (cycle === 1 ? 0.2 : cycle === 4 ? -0.1 : 0)).toFixed(1)),
    complexity: Number(((statBase.complexity ?? 0.5) + (cycle === 2 ? 0.2 : cycle === 4 ? 0.1 : 0)).toFixed(1)),
  };
}

function createRootFamilyIndexes(archetype, slotIndex) {
  const familyCount = archetype.branchConfigs.length;
  const left = slotIndex % familyCount;
  const right = (left + 1 + (slotIndex % Math.max(familyCount - 1, 1))) % familyCount;
  return left === right ? [left, (right + 1) % familyCount] : [left, right];
}

function createGeneratedSpeciesRecord(biosphere, archetype, slotIndex) {
  const slot = createVariantSlot(slotIndex);
  const nicheKey = preferredNicheForSpecies(biosphere, archetype, slotIndex + Math.floor(slotIndex / ROLE_ARCHETYPES.length));
  const speciesName = variantSpeciesName(biosphere, archetype, nicheKey, slot);

  return {
    fileKey: `${archetype.key}-${String(slotIndex + 1).padStart(2, "0")}`,
    label: speciesName,
    roleKey: archetype.key,
    roleLabel: archetype.roleLabel,
    nicheKey,
    unlockStageIndex: archetype.unlockStageIndex,
    growthFocus: archetype.growthFocus,
    traits: orderedUnique([...archetype.traits, slot.trait]),
    statBase: tuneStatBase(archetype.statBase, slot),
    summary: `${speciesName} 是 ${biosphere.label} 中一条偏向 ${slot.trait} 的 ${archetype.roleLabel}。`,
    rootFamilyIndexes: createRootFamilyIndexes(archetype, slotIndex),
  };
}

function createGeneratedSpeciesRecords(biosphere, total = 50) {
  return Array.from({ length: total }, (_, index) => {
    const archetype = ROLE_ARCHETYPES[index % ROLE_ARCHETYPES.length];
    return createGeneratedSpeciesRecord(biosphere, archetype, index);
  });
}

function branchNodeSummary(biosphere, branch, nodeName, phaseLabel, level) {
  const biosphereLabel = biosphere.label;
  if (phaseLabel === "microbe") {
    return `${nodeName} 仍处于微观群落阶段，正在适应 ${biosphereLabel} 的主环境。`;
  }
  if (phaseLabel === "fauna") {
    return `${nodeName} 已进入大型生物阶段，开始以更明确的器官和行为争夺生态位。`;
  }
  if (phaseLabel === "sapient") {
    return `${nodeName} 已拥有稳定的社会与记忆结构，能主动改造自身生境。`;
  }
  if (level >= 15) {
    return `${nodeName} 完成了 ${branch.label} 的终阶定型，成为真正的星际生命。`;
  }
  return `${nodeName} 已进入近星际阶段，开始把母星生态外推到轨道与外海。`;
}

function formKeyForPhase(phaseLabel) {
  if (phaseLabel === "microbe") {
    return "microbe";
  }
  if (phaseLabel === "fauna") {
    return "fauna";
  }
  if (phaseLabel === "sapient") {
    return "sapient";
  }
  return "starfaring";
}

function formLabelForPhase(branch, phaseLabel, habitat) {
  if (phaseLabel === "microbe") {
    return `${habitat}${branch.label.replace("线", "")}菌群`;
  }
  if (phaseLabel === "fauna") {
    return `${habitat}${branch.label.replace("线", "")}异兽`;
  }
  if (phaseLabel === "sapient") {
    return `${habitat}${branch.label.replace("线", "")}智族`;
  }
  return `${habitat}${branch.label.replace("线", "")}星裔`;
}

function trophicRoleForNode(branch, phaseLabel) {
  if (phaseLabel === "microbe") {
    if (branch.trophicRoleKey === "producer") {
      return "producer";
    }
    if (branch.trophicRoleKey === "symbiont") {
      return "symbiont";
    }
    return "microbe";
  }
  if (phaseLabel === "fauna") {
    if (branch.trophicRoleKey === "predator" || branch.trophicRoleKey === "apex") {
      return branch.trophicRoleKey;
    }
    if (branch.trophicRoleKey === "sapient") {
      return "grazer";
    }
    return branch.trophicRoleKey ?? "grazer";
  }
  if (phaseLabel === "sapient" || phaseLabel === "astral") {
    return "sapient";
  }
  return branch.trophicRoleKey ?? "microbe";
}

function createEvolutionFamilies(archetype) {
  return archetype.branchConfigs.map((branch) => ({
    key: branch.key,
    label: branch.label,
    summary: branch.summary,
    envTargets: branch.envTargets,
    statWeights: branch.statWeights,
    preferredStat: branch.preferredStat,
    civilizationStat: branch.civilizationStat,
    primaryKeys: branch.primaryKeys,
    secondaryKeys: branch.secondaryKeys,
    costKeys: branch.costKeys,
    titleTokens: branch.titleTokens,
    operationTitles: branch.operationTitles,
    operationWeights: branch.operationWeights,
    trophicRoleKey: branch.trophicRoleKey,
    phases: branch.phases,
  }));
}

function speciesDefinitionText(biosphere, species) {
  return `import evolution from "./${species.fileKey}.evolution.js";

const species = {
  key: "${biosphere.key}:${species.fileKey}",
  label: "${species.label}",
  roleKey: "${species.roleKey}",
  roleLabel: "${species.roleLabel}",
  nicheKey: "${species.nicheKey}",
  unlockStageIndex: ${species.unlockStageIndex},
  growthFocus: "${species.growthFocus}",
  traits: ${JSON.stringify(species.traits, null, 2)},
  statBase: ${JSON.stringify(species.statBase, null, 2)},
  summary: "${species.summary}",
  evolution,
};

export default species;
`;
}

function evolutionText(biosphere, species) {
  const archetype = ROLE_ARCHETYPES.find((entry) => entry.key === species.roleKey);
  const families = createEvolutionFamilies(archetype);
  return `const evolution = {
  maxDepth: 10,
  speciesName: "${species.label}",
  biosphereLabel: "${biosphere.label}",
  basePrefix: "${biospherePrefix(biosphere)}${NICHE_TOKEN[species.nicheKey] ?? "域"}",
  habitatToken: "${NICHE_TOKEN[species.nicheKey] ?? "域"}",
  rootFamilyIndexes: ${JSON.stringify(species.rootFamilyIndexes ?? [0, 1])},
  families: ${JSON.stringify(families, null, 2)}
};

export default evolution;
`;
}

async function writeSpeciesFolder(biosphere, speciesRecords) {
  const dir = path.join(outputRoot, biosphere.key);
  await mkdir(dir, { recursive: true });

  const imports = [];
  const exportNames = [];

  for (const [index, species] of speciesRecords.entries()) {
    const importName = `species${index}`;
    imports.push(`import ${importName} from "./${species.fileKey}.species.js";`);
    exportNames.push(importName);

    await writeFile(path.join(dir, `${species.fileKey}.evolution.js`), evolutionText(biosphere, species), "utf8");
    await writeFile(path.join(dir, `${species.fileKey}.species.js`), speciesDefinitionText(biosphere, species), "utf8");
  }

  const indexText = `${imports.join("\n")}

const biosphereSpecies = [
  ${exportNames.join(",\n  ")}
];

export default biosphereSpecies;
`;

  await writeFile(path.join(dir, "index.js"), indexText, "utf8");
}

async function writeBiosphereFolder(biosphere) {
  await writeSpeciesFolder(biosphere, createGeneratedSpeciesRecords(biosphere, 50));
}

async function writeEarthFolder() {
  await writeSpeciesFolder(
    {
      key: "earth",
      label: "地球生物圈",
      climateKey: "temperate",
      hydrologyKey: "ocean",
      preferredNiches: ["continental", "littoral", "pelagic", "aerial", "subsurface"],
    },
    EARTH_SPECIES_TEMPLATES.map((species) => ({ ...species, fileKey: species.key })),
  );
}

async function writeRegistry() {
  await mkdir(path.join(repoRoot, "src/domain/gameplay/biosphereSpecies"), { recursive: true });
  const loaderEntries = [
    `  "earth": () => import("./generated/earth/index.js"),`,
    ...BIOSPHERE_TEMPLATES.map((biosphere) => `  "${biosphere.key}": () => import("./generated/${biosphere.key}/index.js"),`),
  ].join("\n");
  const registryText = `export const BIOSPHERE_SPECIES_LOADERS = {
${loaderEntries}
};

const biosphereSpeciesCache = new Map();

export function getCachedBiosphereSpecies(biosphereKey) {
  return biosphereSpeciesCache.get(biosphereKey) ?? null;
}

export async function loadBiosphereSpecies(biosphereKey) {
  if (!biosphereKey) {
    return [];
  }

  if (biosphereSpeciesCache.has(biosphereKey)) {
    return biosphereSpeciesCache.get(biosphereKey);
  }

  const loader = BIOSPHERE_SPECIES_LOADERS[biosphereKey];
  if (!loader) {
    biosphereSpeciesCache.set(biosphereKey, []);
    return [];
  }

  const module = await loader();
  const species = module.default ?? [];
  biosphereSpeciesCache.set(biosphereKey, species);
  return species;
}
`;

  await writeFile(path.join(repoRoot, "src/domain/gameplay/biosphereSpecies/registry.js"), registryText, "utf8");
}

async function main() {
  await rm(outputRoot, { recursive: true, force: true });
  await mkdir(outputRoot, { recursive: true });

  await writeEarthFolder();

  for (const biosphere of BIOSPHERE_TEMPLATES) {
    await writeBiosphereFolder(biosphere);
  }

  await writeRegistry();
}

await main();
