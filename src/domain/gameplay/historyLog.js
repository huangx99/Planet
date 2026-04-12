export function createHistoryEntry({ id, turn, era, title, detail }) {
  return {
    id,
    turn,
    era,
    title,
    detail,
  };
}

export function createInitialHistory(targetPlanetName, stageLabel) {
  return [
    createHistoryEntry({
      id: "history:boot",
      turn: 1,
      era: stageLabel,
      title: "母星被选中",
      detail: `${targetPlanetName} 成为本局的观测与塑形核心，世界历史正式开始。`,
    }),
  ];
}

export function appendHistoryEntries(existingEntries, newEntries, limit = 8) {
  return [...existingEntries, ...newEntries].slice(-limit);
}

export function mergeHistoryTags(existingTags, newTags) {
  const merged = new Set(existingTags);
  newTags.forEach((tag) => merged.add(tag));
  return [...merged];
}

export function hasHistoryTag(tags, tag) {
  return tags.includes(tag);
}
