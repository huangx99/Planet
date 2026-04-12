import { average, clamp01, roundTo } from "../../core/math.js";

const NICHE_DEFINITIONS = [
  {
    key: "hydrothermal",
    label: "深海热泉",
    summary: "靠地热与矿物流维持的高压生命床。",
    score(environment) {
      return (
        scoreWindow(environment.water, 3.2, 8.8, 3.8) * 0.28 +
        scoreWindow(environment.geology, 5.4, 9.2, 3.4) * 0.28 +
        scoreWindow(environment.temperatureC, -20, 120, 90, 180) * 0.2 +
        scoreWindow(environment.lifePotential, 3, 9.5, 4.5) * 0.14 +
        scoreWindow(environment.magneticField, 2.5, 8.5, 4.5) * 0.1
      );
    },
  },
  {
    key: "pelagic",
    label: "远洋浮层",
    summary: "广阔海洋上层，适合扩散、漂浮和初级食物网。",
    score(environment) {
      return (
        scoreWindow(environment.water, 5.5, 9.5, 3) * 0.34 +
        scoreWindow(environment.atmosphere, 4.4, 7.2, 3) * 0.2 +
        scoreWindow(environment.temperatureC, -6, 42, 36, 48) * 0.2 +
        scoreWindow(environment.lifePotential, 4.5, 9.5, 3.2) * 0.18 +
        scoreWindow(environment.magneticField, 3.2, 8.4, 3.6) * 0.08
      );
    },
  },
  {
    key: "littoral",
    label: "浅海海岸",
    summary: "潮汐边界提供最丰富的营养梯度与生态位。",
    score(environment) {
      return (
        scoreWindow(environment.water, 4.2, 7.8, 3.4) * 0.28 +
        scoreWindow(environment.atmosphere, 4.2, 6.8, 3.2) * 0.18 +
        scoreWindow(environment.geology, 3.5, 6.8, 3.6) * 0.16 +
        scoreWindow(environment.temperatureC, -4, 36, 26, 40) * 0.18 +
        scoreWindow(environment.lifePotential, 4.8, 9.2, 3.2) * 0.2
      );
    },
  },
  {
    key: "continental",
    label: "大陆腹地",
    summary: "陆地、河谷和气候梯度塑造复杂行为与长期定居。",
    score(environment) {
      return (
        scoreWindow(environment.water, 2.8, 6.6, 3.5) * 0.22 +
        scoreWindow(environment.atmosphere, 4.8, 7.4, 2.6) * 0.24 +
        scoreWindow(environment.temperatureC, -8, 32, 28, 40) * 0.2 +
        scoreWindow(environment.geology, 3.4, 7, 3.6) * 0.14 +
        scoreWindow(environment.lifePotential, 5.1, 9.2, 2.8) * 0.2
      );
    },
  },
  {
    key: "aerial",
    label: "高空云幕",
    summary: "大气层和稳定上升气流可承载飘浮与迁徙生命。",
    score(environment) {
      return (
        scoreWindow(environment.atmosphere, 5.2, 8.6, 3.2) * 0.34 +
        scoreWindow(environment.magneticField, 4.2, 8.2, 2.8) * 0.22 +
        scoreWindow(environment.temperatureC, -18, 34, 30, 38) * 0.16 +
        scoreWindow(environment.lifePotential, 4.6, 8.8, 3.2) * 0.16 +
        scoreWindow(environment.water, 3, 8.5, 4.2) * 0.12
      );
    },
  },
  {
    key: "cryo",
    label: "冰缘避难所",
    summary: "寒冷边缘让生命学会低能耗、休眠与爆发式复苏。",
    score(environment) {
      return (
        scoreWindow(environment.temperatureC, -120, 4, 70, 22) * 0.32 +
        scoreWindow(environment.water, 2.8, 8.8, 3.8) * 0.24 +
        scoreWindow(environment.atmosphere, 2.8, 7, 3.8) * 0.16 +
        scoreWindow(environment.lifePotential, 2.8, 7.5, 3.8) * 0.14 +
        scoreWindow(environment.magneticField, 2.2, 8.4, 4.2) * 0.14
      );
    },
  },
  {
    key: "subsurface",
    label: "地下孔隙",
    summary: "地下裂隙、洞穴和岩层可以在恶劣表面下保存生命链。",
    score(environment) {
      return (
        scoreWindow(environment.geology, 4.8, 8.8, 3.6) * 0.28 +
        scoreWindow(environment.magneticField, 3.6, 8.6, 3.2) * 0.16 +
        scoreWindow(environment.water, 1.8, 6.2, 4.5) * 0.18 +
        scoreWindow(environment.temperatureC, -40, 88, 70, 120) * 0.18 +
        scoreWindow(environment.lifePotential, 2.6, 8.2, 4.2) * 0.2
      );
    },
  },
];

function scoreWindow(value, idealMin, idealMax, lowTolerance, highTolerance = lowTolerance) {
  if (value >= idealMin && value <= idealMax) {
    return 1;
  }
  if (value < idealMin) {
    return clamp01(1 - (idealMin - value) / lowTolerance);
  }
  return clamp01(1 - (value - idealMax) / highTolerance);
}

function statusFromScore(score) {
  if (score >= 7.2) {
    return "flourishing";
  }
  if (score >= 5.2) {
    return "stable";
  }
  if (score >= 3.4) {
    return "fragile";
  }
  return "dormant";
}

function labelFromStatus(status) {
  if (status === "flourishing") {
    return "繁盛";
  }
  if (status === "stable") {
    return "稳定";
  }
  if (status === "fragile") {
    return "脆弱";
  }
  return "沉寂";
}

function describePressure(environment) {
  if (environment.temperatureC >= 90) {
    return "热压主导";
  }
  if (environment.temperatureC <= -80) {
    return "严寒主导";
  }
  if (environment.atmosphere <= 2.2) {
    return "大气稀薄";
  }
  if (environment.water <= 2.4) {
    return "水循环断裂";
  }
  if (environment.geology >= 7.6) {
    return "地质过激";
  }
  if (environment.lifePotential >= 7.8) {
    return "生物量爆发";
  }
  return "平衡过渡";
}

function describeStability(score) {
  if (score >= 7.2) {
    return "高弹性生态圈";
  }
  if (score >= 5.2) {
    return "多点稳态生态圈";
  }
  if (score >= 3.5) {
    return "脆弱拼接生态圈";
  }
  return "尚未闭合的生态圈";
}

export function deriveEcosystemState(environment) {
  const niches = NICHE_DEFINITIONS.map((definition) => {
    const score = roundTo(definition.score(environment) * 10, 1);
    const status = statusFromScore(score);
    return {
      key: definition.key,
      label: definition.label,
      summary: definition.summary,
      score,
      status,
      statusLabel: labelFromStatus(status),
    };
  }).sort((left, right) => right.score - left.score);

  const topNiches = niches.slice(0, 3);
  const stabilityScore = roundTo(average(topNiches.map((niche) => niche.score)), 1);
  const activeCount = niches.filter((niche) => niche.score >= 4.2).length;
  const dominant = niches[0];

  return {
    niches,
    activeCount,
    stabilityScore,
    stabilityLabel: describeStability(stabilityScore),
    pressureLabel: describePressure(environment),
    dominantNiche: dominant,
    headline: `${dominant.label} 暂时领跑，当前环境正在决定生命萌芽最先扎根的位置。`,
    detail: `${describeStability(stabilityScore)}，当前环境压力为 ${describePressure(environment)}。这些条件会直接影响生命萌芽后续的分化方向。`,
  };
}
