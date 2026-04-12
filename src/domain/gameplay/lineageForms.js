import { getEvolutionNode } from "./evolutionBranches.js";

function habitatToken(nicheKey) {
  return (
    {
      hydrothermal: "热泉",
      pelagic: "海游",
      littoral: "潮岸",
      continental: "陆冠",
      aerial: "云帆",
      cryo: "冰脊",
      subsurface: "穴壳",
    }[nicheKey] ?? "异域"
  );
}

function sproutForm(lineage) {
  const token = habitatToken(lineage.nicheKey);
  return {
    key: "sprout",
    label: "生命萌芽",
    summary: `${token}环境里刚刚站稳的原始萌芽体，后续会在环境压力和资源窗口下继续分化。`,
  };
}

function microbialForm(lineage) {
  const token = habitatToken(lineage.nicheKey);
  if (lineage.roleKey === "phototrophic") {
    return { key: "microbe", label: `${token}藻膜`, summary: "仍以微生物和菌膜形态扩张，尚未完成真正的大型躯体化。" };
  }
  if (lineage.roleKey === "predatory") {
    return { key: "microbe", label: `${token}微猎体`, summary: "已经出现主动追猎行为，但主体仍停留在微型捕食体阶段。" };
  }
  if (lineage.roleKey === "symbiotic") {
    return { key: "microbe", label: `${token}联群体`, summary: "由大量微型共生体拼接成群落，仍未长成大型生物。" };
  }
  return { key: "microbe", label: `${token}菌幕`, summary: "这条谱系还主要以原始微生物群落形式生存。" };
}

function faunaForm(lineage) {
  const token = habitatToken(lineage.nicheKey);
  const trophicRole = lineage.evolutionTrophicRoleKey ?? lineage.trophicRoleKey ?? lineage.roleKey;
  if (["predatory", "predator", "apex"].includes(trophicRole)) {
    return { key: "fauna", label: `${token}猎兽`, summary: "已经脱离单纯菌幕，开始以大型捕食动物或猎手群体占位。" };
  }
  if (lineage.roleKey === "phototrophic" || trophicRole === "producer") {
    return { key: "fauna", label: `${token}浮兽`, summary: "它已成长为能大规模迁徙、滤食或群游的海空动物型生命。" };
  }
  if (trophicRole === "detritivore" || ["hydrothermal", "subsurface", "cryo"].includes(lineage.nicheKey)) {
    return { key: "fauna", label: `${token}甲兽`, summary: "这条谱系发展出了厚壳、耐压或穴居的大型动物体。" };
  }
  if (lineage.roleKey === "symbiotic" || trophicRole === "symbiont") {
    return { key: "fauna", label: `${token}巢兽`, summary: "它以群体器官、共栖巢体和复合个体的方式迈入动物阶段。" };
  }
  return { key: "fauna", label: `${token}异兽`, summary: "它已经不再是微生物，而是拥有明显器官和运动能力的异星动物。" };
}

function sapientForm(lineage) {
  if (lineage.nicheKey === "continental") {
    return { key: "sapient", label: "类人智族", summary: "这条谱系已经发展出类人的工具、群居和长期制度能力。" };
  }
  if (["pelagic", "littoral"].includes(lineage.nicheKey)) {
    return { key: "sapient", label: "海民智族", summary: "它从海洋动物中走向智慧，形成了海民式的语言、工具和社会结构。" };
  }
  if (lineage.nicheKey === "aerial") {
    return { key: "sapient", label: "云帆智族", summary: "这条谱系已进化成能在高空云海中组织文明的智慧种。" };
  }
  if (["hydrothermal", "subsurface"].includes(lineage.nicheKey)) {
    return { key: "sapient", label: "穴炉异族", summary: "这条谱系在地底与热泉环境中进化出独立的智慧种形态。" };
  }
  if (lineage.nicheKey === "cryo") {
    return { key: "sapient", label: "冰脊异族", summary: "这条谱系已进化成能在极寒边缘维持社会和技术的智慧种。" };
  }
  return { key: "sapient", label: "母星智族", summary: "它已从动物期迈入真正的智慧生命阶段。" };
}

function starfaringForm(lineage) {
  const branchLabel = lineage.evolutionBranchLabel ?? "";
  if (branchLabel.includes("远航") || branchLabel.includes("星") || branchLabel.includes("环")) {
    return { key: "starfaring", label: "外星播种者", summary: "这条谱系已不再只是母星动物或智慧种，而是具备向外星播种自己的能力。" };
  }
  if (branchLabel.includes("匠") || branchLabel.includes("轨") || branchLabel.includes("幕")) {
    return { key: "starfaring", label: "轨道机族", summary: "它把生命、工程和轨道基础设施熔成了同一套延续体系。" };
  }
  return { key: "starfaring", label: "星海异民", summary: "这条谱系已经属于真正的外星智慧生命，可以把生存空间扩展到母星之外。" };
}

export function deriveLineageForm(lineage) {
  if (!lineage.emerged || (lineage.evolutionLevel ?? 0) <= 0) {
    return sproutForm(lineage);
  }

  const node = getEvolutionNode(lineage);
  if (node?.formKey && node?.formLabel) {
    return {
      key: node.formKey,
      label: node.formLabel,
      summary: node.formSummary ?? node.summary ?? "这条谱系正沿着固定进化树演化。",
    };
  }

  if ((lineage.technology ?? 0) >= 6.6 || ((lineage.evolutionLevel ?? 0) >= 10 && (lineage.cognition ?? 0) >= 6)) {
    return starfaringForm(lineage);
  }

  if ((lineage.cognition ?? 0) >= 5.8 || (lineage.technology ?? 0) >= 4.8 || ((lineage.evolutionLevel ?? 0) >= 7 && (lineage.complexity ?? 0) >= 5.4)) {
    return sapientForm(lineage);
  }

  if ((lineage.complexity ?? 0) >= 4.3 || (lineage.evolutionLevel ?? 0) >= 3) {
    return faunaForm(lineage);
  }

  return microbialForm(lineage);
}
