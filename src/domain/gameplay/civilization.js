import { average, clamp, roundTo } from "../../core/math.js";

function metric(label, value) {
  return {
    label,
    value: roundTo(value, 1),
  };
}

function topMetricTraits(civilization, dominantNicheLabel) {
  const traits = [];

  if (civilization.cohesion >= 4.5) {
    traits.push("群居共识");
  }
  if (civilization.science >= 4.5) {
    traits.push("实验传统");
  }
  if (civilization.industry >= 4.5) {
    traits.push("工程扩张");
  }
  if (civilization.astral >= 4.5) {
    traits.push("轨道远航");
  }
  if (dominantNicheLabel) {
    traits.push(`${dominantNicheLabel}母域`);
  }

  return traits.slice(0, 4);
}

export function createInitialCivilizationState() {
  return {
    cohesion: 0,
    science: 0,
    industry: 0,
    astral: 0,
  };
}

export function advanceCivilization(civilization, { stageIndex, action, lineages, environment, ecosystem }) {
  if (stageIndex < 3) {
    return civilization;
  }

  const thinkingLineages = lineages.filter((lineage) => lineage.active);
  const averageCognition = average(thinkingLineages.map((lineage) => lineage.cognition ?? 0));
  const averageTechnology = average(thinkingLineages.map((lineage) => lineage.technology ?? 0));
  const effects = action?.civilizationEffects ?? {};
  const dominantNiche = ecosystem.dominantNiche?.key ?? "";
  const littoralBonus = dominantNiche === "littoral" ? 0.06 : 0;
  const continentalBonus = dominantNiche === "continental" ? 0.08 : 0;

  return {
    cohesion: roundTo(
      clamp(
        civilization.cohesion + Math.max(0, (averageCognition - 3.8) * 0.08) + (effects.cohesion ?? 0) + littoralBonus,
        0,
        10,
      ),
      1,
    ),
    science: roundTo(
      clamp(
        civilization.science + Math.max(0, (averageCognition - 4.4) * 0.09) + (effects.science ?? 0) + (environment.magneticField >= 5 ? 0.04 : 0),
        0,
        10,
      ),
      1,
    ),
    industry: roundTo(
      clamp(
        civilization.industry +
          (stageIndex >= 4 ? Math.max(0, (averageTechnology - 3.8) * 0.08) + (effects.industry ?? 0) + continentalBonus : 0),
        0,
        10,
      ),
      1,
    ),
    astral: roundTo(
      clamp(
        civilization.astral +
          (stageIndex >= 5 ? Math.max(0, (civilization.science - 4.4) * 0.06) + (effects.astral ?? 0) + (environment.magneticField >= 5 ? 0.03 : 0) : 0),
        0,
        10,
      ),
      1,
    ),
  };
}

export function buildCivilizationSummary(civilization, stageIndex, ecosystem) {
  const dominantNicheLabel = ecosystem.dominantNiche?.label ?? "";
  const metrics = [
    metric("凝聚", civilization.cohesion),
    metric("科研", civilization.science),
    metric("工业", civilization.industry),
    metric("远航", civilization.astral),
  ];

  if (stageIndex < 3 && civilization.cohesion < 1.5 && civilization.science < 1.5) {
    return {
      statusLabel: "尚无智慧霸权",
      milestone: "复杂神经、工具和长期叙事仍未稳定出现。",
      detail: "当前还是生态和谱系主导的时代，智慧只是潜势。",
      traits: dominantNicheLabel ? [`${dominantNicheLabel}母域`] : [],
      metrics,
    };
  }

  let statusLabel = "部落火种";
  let milestone = "智慧生命已能在局部生态位组织群体和工具。";

  if (civilization.astral >= 7.2) {
    statusLabel = "星海播种文明";
    milestone = "文明已经能在轨道建设、远航与跨星播种之间形成闭环。";
  } else if (civilization.astral >= 5.2) {
    statusLabel = "轨道远航文明";
    milestone = "文明已稳定利用近地轨道、星帆与大型航天工程。";
  } else if (civilization.industry >= 5.6 && civilization.science >= 5) {
    statusLabel = "行星工业文明";
    milestone = "工业、全球协调和知识体系已经覆盖整颗母星。";
  } else if (civilization.science >= 4.2 || civilization.cohesion >= 4.2) {
    statusLabel = "历法与城邦文明";
    milestone = "文明开始把天象、粮食和群体秩序绑成长期制度。";
  }

  return {
    statusLabel,
    milestone,
    detail: `${statusLabel} 当前扎根于 ${dominantNicheLabel || "母星核心生态位"}。`,
    traits: topMetricTraits(civilization, dominantNicheLabel),
    metrics,
  };
}

export function collectCivilizationMilestones(previous, next, knownTags, turn, stageLabel) {
  const thresholds = [
    {
      key: "science",
      threshold: 4.5,
      tag: "civilization:science",
      title: "实验传统成形",
      detail: "文明第一次把观察、记录和验证整理成连续方法。",
    },
    {
      key: "industry",
      threshold: 5,
      tag: "civilization:industry",
      title: "行星工业带出现",
      detail: "文明开始以全球尺度重构能量、物流和基础设施。",
    },
    {
      key: "astral",
      threshold: 5.5,
      tag: "civilization:orbital",
      title: "轨道时代开启",
      detail: "文明已能长期经营轨道空间，并把它纳入常规社会系统。",
    },
  ];

  return thresholds
    .filter((milestone) => (previous[milestone.key] ?? 0) < milestone.threshold && next[milestone.key] >= milestone.threshold && !knownTags.includes(milestone.tag))
    .map((milestone) => ({
      tag: milestone.tag,
      entry: {
        id: `history:${milestone.tag}:${turn}`,
        turn,
        era: stageLabel,
        title: milestone.title,
        detail: milestone.detail,
      },
    }));
}
