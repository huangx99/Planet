import { buildParameterGuideTooltip } from "../domain/gameplay/parameterGuides.js";
import { buildGameplayTextTooltip, getGameplayGlossaryTooltip } from "../domain/gameplay/glossary.js";
import { renderDonutChartSvg, renderTrendChartSvg } from "./gameplayCharts.js";

function normalizeDisplayNumber(value, digits = 1) {
  const factor = 10 ** digits;
  const normalized = Math.round((Number(value) + Number.EPSILON) * factor) / factor;
  return Object.is(normalized, -0) ? 0 : normalized;
}

function formatSigned(value, unit = "") {
  const normalized = normalizeDisplayNumber(value, 1);
  const prefix = normalized > 0 ? "+" : "";
  return `${prefix}${normalized}${unit}`;
}

function planetTagClass(kind) {
  if (kind.includes("giant")) {
    return "tag-giant";
  }

  if (kind === "temperate" || kind === "oceanic") {
    return "tag-habitable";
  }

  if (kind === "inferno" || kind === "scorched") {
    return "tag-hot";
  }

  return "tag-cold";
}

function yesNo(value, yesLabel = "有", noLabel = "无") {
  return value ? yesLabel : noLabel;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function helpTerm(label, tooltip) {
  return `<span class="help-term" tabindex="0" data-tooltip="${escapeHtml(tooltip)}">${label}<span class="help-dot">?</span></span>`;
}

function tooltipAttr(tooltip) {
  return tooltip ? ` tabindex="0" data-tooltip="${escapeHtml(tooltip)}"` : "";
}

function tooltipChip(label, tooltip, className = "") {
  return `<span class="${className}"${tooltipAttr(tooltip)}>${label}</span>`;
}

function previewDeltaLabel(delta, unit = "") {
  const normalized = normalizeDisplayNumber(delta, 1);
  if (Math.abs(normalized) < 0.1) {
    return "≈ 0";
  }
  const prefix = normalized > 0 ? "+" : "";
  return `${prefix}${normalized}${unit}`;
}

function clampValue(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function actionSourceClass(sourceKey) {
  return {
    planet: "source-planet",
    environment: "source-environment",
    evolution: "source-evolution",
    lineage: "source-lineage",
    civilization: "source-civilization",
  }[sourceKey] ?? "source-world";
}

function effectLabel(key) {
  return {
    temperatureC: "温度",
    water: "水量",
    atmosphere: "大气",
    geology: "地质",
    magneticField: "磁场",
    lifePotential: "生机",
  }[key] ?? key;
}

function effectUnit(key) {
  return key === "temperatureC" ? "°C" : "";
}

function renderActionEffectChips(action) {
  return Object.entries(action?.effects ?? {})
    .filter(([, value]) => Math.abs(value) >= 0.1)
    .sort((left, right) => Math.abs(right[1]) - Math.abs(left[1]))
    .slice(0, 3)
    .map(
      ([key, value]) => `
        <span class="action-effect-chip ${value > 0 ? "is-positive" : "is-negative"}">
          ${effectLabel(key)} ${previewDeltaLabel(value, effectUnit(key))}
        </span>
      `,
    )
    .join("");
}

function renderParameterGuide(guide) {
  const idealWidth = Math.max(guide.idealEndPercent - guide.idealStartPercent, 0);

  return `
    <article class="parameter-guide parameter-guide-${guide.status}" data-tooltip="${escapeHtml(guide.tooltip)}">
      <div class="parameter-guide-head">
        <span class="parameter-guide-name">${guide.label}</span>
        <strong>${guide.valueLabel}</strong>
      </div>
      <div class="parameter-guide-scale">
        <div class="parameter-guide-bar">
          <span
            class="parameter-guide-ideal-zone"
            style="left:${guide.idealStartPercent}%; width:${idealWidth}%"
          ></span>
          <span class="parameter-guide-marker" style="left:${guide.currentPercent}%"></span>
        </div>
        <div class="parameter-guide-axis">
          ${guide.scaleTicks
            .map(
              (tick) => `
                <span class="parameter-guide-tick" style="left:${tick.percent}%">
                  <i></i>
                  <b>${tick.label}</b>
                </span>
              `,
            )
            .join("")}
        </div>
      </div>
      <div class="parameter-guide-meta">
        <span class="parameter-guide-status">${guide.statusLabel}</span>
        <span class="parameter-guide-target">${guide.zoneLabel ?? "绿色区 = 平衡带"}</span>
      </div>
    </article>
  `;
}

function lineageNodeSize(population, maxPopulation, densityFactor = 1) {
  const ratio = maxPopulation > 0 ? Math.sqrt((population ?? 0) / maxPopulation) : 0;
  return Math.round(clampValue((44 + ratio * 48) * densityFactor, 40, 108));
}

function sortLineageTreeEntries(entries, descendantsById) {
  return [...entries].sort(
    (left, right) =>
      (descendantsById.get(right.id) ?? 0) - (descendantsById.get(left.id) ?? 0) ||
      (right.population ?? 0) - (left.population ?? 0) ||
      (right.evolutionLevel ?? 0) - (left.evolutionLevel ?? 0),
  );
}

function buildLineageTreeLayout(lineages) {
  const ROOT_ID = "__root__";
  const maxPopulation = Math.max(...lineages.map((lineage) => lineage.population ?? 0), 1);
  const densityFactor = lineages.length >= 100 ? 0.66 : lineages.length >= 64 ? 0.8 : 1;
  const byId = new Map(lineages.map((lineage) => [lineage.id, lineage]));
  const childrenByParent = new Map([[ROOT_ID, []]]);
  lineages.forEach((lineage) => {
    childrenByParent.set(lineage.id, []);
  });
  lineages.forEach((lineage) => {
    const parentId = lineage.ancestorId && byId.has(lineage.ancestorId) ? lineage.ancestorId : ROOT_ID;
    childrenByParent.get(parentId)?.push(lineage);
  });

  const descendantsById = new Map();
  const countDescendants = (lineageId) => {
    const children = childrenByParent.get(lineageId) ?? [];
    const count = children.reduce((sum, child) => sum + 1 + countDescendants(child.id), 0);
    descendantsById.set(lineageId, count);
    return count;
  };
  countDescendants(ROOT_ID);
  const positions = new Map();
  let maxDepth = 1;
  const roots = sortLineageTreeEntries(childrenByParent.get(ROOT_ID) ?? [], descendantsById);
  const radiusStep = Math.round(146 * densityFactor + 34 + Math.sqrt(lineages.length) * 7);
  const outerRadius = Math.max(260, (Math.max(2, Math.max(...lineages.map((lineage) => lineage.evolutionLevel ?? 0), 1) + 1) * radiusStep));
  const canvasSize = Math.max(980, outerRadius * 2 + 260);
  const rootPosition = {
    x: canvasSize / 2,
    y: canvasSize / 2,
  };

  const placeNode = (lineage, depth, startAngle, endAngle) => {
    const children = sortLineageTreeEntries(childrenByParent.get(lineage.id) ?? [], descendantsById);
    const angle = (startAngle + endAngle) / 2;
    const radius = depth * radiusStep;
    maxDepth = Math.max(maxDepth, depth);

    positions.set(lineage.id, {
      depth,
      angle,
      x: rootPosition.x + Math.cos(angle) * radius,
      y: rootPosition.y + Math.sin(angle) * radius,
      size: lineageNodeSize(lineage.population ?? 0, maxPopulation, densityFactor),
    });

    if (!children.length) {
      return;
    }

    const totalWeight = children.reduce((sum, child) => sum + Math.max(1, (descendantsById.get(child.id) ?? 0) + 1), 0);
    const paddingRatio = depth >= 3 ? 0.06 : 0.1;
    const range = endAngle - startAngle;
    let cursor = startAngle + range * paddingRatio * 0.5;
    const usableRange = range * (1 - paddingRatio);

    children.forEach((child) => {
      const weight = Math.max(1, (descendantsById.get(child.id) ?? 0) + 1);
      const childRange = usableRange * (weight / totalWeight);
      placeNode(child, depth + 1, cursor, cursor + childRange);
      cursor += childRange;
    });
  };

  if (roots.length) {
    const totalWeight = roots.reduce((sum, lineage) => sum + Math.max(1, (descendantsById.get(lineage.id) ?? 0) + 1), 0);
    let cursor = -Math.PI / 2;
    roots.forEach((lineage) => {
      const weight = Math.max(1, (descendantsById.get(lineage.id) ?? 0) + 1);
      const span = (Math.PI * 2 * weight) / totalWeight;
      placeNode(lineage, 1, cursor, cursor + span);
      cursor += span;
    });
  }

  const positionedEntries = [...positions.entries()].map(([id, value]) => ({ id, ...value }));
  const depthCounts = positionedEntries.reduce((map, entry) => {
    map.set(entry.depth, (map.get(entry.depth) ?? 0) + 1);
    return map;
  }, new Map());

  positionedEntries
    .sort((left, right) => left.depth - right.depth || left.angle - right.angle)
    .forEach((entry, index, entries) => {
      const sameDepthEntries = entries.filter((candidate) => candidate.depth === entry.depth);
      const laneCount = Math.min(4, Math.max(1, Math.ceil((depthCounts.get(entry.depth) ?? 1) / 10)));
      const laneIndex = sameDepthEntries.findIndex((candidate) => candidate.id === entry.id) % laneCount;
      const centeredLane = laneIndex - (laneCount - 1) / 2;
      const laneOffset = centeredLane * (26 + laneCount * 8);
      const adjustedRadius = entry.depth * radiusStep + laneOffset;
      positions.set(entry.id, {
        ...positions.get(entry.id),
        x: rootPosition.x + Math.cos(entry.angle) * adjustedRadius,
        y: rootPosition.y + Math.sin(entry.angle) * adjustedRadius,
      });
    });

  const nodes = lineages
    .map((lineage) => ({
      lineage,
      ...(positions.get(lineage.id) ?? {
        depth: 1,
        angle: 0,
        x: rootPosition.x + radiusStep,
        y: rootPosition.y,
        size: 64,
      }),
    }))
    .sort(
      (left, right) =>
        left.depth - right.depth ||
        left.angle - right.angle ||
        (right.lineage.population ?? 0) - (left.lineage.population ?? 0),
    );
  const nodeById = Object.fromEntries(nodes.map((node) => [node.lineage.id, node]));
  const lines = nodes.map((node) => {
    const ancestor = node.lineage.ancestorId ? nodeById[node.lineage.ancestorId] ?? null : null;
    const rawSourceX = ancestor ? ancestor.x : rootPosition.x;
    const rawSourceY = ancestor ? ancestor.y : rootPosition.y;
    const rawTargetX = node.x;
    const rawTargetY = node.y;
    const dx = rawTargetX - rawSourceX;
    const dy = rawTargetY - rawSourceY;
    const distance = Math.max(Math.hypot(dx, dy), 1);
    const sourceRadius = ancestor ? ancestor.size / 2 : 56;
    const targetRadius = node.size / 2;
    const sourceX = rawSourceX + (dx / distance) * sourceRadius;
    const sourceY = rawSourceY + (dy / distance) * sourceRadius;
    const targetX = rawTargetX - (dx / distance) * targetRadius;
    const targetY = rawTargetY - (dy / distance) * targetRadius;
    return {
      id: node.lineage.id,
      sourceX,
      sourceY,
      targetX,
      targetY,
      linked: Boolean(ancestor),
    };
  });

  return {
    nodes,
    lines,
    maxPopulation,
    width: canvasSize,
    height: canvasSize,
    rootPosition,
    densityFactor,
    depthLabel: maxDepth,
  };
}

function renderEvolutionRoute(lineage) {
  if (!lineage?.evolutionPath?.length) {
    return `<article class="constellation-route-empty">当前仍在生命萌芽阶段，路线还没有真正锁定。</article>`;
  }

  return lineage.evolutionPath
    .map(
      (node, index) => `
        <article class="constellation-route-step ${index + 1 === (lineage.evolutionLevel ?? 0) ? "is-current" : ""}">
          <span>L${index + 1}</span>
          <strong>${node.name}</strong>
          <em>${node.formLabel}</em>
        </article>
      `,
    )
    .join("");
}

function renderEvolutionTreeModal(lineages, selectedLineage) {
  if (!selectedLineage || !lineages?.length) {
    return "";
  }

  const { nodes, lines, width, height, rootPosition, depthLabel } = buildLineageTreeLayout(lineages);
  const totalPopulation = lineages.reduce((sum, lineage) => sum + (lineage.population ?? 0), 0);

  return `
    <div class="evolution-modal-layout">
      <section class="constellation-stage">
        <div class="evolution-modal-copy">
          <p class="eyebrow">Species Tree</p>
          <h3>母星现存物种图谱</h3>
          <p>所有现存物种以共同祖先为中心，沿谱系向外放射。圆越大代表当前种群越大，越外层代表分化和进化越深。</p>
          <p>当前共 <strong>${lineages.length}</strong> 种现存物种，累计种群 <strong>${totalPopulation}</strong>，最深分化 <strong>${depthLabel}</strong> 层。</p>
        </div>
        <div class="constellation-canvas">
          <div class="constellation-toolbar">
            <button class="constellation-zoom-button" type="button" data-zoom-action="out">缩小</button>
            <button class="constellation-zoom-button" type="button" data-zoom-action="reset">适配</button>
            <button class="constellation-zoom-button" type="button" data-zoom-action="in">放大</button>
            <span class="constellation-toolbar-tip">滚轮缩放，拖拽平移</span>
          </div>
          <div class="constellation-viewport" data-width="${width}" data-height="${height}">
          <div class="constellation-surface" style="width:${width}px; height:${height}px" data-width="${width}" data-height="${height}">
          <svg class="constellation-links" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
            ${lines
              .map(
                (line) => `
                  <path
                    class="constellation-link ${line.id === selectedLineage.id ? "is-selected" : ""} ${line.linked ? "is-descendant" : "is-root"}"
                    d="M ${line.sourceX} ${line.sourceY} Q ${(line.sourceX + line.targetX) / 2} ${(line.sourceY + line.targetY) / 2}, ${line.targetX} ${line.targetY}"
                  ></path>
                `,
              )
              .join("")}
          </svg>
          <div class="constellation-core" style="left:${rootPosition.x}px; top:${rootPosition.y}px">
            <strong>生命萌芽</strong>
            <span>共同祖先</span>
          </div>
          ${nodes
            .map(
              ({ lineage, x, y, size, depth }) => `
                <button
                  class="constellation-node ${lineage.id === selectedLineage.id ? "is-selected" : ""} ${lineage.driftPenalty >= 0.5 || lineage.foodChainLabel === "失衡" || lineage.foodChainLabel === "崩解" ? "is-warning" : ""}"
                  type="button"
                  data-lineage-id="${lineage.id}"
                  style="left:${x}px; top:${y}px; width:${size}px; height:${size}px"
                >
                  <span class="constellation-node-name">${lineage.name}</span>
                  <span class="constellation-node-meta">L${lineage.evolutionLevel ?? 0} · ${lineage.population ?? 0}</span>
                  <span class="constellation-node-depth">D${depth}</span>
                </button>
              `,
            )
            .join("")}
          </div>
          </div>
        </div>
      </section>
      <aside class="constellation-detail">
        <div class="constellation-detail-head">
          <p class="eyebrow">Species Intel</p>
          <h3>${selectedLineage.name}</h3>
          <span>${selectedLineage.formLabel ?? selectedLineage.roleLabel} · ${selectedLineage.statusLabel ?? "活动中"}</span>
        </div>
        <p class="constellation-detail-copy">${selectedLineage.speciesSummary ?? selectedLineage.evolutionSummary ?? "这条谱系会继续在环境压力下分化。"} ${selectedLineage.formSummary ?? ""}</p>
        <div class="constellation-stat-grid">
          <article><span>种群</span><strong>${selectedLineage.population ?? 0}</strong></article>
          <article><span>生态位</span><strong>${selectedLineage.nicheLabel ?? selectedLineage.nicheKey}</strong></article>
          <article><span>食物链</span><strong>${selectedLineage.trophicRoleLabel ?? "未入网"}</strong></article>
          <article><span>当前路线</span><strong>${selectedLineage.evolutionBranchLabel ?? "生命萌芽"}${(selectedLineage.evolutionLevel ?? 0) > 0 ? ` L${selectedLineage.evolutionLevel}` : ""}</strong></article>
        </div>
        <div class="constellation-detail-section">
          <strong>当前状态</strong>
          <p>种群趋势：${selectedLineage.populationTrendLabel ?? "基本持平"} · ${selectedLineage.extinctionRiskLabel ?? "种群稳定"}</p>
          <p>环境偏移：${selectedLineage.driftLabel ?? "环境匹配"} · ${selectedLineage.driftSummary ?? "当前环境仍接近孕育时的生境。"}</p>
          <p>食物网：${selectedLineage.foodChainLabel ?? "基本平衡"} · ${selectedLineage.foodChainSummary ?? "这条谱系还没有进入完整食物链。"}</p>
          <p>${selectedLineage.birthEnvironment ? `孕育记录：T${selectedLineage.birthTurn} · ${selectedLineage.birthStageLabel} · ${selectedLineage.birthEnvironmentLabel}` : "孕育记录：仍未形成稳定生境。"}${selectedLineage.ancestorName ? ` · 由 ${selectedLineage.ancestorName} 分化` : ""}</p>
        </div>
        <div class="constellation-detail-section">
          <strong>环境适应</strong>
          <p>${selectedLineage.adaptationSummary ?? "尚未形成明确环境适应。"}</p>
          <p>${selectedLineage.adaptationRecentSummary ?? "最近尚未发生定向适应跃迁。"}</p>
          <div class="constellation-adaptation-list">
            ${(selectedLineage.adaptationTopEntries ?? [])
              .map(
                (entry) => `
                  <article>
                    <span>${effectLabel(entry.key)}</span>
                    <strong>${entry.value} 级</strong>
                  </article>
                `,
              )
              .join("")}
          </div>
        </div>
        <div class="constellation-detail-section">
          <strong>进化路线</strong>
          <div class="constellation-route">
            ${renderEvolutionRoute(selectedLineage)}
          </div>
        </div>
        <div class="lineage-tags constellation-tags">
          ${tooltipChip(selectedLineage.roleLabel, getGameplayGlossaryTooltip("lineageRole", selectedLineage.roleKey))}
          ${tooltipChip(selectedLineage.stageLabel, getGameplayGlossaryTooltip("lineageStage", selectedLineage.stageLabel))}
          ${tooltipChip(selectedLineage.trophicRoleLabel ?? "未入网", buildGameplayTextTooltip(selectedLineage.foodChainSummary ?? ""))}
          ${selectedLineage.traits
            .map((trait) => tooltipChip(trait, getGameplayGlossaryTooltip("trait", trait)))
            .join("")}
        </div>
      </aside>
    </div>
  `;
}

function describeTrackerState(key, value) {
  if (key === "momentum") {
    if (value >= 8) {
      return "连锁爆发";
    }
    if (value >= 6) {
      return "顺风扩张";
    }
    if (value >= 3.5) {
      return "正在蓄势";
    }
    return "起步缓慢";
  }

  if (value >= 8) {
    return "濒临失控";
  }
  if (value >= 6) {
    return "高压危险";
  }
  if (value >= 3.5) {
    return "波动上升";
  }
  return "整体可控";
}

function planetFormLabel(planet) {
  const env = planet.environment;

  if (planet.kind === "gas-giant") {
    return "气态巨行星";
  }

  if (planet.kind === "ice-giant") {
    return "冰气巨行星";
  }

  if (planet.kind === "oceanic") {
    return env.temperatureC < -8 ? "冰海固态星" : "液态海洋星";
  }

  if (planet.kind === "ice") {
    return "冰壳固态星";
  }

  if (planet.kind === "inferno") {
    return env.atmosphere >= 7 ? "高压浓气岩星" : "炽热固态星";
  }

  if (env.water >= 6.5 && env.temperatureC > -6 && env.temperatureC < 90) {
    return "液海岩质星";
  }

  if (env.temperatureC < -60) {
    return "冰冻固态星";
  }

  return "岩质固态星";
}

export class AppView {
  constructor(rootElement) {
    this.rootElement = rootElement;
    this.rootElement.innerHTML = this.template();
    this.tooltipElement = document.createElement("div");
    this.tooltipElement.className = "app-tooltip";
    document.body.appendChild(this.tooltipElement);

    this.seedInput = this.rootElement.querySelector("#seed-input");
    this.applyButton = this.rootElement.querySelector("#apply-seed");
    this.randomButton = this.rootElement.querySelector("#random-seed");
    this.viewportElement = this.rootElement.querySelector("#viewport");
    this.controlDeck = this.rootElement.querySelector(".control-deck");
    this.startBriefing = this.rootElement.querySelector(".start-briefing");
    this.astroEpoch = this.rootElement.querySelector("#astro-epoch");
    this.astroStellarTime = this.rootElement.querySelector("#astro-stellar-time");
    this.astroDetail = this.rootElement.querySelector("#astro-detail");
    this.astroAnnotation = this.rootElement.querySelector("#astro-annotation");
    this.gameStage = this.rootElement.querySelector("#game-stage");
    this.gameTurn = this.rootElement.querySelector("#game-turn");
    this.gameTarget = this.rootElement.querySelector("#game-target");
    this.gameObjective = this.rootElement.querySelector("#game-objective");
    this.gameOutcome = this.rootElement.querySelector("#game-outcome");
    this.gameParameters = this.rootElement.querySelector("#game-parameters");
    this.drawerGameStage = this.rootElement.querySelector("#drawer-game-stage");
    this.drawerGameTurn = this.rootElement.querySelector("#drawer-game-turn");
    this.drawerGameTarget = this.rootElement.querySelector("#drawer-game-target");
    this.drawerGameObjective = this.rootElement.querySelector("#drawer-game-objective");
    this.drawerGameOutcome = this.rootElement.querySelector("#drawer-game-outcome");
    this.drawerGameParameters = this.rootElement.querySelector("#drawer-game-parameters");
    this.worldHeadline = this.rootElement.querySelector("#world-headline");
    this.worldDetail = this.rootElement.querySelector("#world-detail");
    this.worldNiches = this.rootElement.querySelector("#world-niches");
    this.worldLineages = this.rootElement.querySelector("#world-lineages");
    this.civilizationStatus = this.rootElement.querySelector("#civilization-status");
    this.civilizationMilestone = this.rootElement.querySelector("#civilization-milestone");
    this.civilizationTraits = this.rootElement.querySelector("#civilization-traits");
    this.civilizationMetrics = this.rootElement.querySelector("#civilization-metrics");
    this.trendChart = this.rootElement.querySelector("#trend-chart");
    this.trendLegend = this.rootElement.querySelector("#trend-legend");
    this.compositionChart = this.rootElement.querySelector("#composition-chart");
    this.compositionLegend = this.rootElement.querySelector("#composition-legend");
    this.historyList = this.rootElement.querySelector("#history-list");
    this.actionList = this.rootElement.querySelector("#action-list");
    this.actionMeta = this.rootElement.querySelector("#action-meta");
    this.actionGenerator = this.rootElement.querySelector("#action-generator");
    this.actionDetail = this.rootElement.querySelector("#action-detail");
    this.actionDetailTitle = this.rootElement.querySelector("#action-detail-title");
    this.actionDetailFlavor = this.rootElement.querySelector("#action-detail-flavor");
    this.actionDetailContext = this.rootElement.querySelector("#action-detail-context");
    this.actionForecast = this.rootElement.querySelector("#action-forecast");
    this.actionDetailPositive = this.rootElement.querySelector("#action-detail-positive");
    this.actionDetailNegative = this.rootElement.querySelector("#action-detail-negative");
    this.actionConfirm = this.rootElement.querySelector("#action-confirm");
    this.feedbackTrackers = this.rootElement.querySelector("#feedback-trackers");
    this.feedbackList = this.rootElement.querySelector("#feedback-list");
    this.evolutionModal = this.rootElement.querySelector("#evolution-modal");
    this.evolutionModalClose = this.rootElement.querySelector("#evolution-modal-close");
    this.evolutionModalContent = this.rootElement.querySelector("#evolution-modal-content");
    this.systemCard = this.rootElement.querySelector("#system-card");
    this.planetCard = this.rootElement.querySelector("#planet-card");
    this.systemName = this.rootElement.querySelector("#system-name");
    this.systemMode = this.rootElement.querySelector("#system-mode");
    this.systemMeta = this.rootElement.querySelector("#system-meta");
    this.planetList = this.rootElement.querySelector("#planet-list");
    this.planetSummary = this.rootElement.querySelector("#planet-summary");
    this.planetFactors = this.rootElement.querySelector("#planet-factors");
    this.planetStats = this.rootElement.querySelector("#planet-stats");
    this.drawerToggle = this.rootElement.querySelector("#drawer-toggle");
    this.drawerToggleState = this.rootElement.querySelector(".drawer-toggle-state");
    this.mobileMediaQuery = window.matchMedia("(max-width: 760px), ((max-height: 520px) and (orientation: landscape))");
    this.evolutionCanvasView = {
      scale: 1,
      minScale: 0.18,
      maxScale: 3.2,
      offsetX: 0,
      offsetY: 0,
      initialized: false,
      dragging: false,
      dragStartX: 0,
      dragStartY: 0,
      dragOffsetX: 0,
      dragOffsetY: 0,
    };
    this.setSessionStarted(false);
    this.setPanelOpen(!this.mobileMediaQuery.matches);
  }

  template() {
    return `
      <main class="shell">
        <section class="viewport-wrap">
          <div id="viewport" class="viewport"></div>

          <header class="hud-topbar">
            <div class="hud-brand">
              <p class="eyebrow">STARFORGE // COMMAND DECK</p>
              <h1>星球意志终端</h1>
            </div>
            <div class="hud-seedbar">
              <label class="field seed-inline">
                <span>星系种子</span>
                <div class="field-row">
                  <input id="seed-input" type="text" value="0" maxlength="64" />
                  <button id="apply-seed" type="button">载入星系</button>
                  <button id="random-seed" class="secondary" type="button">随机</button>
                </div>
              </label>
            </div>
          </header>

          <section class="start-briefing">
            <div class="start-card">
              <p class="eyebrow">Mission Brief</p>
              <h2>输入星系种子，正式开局</h2>
              <p class="start-copy">
                输入 <strong>0</strong> 会进入太阳系模板。输入任意其他种子，会生成一套随机恒星、行星、卫星与母星分配。
                一旦载入，种子会锁定，天文时间会并入右侧情报面板。
              </p>
              <div class="start-notes">
                <span>0 = 太阳系</span>
                <span>其他 = 随机星系</span>
                <span>载入后随机分配玩家母星</span>
              </div>
            </div>
          </section>

          <section class="gameplay-hud">
            <div class="gameplay-chip">
              <span class="gameplay-label">阶段</span>
              <strong id="game-stage">待命</strong>
            </div>
            <div class="gameplay-chip">
              <span class="gameplay-label">回合</span>
              <strong id="game-turn">-</strong>
            </div>
            <div class="gameplay-chip gameplay-chip-wide">
              <span class="gameplay-label">母星目标</span>
              <strong id="game-target">尚未开局</strong>
            </div>
            <div class="gameplay-chip gameplay-chip-objective">
              <span class="gameplay-label">当前目标</span>
              <strong id="game-objective">载入星系后开始推进。</strong>
              <span id="game-outcome" class="gameplay-subtle">等待开局。</span>
            </div>
            <div class="gameplay-chip gameplay-chip-wide gameplay-chip-guides">
              <span class="gameplay-label">环境平衡窗口</span>
              <div id="game-parameters" class="parameter-guide-list"></div>
            </div>
            <section class="feedback-panel gameplay-feedback">
              <div class="strategy-head">
                <strong>回合反馈</strong>
                <span>正反馈、债务和危机会在这里结算</span>
              </div>
              <div id="feedback-trackers" class="feedback-trackers"></div>
              <div id="feedback-list" class="feedback-list"></div>
            </section>
          </section>

          <aside class="overlay-drawer">
            <section class="panel control-deck">
              <div class="panel-noise"></div>

              <header class="hero">
                <p class="eyebrow">SYSTEM INTEL</p>
                <div class="hero-title">
                  <span class="hero-line"></span>
                  <div>
                    <h2>观测面板</h2>
                    <p class="intro">
                      星系视图现在占满整个窗口。信息层以覆盖式 HUD 面板存在，可随时展开或收起。
                    </p>
                  </div>
                </div>
              </header>

              <section class="astronomical-card console-block">
                <div class="section-head">
                  <p class="subtle">天文时间</p>
                  <span class="subtle">宏观观测时钟</span>
                </div>
                <div class="astro-stack">
                  <strong id="astro-epoch" class="astro-main" data-tooltip="纪年会在开局后切换成宏观天文纪年。前面的数字是纪年，后面的星历日是本纪年中的第几天。">待机</strong>
                  <span id="astro-stellar-time" class="astro-sub" data-tooltip="载入星系后会显示当前观察星球的地方恒星时。">载入星系后锁定</span>
                </div>
                <div class="astro-grid">
                  <span id="astro-detail" class="astro-chip" data-tooltip="这里会显示当前观察星球的轨道位置。">尚未开局</span>
                  <span id="astro-annotation" class="astro-chip" data-tooltip="这里会说明天文时间如何被压缩。">观测时刻不会按秒流逝</span>
                </div>
              </section>

              <section class="gameplay-console console-block">
                <div class="section-head">
                  <p class="subtle">母星推进</p>
                  <span class="subtle">当前玩法状态</span>
                </div>
                <div class="gameplay-console-grid">
                  <div class="gameplay-console-chip">
                    <span class="gameplay-label">阶段</span>
                    <strong id="drawer-game-stage">待命</strong>
                  </div>
                  <div class="gameplay-console-chip">
                    <span class="gameplay-label">回合</span>
                    <strong id="drawer-game-turn">-</strong>
                  </div>
                  <div class="gameplay-console-chip gameplay-console-chip-wide">
                    <span class="gameplay-label">母星目标</span>
                    <strong id="drawer-game-target">尚未开局</strong>
                  </div>
                  <div class="gameplay-console-chip gameplay-console-chip-wide">
                    <span class="gameplay-label">当前目标</span>
                    <strong id="drawer-game-objective">载入星系后开始推进。</strong>
                    <span id="drawer-game-outcome" class="gameplay-subtle">等待开局。</span>
                  </div>
                </div>
                <div id="drawer-game-parameters" class="parameter-guide-list parameter-guide-list-drawer"></div>
              </section>

              <section class="world-console console-block">
                <div class="section-head">
                  <p class="subtle">世界演化</p>
                  <span class="subtle">生态位 / 谱系 / 文明 / 编年</span>
                </div>
                <div class="world-overview">
                  <strong id="world-headline">等待开局</strong>
                  <p id="world-detail">载入星系后开始生成生态位、生命谱系与世界编年史。</p>
                </div>
                <div id="world-niches" class="world-chip-grid"></div>
                <div id="world-lineages" class="lineage-grid"></div>
                <div class="civilization-card">
                  <div class="civilization-copy">
                    <strong id="civilization-status">尚无文明</strong>
                    <span id="civilization-milestone">生命尚未走到智慧组织阶段。</span>
                  </div>
                  <div id="civilization-traits" class="world-tag-row"></div>
                  <div id="civilization-metrics" class="civilization-metric-row"></div>
                </div>
                <section class="telemetry-grid">
                  <article class="chart-card">
                    <div class="chart-head">
                      <strong>环境趋势</strong>
                      <span>按回合记录母星演化轨迹</span>
                    </div>
                    <div id="trend-chart"></div>
                    <div id="trend-legend" class="chart-legend"></div>
                  </article>
                  <article class="chart-card">
                    <div class="chart-head">
                      <strong>生态构成</strong>
                      <span>当前主导生态位的占比切片</span>
                    </div>
                    <div id="composition-chart"></div>
                    <div id="composition-legend" class="chart-legend chart-legend-stack"></div>
                  </article>
                </section>
                <div id="history-list" class="history-list"></div>
              </section>

              <section class="mode-stack">
                <section id="system-card" class="system-card mode-card">
                  <div class="system-head">
                    <div>
                      <p class="subtle">系统全览</p>
                      <h2 id="system-name">-</h2>
                    </div>
                    <span id="system-mode" class="pill">-</span>
                  </div>
                  <dl id="system-meta" class="meta-grid"></dl>
                </section>

                <section id="planet-card" class="planet-card mode-card">
                  <div class="section-head">
                    <p class="subtle">目标星球</p>
                    <span class="subtle">单星沉浸视角</span>
                  </div>
                  <p id="planet-summary" class="planet-summary">-</p>
                  <div id="planet-factors" class="factor-list"></div>
                  <dl id="planet-stats" class="stats"></dl>
                </section>
              </section>

              <section class="planet-pool console-block">
                <div class="section-head">
                  <p class="subtle">轨道列表</p>
                  <span class="subtle">点击切换观察目标</span>
                </div>
                <div id="planet-list" class="planet-list"></div>
              </section>
            </section>
          </aside>

          <button id="drawer-toggle" class="drawer-toggle" type="button" aria-label="切换信息面板">
            <span class="drawer-toggle-glyph" aria-hidden="true"></span>
            <span class="drawer-toggle-copy">
              <span class="drawer-toggle-title">情报面板</span>
              <span class="drawer-toggle-state">收起</span>
            </span>
          </button>

          <div class="viewport-copy">
            <span>左键拖拽 / 旋转视角</span>
            <span>滚轮 / 缩放镜头</span>
            <span>点击行星 / 切换观察</span>
            <span>系统全览 / 单星沉浸</span>
          </div>
          <div class="viewport-corners">
            <span></span><span></span><span></span><span></span>
          </div>

          <section class="action-dock">
            <header class="action-head">
              <div class="action-head-copy">
                <p class="eyebrow">Planetary Actions</p>
                <span id="action-meta">当前星球、环境与生物会共同发出 5 张世界响应卡</span>
              </div>
              <span id="action-generator" class="action-generator">状态驱动发牌</span>
            </header>
            <section id="action-detail" class="action-detail">
              <div class="action-detail-head">
                <div>
                  <span class="action-kicker">行动详情</span>
                  <strong id="action-detail-title">等待开局</strong>
                </div>
              </div>
              <p id="action-detail-flavor" class="action-flavor">载入星系后选择一张行动卡查看详情。</p>
              <p id="action-detail-context" class="action-context">这里会显示当前行动聚焦的生态位、谱系或文明方向。</p>
              <section id="action-forecast" class="action-forecast">
                <div class="action-forecast-head">
                  <span class="action-block-label">回合预演</span>
                  <span class="action-forecast-subtle">先看趋势，再决定是否执行</span>
                </div>
                <div class="action-forecast-grid">
                  <article class="action-block action-block-forecast">
                    <ul><li>载入星系后即可预览本回合结算趋势。</li></ul>
                  </article>
                </div>
              </section>
              <div class="action-columns">
                <section class="action-block action-block-positive">
                  <span class="action-block-label">正面影响</span>
                  <ul id="action-detail-positive"></ul>
                </section>
                <section class="action-block action-block-negative">
                  <span class="action-block-label">负面影响</span>
                  <ul id="action-detail-negative"></ul>
                </section>
              </div>
              <div class="action-detail-foot">
                <button id="action-confirm" class="action-confirm" type="button">确认执行</button>
              </div>
            </section>
            <div id="action-list" class="action-list"></div>
          </section>
        </section>
        <section id="evolution-modal" class="evolution-modal" data-open="false" aria-hidden="true">
          <div class="evolution-modal-backdrop" data-close-evolution="true"></div>
          <div class="evolution-modal-panel">
            <button id="evolution-modal-close" class="evolution-modal-close" type="button">关闭</button>
            <div id="evolution-modal-content" class="evolution-modal-content"></div>
          </div>
        </section>
      </main>
    `;
  }

  bindEvents({ onSubmitSeed, onRandomSeed, onSelectMode, onSelectPlanet, onSelectAction, onConfirmAction, onOpenEvolutionTree, onCloseEvolutionTree }) {
    this.applyButton.addEventListener("click", () => onSubmitSeed(this.seedInput.value));
    this.randomButton.addEventListener("click", () => onRandomSeed());
    this.seedInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        onSubmitSeed(this.seedInput.value);
      }
    });

    this.systemCard.addEventListener("click", () => onSelectMode("system"));
    this.planetCard.addEventListener("click", () => onSelectMode("planet"));
    this.planetList.addEventListener("click", (event) => {
      const item = event.target.closest("[data-planet-index]");
      if (!item) {
        return;
      }

      onSelectPlanet(Number(item.dataset.planetIndex));
    });
    this.actionList.addEventListener("click", (event) => {
      const action = event.target.closest("[data-action-id]");
      if (!action) {
        return;
      }

      onSelectAction(action.dataset.actionId);
    });
    this.worldLineages.addEventListener("click", (event) => {
      const lineage = event.target.closest("[data-lineage-id]");
      if (!lineage) {
        return;
      }

      onOpenEvolutionTree(lineage.dataset.lineageId);
    });
    this.evolutionModalContent?.addEventListener("click", (event) => {
      const zoomButton = event.target.closest("[data-zoom-action]");
      if (zoomButton) {
        const action = zoomButton.dataset.zoomAction;
        if (action === "in") {
          this.adjustEvolutionCanvasZoom(1.16);
        } else if (action === "out") {
          this.adjustEvolutionCanvasZoom(1 / 1.16);
        } else {
          this.fitEvolutionCanvasView(true);
        }
        return;
      }

      const lineage = event.target.closest("[data-lineage-id]");
      if (!lineage) {
        return;
      }

      onOpenEvolutionTree(lineage.dataset.lineageId);
    });
    this.evolutionModalContent?.addEventListener(
      "wheel",
      (event) => {
        const viewport = event.target.closest(".constellation-viewport");
        if (!viewport) {
          return;
        }
        event.preventDefault();
        this.adjustEvolutionCanvasZoom(event.deltaY < 0 ? 1.12 : 1 / 1.12, event.clientX, event.clientY);
      },
      { passive: false },
    );
    this.evolutionModalContent?.addEventListener("mousedown", (event) => {
      const viewport = event.target.closest(".constellation-viewport");
      if (!viewport || event.button !== 0 || event.target.closest("[data-lineage-id], [data-zoom-action]")) {
        return;
      }
      this.evolutionCanvasView.dragging = true;
      this.evolutionCanvasView.dragStartX = event.clientX;
      this.evolutionCanvasView.dragStartY = event.clientY;
      this.evolutionCanvasView.dragOffsetX = this.evolutionCanvasView.offsetX;
      this.evolutionCanvasView.dragOffsetY = this.evolutionCanvasView.offsetY;
      viewport.classList.add("is-dragging");
      event.preventDefault();
    });
    this.actionConfirm?.addEventListener("click", () => onConfirmAction());
    this.evolutionModal?.addEventListener("click", (event) => {
      if (event.target.closest("[data-close-evolution='true']")) {
        this.evolutionCanvasView.dragging = false;
        onCloseEvolutionTree();
      }
    });
    this.evolutionModalClose?.addEventListener("click", () => onCloseEvolutionTree());
    this.drawerToggle.addEventListener("click", () => this.togglePanel());
    this.startBriefing?.addEventListener("click", () => this.seedInput.focus());
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.evolutionCanvasView.dragging = false;
        onCloseEvolutionTree();
      }
    });
    window.addEventListener("mousemove", (event) => {
      if (!this.evolutionCanvasView.dragging) {
        return;
      }
      this.evolutionCanvasView.offsetX = this.evolutionCanvasView.dragOffsetX + (event.clientX - this.evolutionCanvasView.dragStartX);
      this.evolutionCanvasView.offsetY = this.evolutionCanvasView.dragOffsetY + (event.clientY - this.evolutionCanvasView.dragStartY);
      this.applyEvolutionCanvasTransform();
    });
    window.addEventListener("mouseup", () => {
      this.evolutionCanvasView.dragging = false;
      this.evolutionModalContent?.querySelector(".constellation-viewport")?.classList.remove("is-dragging");
    });
    window.addEventListener("resize", () => {
      if (this.evolutionModal?.dataset.open === "true") {
        this.fitEvolutionCanvasView(true);
      }
    });

    const showTooltip = (target, clientX, clientY) => {
      const tooltip = target?.dataset?.tooltip;
      if (!tooltip) {
        return;
      }
      this.tooltipElement.textContent = tooltip;
      this.tooltipElement.classList.add("is-visible");
      this.positionTooltip(clientX, clientY);
    };

    this.rootElement.addEventListener("mousemove", (event) => {
      const target = event.target.closest("[data-tooltip]");
      if (!target) {
        this.hideTooltip();
        return;
      }
      showTooltip(target, event.clientX, event.clientY);
    });

    this.rootElement.addEventListener("mouseleave", () => this.hideTooltip());
    this.rootElement.addEventListener("focusin", (event) => {
      const target = event.target.closest("[data-tooltip]");
      if (!target) {
        return;
      }
      const rect = target.getBoundingClientRect();
      showTooltip(target, rect.left + rect.width / 2, rect.top);
    });
    this.rootElement.addEventListener("focusout", () => this.hideTooltip());
  }

  positionTooltip(clientX, clientY) {
    const offsetX = 16;
    const offsetY = 18;
    this.tooltipElement.style.left = `${clientX + offsetX}px`;
    this.tooltipElement.style.top = `${clientY + offsetY}px`;

    const rect = this.tooltipElement.getBoundingClientRect();
    if (rect.right > window.innerWidth - 12) {
      this.tooltipElement.style.left = `${Math.max(12, window.innerWidth - rect.width - 12)}px`;
    }
    if (rect.bottom > window.innerHeight - 12) {
      this.tooltipElement.style.top = `${Math.max(12, clientY - rect.height - 14)}px`;
    }
  }

  hideTooltip() {
    this.tooltipElement.classList.remove("is-visible");
  }

  applyEvolutionCanvasTransform() {
    const surface = this.evolutionModalContent?.querySelector(".constellation-surface");
    if (!surface) {
      return;
    }

    surface.style.transform = `translate(${this.evolutionCanvasView.offsetX}px, ${this.evolutionCanvasView.offsetY}px) scale(${this.evolutionCanvasView.scale})`;
  }

  fitEvolutionCanvasView(force = false) {
    const viewport = this.evolutionModalContent?.querySelector(".constellation-viewport");
    const surface = this.evolutionModalContent?.querySelector(".constellation-surface");
    if (!viewport || !surface) {
      return;
    }

    const width = Number(surface.dataset.width ?? 0) || surface.offsetWidth;
    const height = Number(surface.dataset.height ?? 0) || surface.offsetHeight;
    if (!width || !height) {
      return;
    }

    if (!force && this.evolutionCanvasView.initialized) {
      this.applyEvolutionCanvasTransform();
      return;
    }

    const scale = clampValue(Math.min((viewport.clientWidth - 48) / width, (viewport.clientHeight - 48) / height), 0.16, 1.18);
    this.evolutionCanvasView.scale = scale;
    this.evolutionCanvasView.minScale = Math.max(0.12, scale * 0.6);
    this.evolutionCanvasView.maxScale = Math.max(2.8, scale * 4.4);
    this.evolutionCanvasView.offsetX = (viewport.clientWidth - width * scale) / 2;
    this.evolutionCanvasView.offsetY = (viewport.clientHeight - height * scale) / 2;
    this.evolutionCanvasView.initialized = true;
    this.applyEvolutionCanvasTransform();
  }

  adjustEvolutionCanvasZoom(factor, clientX = null, clientY = null) {
    const viewport = this.evolutionModalContent?.querySelector(".constellation-viewport");
    const surface = this.evolutionModalContent?.querySelector(".constellation-surface");
    if (!viewport || !surface) {
      return;
    }

    if (!this.evolutionCanvasView.initialized) {
      this.fitEvolutionCanvasView(true);
    }

    const previousScale = this.evolutionCanvasView.scale;
    const nextScale = clampValue(previousScale * factor, this.evolutionCanvasView.minScale, this.evolutionCanvasView.maxScale);
    if (Math.abs(nextScale - previousScale) < 0.001) {
      return;
    }

    const rect = viewport.getBoundingClientRect();
    const anchorX = clientX == null ? rect.left + rect.width / 2 : clientX;
    const anchorY = clientY == null ? rect.top + rect.height / 2 : clientY;
    const localX = anchorX - rect.left;
    const localY = anchorY - rect.top;
    const contentX = (localX - this.evolutionCanvasView.offsetX) / previousScale;
    const contentY = (localY - this.evolutionCanvasView.offsetY) / previousScale;

    this.evolutionCanvasView.scale = nextScale;
    this.evolutionCanvasView.offsetX = localX - contentX * nextScale;
    this.evolutionCanvasView.offsetY = localY - contentY * nextScale;
    this.applyEvolutionCanvasTransform();
  }

  getViewportElement() {
    return this.viewportElement;
  }

  setPanelOpen(open) {
    const panelOpen = Boolean(open);
    this.rootElement.dataset.panelOpen = panelOpen ? "true" : "false";
    this.drawerToggle?.setAttribute("aria-pressed", String(panelOpen));
    if (this.drawerToggleState) {
      this.drawerToggleState.textContent = panelOpen ? "收起" : "展开";
    }
    if (panelOpen && this.controlDeck) {
      requestAnimationFrame(() => {
        this.controlDeck.scrollTop = 0;
      });
    }
  }

  togglePanel() {
    this.setPanelOpen(this.rootElement.dataset.panelOpen !== "true");
  }

  setSeedValue(seed) {
    this.seedInput.value = seed;
  }

  setSessionStarted(started) {
    this.rootElement.dataset.started = started ? "true" : "false";
  }

  renderAstronomicalClock(clock) {
    this.astroEpoch.textContent = clock.epoch;
    this.astroStellarTime.textContent = clock.stellarTime;
    this.astroDetail.textContent = clock.detail;
    this.astroAnnotation.textContent = clock.annotation;
    this.astroEpoch.dataset.tooltip = clock.epochTooltip ?? "";
    this.astroStellarTime.dataset.tooltip = clock.stellarTimeTooltip ?? "";
    this.astroDetail.dataset.tooltip = clock.detailTooltip ?? "";
    this.astroAnnotation.dataset.tooltip = clock.annotationTooltip ?? "";
  }

  renderGameplay(gameplayState, selections = {}, preview = null) {
    const { selectedActionId = null, selectedLineageId = null } = selections;
    if (!gameplayState) {
      this.gameStage.textContent = "待命";
      this.gameTurn.textContent = "-";
      this.gameTarget.textContent = "尚未开局";
      this.gameObjective.textContent = "载入星系后开始推进。";
      this.gameObjective.dataset.tooltip = "";
      this.gameOutcome.textContent = "等待开局。";
      this.gameOutcome.dataset.state = "idle";
      this.gameParameters.innerHTML = "";
      this.drawerGameStage.textContent = "待命";
      this.drawerGameTurn.textContent = "-";
      this.drawerGameTarget.textContent = "尚未开局";
      this.drawerGameObjective.textContent = "载入星系后开始推进。";
      this.drawerGameObjective.dataset.tooltip = "";
      this.drawerGameOutcome.textContent = "等待开局。";
      this.drawerGameOutcome.dataset.state = "idle";
      this.drawerGameParameters.innerHTML = "";
      this.worldHeadline.textContent = "等待开局";
      this.worldHeadline.dataset.tooltip = "";
      this.worldDetail.textContent = "载入星系后开始生成生态位、生命谱系与世界编年史。";
      this.worldDetail.dataset.tooltip = "";
      this.worldNiches.innerHTML = "";
      this.worldLineages.innerHTML = "";
      this.civilizationStatus.textContent = "尚无文明";
      this.civilizationStatus.dataset.tooltip = "";
      this.civilizationMilestone.textContent = "生命尚未走到智慧组织阶段。";
      this.civilizationMilestone.dataset.tooltip = "";
      this.civilizationTraits.innerHTML = "";
      this.civilizationMetrics.innerHTML = "";
      this.trendChart.innerHTML = "";
      this.trendLegend.innerHTML = "";
      this.compositionChart.innerHTML = "";
      this.compositionLegend.innerHTML = "";
      this.historyList.innerHTML = "";
      this.actionDetailTitle.textContent = "等待开局";
      this.actionDetailTitle.dataset.tooltip = "";
      this.actionDetailFlavor.textContent = "载入星系后选择一张行动卡查看详情。";
      this.actionDetailFlavor.dataset.tooltip = "";
      this.actionDetailContext.textContent = "这里会显示当前行动聚焦的生态位、谱系或文明方向。";
      this.actionDetailContext.dataset.tooltip = "";
      this.actionForecast.innerHTML = `
        <div class="action-forecast-head">
          <span class="action-block-label">回合预演</span>
          <span class="action-forecast-subtle">先看趋势，再决定是否执行</span>
        </div>
        <div class="action-forecast-grid">
          <article class="action-block action-block-forecast"><ul><li>载入星系后即可预览本回合结算趋势。</li></ul></article>
        </div>
      `;
      this.actionDetailPositive.innerHTML = "<li>暂无数据</li>";
      this.actionDetailNegative.innerHTML = "<li>暂无数据</li>";
      this.actionConfirm.disabled = true;
      this.actionList.innerHTML = "";
      this.feedbackTrackers.innerHTML = "";
      this.feedbackList.innerHTML = "";
      this.evolutionModal.dataset.open = "false";
      this.evolutionModal.setAttribute("aria-hidden", "true");
      this.evolutionModalContent.innerHTML = "";
      this.evolutionCanvasView.initialized = false;
      this.evolutionCanvasView.dragging = false;
      this.actionMeta.textContent = "当前星球、环境与生物会共同发出 5 张世界响应卡";
      this.actionGenerator.textContent = "状态驱动发牌";
      return;
    }

    const ended = gameplayState.status !== "active";
    const selectedAction = gameplayState.actions.find((action) => action.id === selectedActionId) ?? gameplayState.actions[0] ?? null;
    const selectedLineage = gameplayState.lineages.find((lineage) => lineage.id === selectedLineageId) ?? null;
    this.gameStage.textContent = gameplayState.stageLabel;
    this.gameTurn.textContent = `第 ${gameplayState.turn} 回合`;
    this.gameTarget.textContent = gameplayState.targetPlanetName;
    this.gameObjective.textContent = gameplayState.objectiveLabel;
    this.gameObjective.dataset.tooltip = gameplayState.objectiveTooltip ?? "";
    this.gameOutcome.textContent = gameplayState.lastOutcome;
    this.gameOutcome.dataset.state = gameplayState.status;
    this.drawerGameStage.textContent = gameplayState.stageLabel;
    this.drawerGameTurn.textContent = `第 ${gameplayState.turn} 回合`;
    this.drawerGameTarget.textContent = gameplayState.targetPlanetName;
    this.drawerGameObjective.textContent = gameplayState.objectiveLabel;
    this.drawerGameObjective.dataset.tooltip = gameplayState.objectiveTooltip ?? "";
    this.drawerGameOutcome.textContent = gameplayState.lastOutcome;
    this.drawerGameOutcome.dataset.state = gameplayState.status;
    this.worldHeadline.textContent = gameplayState.worldModel.headline;
    this.worldHeadline.dataset.tooltip = buildGameplayTextTooltip(gameplayState.worldModel.headline);
    this.worldDetail.textContent = gameplayState.worldModel.detail ?? `${gameplayState.worldModel.ecosystem.detail} ${gameplayState.worldModel.civilization.detail}`;
    this.worldDetail.dataset.tooltip = buildGameplayTextTooltip(this.worldDetail.textContent);

    this.worldNiches.innerHTML = gameplayState.worldModel.ecosystem.niches
      .slice(0, 4)
      .map(
        (niche) => `
          <article class="world-chip world-chip-${niche.status}" data-tooltip="${escapeHtml(`${getGameplayGlossaryTooltip("niche", niche.key)} ${niche.summary}`.trim())}">
            <span class="world-chip-label"${tooltipAttr(getGameplayGlossaryTooltip("niche", niche.key))}>${niche.label}</span>
            <strong>${niche.score}</strong>
            <span class="world-chip-meta"${tooltipAttr(getGameplayGlossaryTooltip("nicheStatus", niche.status))}>${niche.statusLabel}</span>
          </article>
        `,
      )
      .join("");

    const visibleSpecies = gameplayState.lineages
      .filter((lineage) => !lineage.extinct && (lineage.population ?? 0) > 0)
      .sort((left, right) => (right.population ?? 0) - (left.population ?? 0) || (right.score ?? 0) - (left.score ?? 0));
    const hasOpenLineageModal = Boolean(selectedLineageId);
    const modalSelectedLineage = hasOpenLineageModal
      ? visibleSpecies.find((lineage) => lineage.id === selectedLineage?.id) ?? visibleSpecies[0] ?? null
      : null;

    const lineageFocus = modalSelectedLineage ?? visibleSpecies[0] ?? null;
    const totalVisiblePopulation = visibleSpecies.reduce((sum, lineage) => sum + (lineage.population ?? 0), 0);
    this.worldLineages.innerHTML = visibleSpecies.length
      ? `
          <article class="lineage-summary-card">
            <div class="lineage-head">
              <strong>现存物种树</strong>
              <span>${visibleSpecies.length} 种 · 总种群 ${totalVisiblePopulation}</span>
            </div>
            <p>情报面板只保留概览，完整物种分化关系改为弹窗查看。树图里圆越大代表种群越大，越往右代表分支和进化越深。</p>
            <div class="lineage-summary-metrics">
              <article><span>领跑物种</span><strong>${visibleSpecies[0]?.name ?? "尚未形成"}</strong></article>
              <article><span>最高进化</span><strong>L${Math.max(...visibleSpecies.map((lineage) => lineage.evolutionLevel ?? 0), 0)}</strong></article>
              <article><span>最大分支深度</span><strong>${Math.max(...visibleSpecies.map((lineage) => lineage.lineageDepth ?? 0), 0)}</strong></article>
            </div>
            <div class="lineage-tags">
              ${visibleSpecies
                .slice(0, 6)
                .map(
                  (lineage) =>
                    tooltipChip(
                      `${lineage.name} · ${lineage.population ?? 0}`,
                      buildGameplayTextTooltip(`${lineage.summary} ${lineage.foodChainSummary ?? ""}`),
                    ),
                )
                .join("")}
            </div>
            <button class="lineage-tree-button" type="button" data-lineage-id="${lineageFocus?.id ?? ""}">打开物种树</button>
          </article>
        `
      : `<article class="lineage-card lineage-card-empty"><p>${gameplayState.worldModel.lineages.detail}</p></article>`;

    this.civilizationStatus.textContent = gameplayState.worldModel.civilization.statusLabel;
    this.civilizationStatus.dataset.tooltip = getGameplayGlossaryTooltip("civilizationStatus", gameplayState.worldModel.civilization.statusLabel);
    this.civilizationMilestone.textContent = gameplayState.worldModel.civilization.milestone;
    this.civilizationMilestone.dataset.tooltip = buildGameplayTextTooltip(gameplayState.worldModel.civilization.milestone);
    this.civilizationTraits.innerHTML = gameplayState.worldModel.civilization.traits
      .map((trait) => `<span class="world-tag"${tooltipAttr(getGameplayGlossaryTooltip("trait", trait))}>${trait}</span>`)
      .join("");
    this.civilizationMetrics.innerHTML = gameplayState.worldModel.civilization.metrics
      .map(
        (metric) => `
          <article class="civilization-metric" data-tooltip="${escapeHtml(getGameplayGlossaryTooltip("civilizationMetric", metric.label))}">
            <span${tooltipAttr(getGameplayGlossaryTooltip("civilizationMetric", metric.label))}>${metric.label}</span>
            <strong>${metric.value}</strong>
          </article>
        `,
      )
      .join("");
    this.trendChart.innerHTML = renderTrendChartSvg(gameplayState.telemetry.trendSeries);
    this.trendLegend.innerHTML = gameplayState.telemetry.trendSeries
      .map(
        (series) => `
          <article class="chart-legend-item" data-tooltip="${escapeHtml(getGameplayGlossaryTooltip("chart", series.label))}">
            <span class="chart-swatch" style="--swatch:${series.color}"></span>
            <div>
              <strong${tooltipAttr(getGameplayGlossaryTooltip("chart", series.label))}>${series.label}</strong>
              <span>${series.latest}${series.unit}</span>
            </div>
          </article>
        `,
      )
      .join("");
    this.compositionChart.innerHTML = renderDonutChartSvg(
      gameplayState.telemetry.composition,
      gameplayState.telemetry.compositionCenterLabel,
      gameplayState.telemetry.compositionCenterValue,
    );
    this.compositionLegend.innerHTML = gameplayState.telemetry.composition
      .map(
        (segment) => `
          <article class="chart-legend-item chart-legend-item-wide" data-tooltip="${escapeHtml(getGameplayGlossaryTooltip("niche", segment.key))}">
            <span class="chart-swatch" style="--swatch:${segment.color}"></span>
            <div>
              <strong${tooltipAttr(getGameplayGlossaryTooltip("niche", segment.key))}>${segment.label}</strong>
              <span${tooltipAttr(getGameplayGlossaryTooltip("nicheStatus", gameplayState.worldModel.ecosystem.niches.find((niche) => niche.key === segment.key)?.status ?? ""))}>${segment.share}% · ${segment.statusLabel}</span>
            </div>
          </article>
        `,
      )
      .join("");
    this.historyList.innerHTML = gameplayState.worldModel.historyEntries
      .slice(0, 4)
      .map(
        (entry) => `
          <article class="history-entry" data-tooltip="${escapeHtml(buildGameplayTextTooltip(`${entry.title} ${entry.detail}`))}">
            <span class="history-turn">T${entry.turn} · ${entry.era}</span>
            <strong${tooltipAttr(buildGameplayTextTooltip(entry.title))}>${entry.title}</strong>
            <p${tooltipAttr(buildGameplayTextTooltip(entry.detail))}>${entry.detail}</p>
          </article>
        `,
      )
      .join("");

    const guideMarkup = gameplayState.parameterGuides
      .map((guide) => renderParameterGuide(guide))
      .join("");
    this.gameParameters.innerHTML = guideMarkup;
    this.drawerGameParameters.innerHTML = guideMarkup;
    this.actionMeta.textContent = ended
      ? `${gameplayState.resultTitle} · 本局已结束`
      : gameplayState.turn <= 10
        ? `塑形期内只会收到星球与环境响应卡；第 10 回合末会直接点燃 10 支生命萌芽`
      : "每回合会收到 5 张世界响应卡；低阶物种主要通过生命进化牌推动分化，高阶智慧生物和文明成熟后才会主动发牌";
    this.actionGenerator.textContent = gameplayState.generatorSpaceLabel;
    this.feedbackTrackers.innerHTML = `
      <article class="feedback-tracker" data-state="${gameplayState.trackers.momentum >= 6 ? "positive" : "neutral"}" data-tooltip="${escapeHtml(getGameplayGlossaryTooltip("feedbackTracker", "发展势头"))}">
        <span${tooltipAttr(getGameplayGlossaryTooltip("feedbackTracker", "发展势头"))}>发展势头</span>
        <strong>${gameplayState.trackers.momentum} / 10</strong>
        <em>${describeTrackerState("momentum", gameplayState.trackers.momentum)}</em>
      </article>
      <article class="feedback-tracker" data-state="${gameplayState.trackers.instability >= 6 ? "warning" : "neutral"}" data-tooltip="${escapeHtml(getGameplayGlossaryTooltip("feedbackTracker", "失衡压力"))}">
        <span${tooltipAttr(getGameplayGlossaryTooltip("feedbackTracker", "失衡压力"))}>失衡压力</span>
        <strong>${gameplayState.trackers.instability} / 10</strong>
        <em>${describeTrackerState("instability", gameplayState.trackers.instability)}</em>
      </article>
    `;
    this.feedbackList.innerHTML = gameplayState.turnFeedback.length
      ? gameplayState.turnFeedback
          .map(
            (entry) => `
              <article class="feedback-entry" data-state="${entry.state ?? "neutral"}">
                <strong>${entry.title}</strong>
                <p>${entry.detail}</p>
              </article>
            `,
          )
          .join("")
      : `<article class="feedback-entry" data-state="neutral"><strong>当前平稳</strong><p>本回合还没有形成明显的系统红利或危机。</p></article>`;

    if (ended) {
      this.actionDetail.dataset.state = gameplayState.status;
      this.actionDetailTitle.textContent = gameplayState.resultTitle;
      this.actionDetailTitle.dataset.tooltip = buildGameplayTextTooltip(gameplayState.resultTitle);
      this.actionDetailFlavor.textContent = gameplayState.resultDescription;
      this.actionDetailFlavor.dataset.tooltip = buildGameplayTextTooltip(gameplayState.resultDescription);
      this.actionDetailContext.textContent = gameplayState.resultContext ?? gameplayState.worldModel.civilization.milestone;
      this.actionDetailContext.dataset.tooltip = buildGameplayTextTooltip(gameplayState.resultContext ?? gameplayState.worldModel.civilization.milestone);
      this.actionForecast.innerHTML = `
        <div class="action-forecast-head">
          <span class="action-block-label">回合预演</span>
          <span class="action-forecast-subtle">本局结束</span>
        </div>
        <div class="action-forecast-grid">
          <article class="action-block action-block-forecast"><ul><li>终局已锁定，不再生成下一回合预演。</li></ul></article>
        </div>
      `;
      this.actionDetailPositive.innerHTML = `<li>${gameplayState.lastOutcome}</li>`;
      this.actionDetailNegative.innerHTML = "<li>本局已结束</li>";
      this.actionConfirm.disabled = true;
      this.actionConfirm.textContent = "本局结束";
      this.actionList.innerHTML = "";
      return;
    }

    this.actionDetail.dataset.state = "active";
    this.actionDetailTitle.textContent = selectedAction?.title ?? "未选择行动";
    this.actionDetailTitle.dataset.tooltip = buildGameplayTextTooltip(selectedAction?.title);
    this.actionDetailFlavor.textContent = selectedAction?.flavor ?? "请选择一张行动卡。";
    this.actionDetailFlavor.dataset.tooltip = buildGameplayTextTooltip(selectedAction?.flavor);
    this.actionDetailContext.textContent = selectedAction?.contextSummary ?? "请选择一张行动卡。";
    this.actionDetailContext.dataset.tooltip = buildGameplayTextTooltip(selectedAction?.contextSummary);
    this.actionForecast.innerHTML = preview
      ? `
        <div class="action-forecast-head">
          <span class="action-block-label">回合预演</span>
          <span class="action-forecast-subtle">${preview.outcomeLabel} · 结算后进入 T${preview.nextTurn}</span>
        </div>
        <div class="action-forecast-grid">
          <article class="action-block action-block-forecast">
            <span class="action-block-label">环境趋势</span>
            <ul>
              ${preview.environmentEntries
                .slice(0, 4)
                .map(
                  (entry) => `<li data-state="${entry.state}">${entry.label} ${entry.trendLabel}，结算后 ${entry.nextValue}${entry.unit}（牌面 ${previewDeltaLabel(entry.actionDelta, entry.unit)} · 系统 ${previewDeltaLabel(entry.responseDelta, entry.unit)} · 净 ${previewDeltaLabel(entry.delta, entry.unit)}）· ${entry.outcomeLabel}</li>`,
                )
                .join("")}
            </ul>
          </article>
          <article class="action-block action-block-forecast">
            <span class="action-block-label">种群与系统</span>
            <ul>
              ${preview.lineageEntries
                .map((entry) => `<li data-state="${entry.state}">${entry.name} 种群 ${previewDeltaLabel(entry.delta)}，结算后 ${entry.nextPopulation} · ${entry.detail}</li>`)
                .join("")}
              ${preview.trackerEntries
                .map((entry) => `<li data-state="${entry.delta > 0 && entry.key === "instability" ? "warning" : entry.delta > 0 ? "positive" : "neutral"}">${entry.label} ${previewDeltaLabel(entry.delta, " / 10")}，结算后 ${entry.nextValue} / 10</li>`)
                .join("")}
            </ul>
          </article>
        </div>
      `
      : `
        <div class="action-forecast-head">
          <span class="action-block-label">回合预演</span>
          <span class="action-forecast-subtle">先看趋势，再决定是否执行</span>
        </div>
        <div class="action-forecast-grid">
          <article class="action-block action-block-forecast"><ul><li>选择一张世界响应卡后，即可预览环境、种群和系统反馈的变化趋势。</li></ul></article>
        </div>
      `;
    this.actionDetailPositive.innerHTML = (selectedAction?.positiveEffects ?? ["暂无收益"]).map((entry) => `<li>${entry}</li>`).join("");
    this.actionDetailNegative.innerHTML = (selectedAction?.negativeEffects ?? ["暂无代价"]).map((entry) => `<li>${entry}</li>`).join("");
    this.actionConfirm.disabled = !selectedAction;
    this.actionConfirm.textContent = selectedAction ? `确认执行` : "选择行动";
    this.actionList.innerHTML = gameplayState.actions
      .map(
        (action) => `
          <button class="action-card ${action.id === selectedAction?.id ? "is-selected" : ""}" type="button" data-action-id="${action.id}" data-tooltip="${escapeHtml(buildGameplayTextTooltip(`${action.title} ${action.cardSubtitle} ${action.contextSummary}`))}">
            <div class="action-card-head">
              <span class="action-card-source ${actionSourceClass(action.cardSourceKey)}">${action.cardSourceLabel ?? "世界"}</span>
            </div>
            <strong${tooltipAttr(buildGameplayTextTooltip(action.title))}>${action.title}</strong>
            <span class="action-card-subtitle"${tooltipAttr(buildGameplayTextTooltip(action.cardSubtitle))}>${action.cardSubtitle}</span>
            <div class="action-card-effects">${renderActionEffectChips(action)}</div>
          </button>
        `,
      )
      .join("");
    const willOpenLineageModal = hasOpenLineageModal && modalSelectedLineage;
    const wasOpenLineageModal = this.evolutionModal.dataset.open === "true";
    this.evolutionModal.dataset.open = willOpenLineageModal ? "true" : "false";
    this.evolutionModal.setAttribute("aria-hidden", willOpenLineageModal ? "false" : "true");
    this.evolutionModalContent.innerHTML = willOpenLineageModal ? renderEvolutionTreeModal(visibleSpecies, modalSelectedLineage) : "";
    if (willOpenLineageModal) {
      requestAnimationFrame(() => this.fitEvolutionCanvasView(!wasOpenLineageModal));
    } else {
      this.evolutionCanvasView.initialized = false;
      this.evolutionCanvasView.dragging = false;
    }
  }

  syncViewportHeight() {
    if (this.viewportElement.querySelector("canvas")) {
      this.viewportElement.style.minHeight = "";
    }
  }

  setViewMode(mode, theme) {
    this.rootElement.dataset.mode = mode;
    if (!theme) {
      return;
    }

    document.documentElement.style.setProperty("--planet-bg-top", theme.backgroundTop);
    document.documentElement.style.setProperty("--planet-bg-bottom", theme.backgroundBottom);
  }

  renderSystem(system, mode, selectedPlanetIndex) {
    this.systemName.textContent = system.name;
    this.systemMode.textContent = system.mode === "solar" ? "太阳系模板" : "随机星系";
    this.systemCard.classList.toggle("is-focus", mode === "system");
    this.planetCard.classList.toggle("is-focus", mode === "planet");

    this.systemMeta.innerHTML = `
      <div>
        <dt>恒星</dt>
        <dd>${system.star.typeLabel}</dd>
      </div>
      <div>
        <dt>${helpTerm("光度", "L☉ 表示以太阳光度为 1 的恒星亮度单位。光度越高，宜居带通常越外移，近距离行星更容易过热。")}</dt>
        <dd>${system.star.luminosity} ${helpTerm("L☉", "太阳光度单位。1 L☉ = 太阳当前输出亮度。")}</dd>
      </div>
      <div>
        <dt>${helpTerm("宜居带", "理论上更容易维持液态水的轨道范围。处在带内不一定宜居，但整颗星球的生机通常更高。")}</dt>
        <dd>${system.star.habitableZone.inner} - ${system.star.habitableZone.outer} ${helpTerm("AU", "天文单位。1 AU 约等于地球到太阳的平均距离。轨道距离越大，恒星辐照通常越弱。")}</dd>
      </div>
      <div>
        <dt>${helpTerm("冰线", "星系中挥发物更容易凝结成冰的距离。冰线外的行星更容易积累水冰与气体。")}</dt>
        <dd>${system.frostLineAU} ${helpTerm("AU", "天文单位。1 AU 约等于地球到太阳的平均距离。")}</dd>
      </div>
      <div>
        <dt>${helpTerm("恒星年龄", "Gyr 表示十亿年。恒星越年轻通常活动越剧烈，辐射和磁暴更容易破坏大气稳定。")}</dt>
        <dd>${system.star.ageGyr} ${helpTerm("Gyr", "十亿年单位。1 Gyr = 10 亿年。")}</dd>
      </div>
      <div>
        <dt>${helpTerm("行星数", "当前星系内可观测的主要行星数量。更多行星会带来更复杂的引力结构和环境影响。")}</dt>
        <dd>${system.planets.length}</dd>
      </div>
      <div>
        <dt>${helpTerm("玩家母星", "本局玩家的起始星球。现在总览里会用名称牌高亮，而不是外圈光环。")}</dt>
        <dd>${system.occupiedPlanetName}</dd>
      </div>
    `;

    this.planetList.innerHTML = system.planets
      .map(
        (planet, index) => `
          <article
            class="planet-chip ${planetTagClass(planet.kind)} ${index === system.occupiedPlanetIndex ? "is-home" : ""} ${index === selectedPlanetIndex ? "is-selected" : ""}"
            data-planet-index="${index}"
          >
            <strong>${planet.name}</strong>
            <span>${planet.orbitAU} AU</span>
            <span>${planet.moonCount} 卫星 · ${yesNo(planet.ring, "有星环", "无星环")}</span>
            <span>${index === system.occupiedPlanetIndex ? "玩家母星" : "点击观察"}</span>
          </article>
        `,
      )
      .join("");
  }

  renderPlanet(system, planet, isOccupiedPlanet, gameplayState = null) {
    const env = planet.environment;
    const formLabel = planetFormLabel(planet);
    const occupiedGuideSet = null;
    const evolutionLabel =
      gameplayState && isOccupiedPlanet
        ? gameplayState.turn <= 10
          ? "塑形中"
          : `10 支萌芽 · ${gameplayState.worldModel.ecosystem.dominantNiche.label} 主导`
        : null;
    const gameplaySuffix =
      gameplayState && isOccupiedPlanet
        ? ` 当前阶段为${gameplayState.stageLabel}，回合推进到第 ${gameplayState.turn} 回合，目标是${gameplayState.objectiveLabel}。`
        : "";

    this.planetSummary.textContent = isOccupiedPlanet
      ? `玩家本局出生在 ${planet.name}。它是一颗 ${planet.typeLabel}，形态属于${formLabel}，当前呈现 ${planet.visuals.descriptor}。虽然你只会落在这一颗星球上，但它的环境仍然受整套 ${system.name} 引力结构支配。${gameplaySuffix}`
      : `当前正在观察 ${planet.name}。它是一颗 ${planet.typeLabel}，形态属于${formLabel}，当前呈现 ${planet.visuals.descriptor}。你不能在这里开局，但它仍然完整参与 ${system.name} 的轨道与引力系统。`;

    this.planetFactors.innerHTML = `
      <span class="factor">${helpTerm(`恒星辐照 ${env.stellarFlux}x`, "相对地球所受恒星能量的倍数。越高越热，越低越冷，也会影响液态水和气候。")}</span>
      <span class="factor">${helpTerm(`巨行星影响 ${env.giantInfluence}/10`, "附近巨行星对该星球轨道与环境的综合扰动。高时可能增加潮汐与轨道压力，也可能提供外侧屏障。")}</span>
      <span class="factor">${helpTerm(`轨道稳定 ${env.orbitalStability}/10`, "轨道越稳定，长期气候越容易维持。稳定度低会削弱整颗星球的生机。")}</span>
      <span class="factor">${helpTerm(`潮汐加热 ${env.tidalHeating}/10`, "由偏心轨道和邻近天体拉扯带来的内部加热。适量可提升地质活动，过高会带来环境极端化。")}</span>
      <span class="factor">${helpTerm(`轰击风险 ${env.bombardmentRisk}/10`, "遭遇碎片、彗星或小天体撞击的风险。高风险会破坏大气与生态稳定。")}</span>
      <span class="factor">${planet.moonCount} 颗卫星</span>
      <span class="factor">${yesNo(planet.ring, "存在星环", "无星环")}</span>
      <span class="factor">${env.lifeLabel}</span>
      ${gameplayState && isOccupiedPlanet ? `<span class="factor factor-accent">阶段 ${gameplayState.stageLabel}</span>` : ""}
      ${gameplayState && isOccupiedPlanet ? `<span class="factor factor-accent">回合 ${gameplayState.turn}</span>` : ""}
      ${gameplayState && isOccupiedPlanet ? `<span class="factor factor-accent">生命演化 ${evolutionLabel}</span>` : ""}
      ${gameplayState && isOccupiedPlanet ? `<span class="factor factor-accent">文明状态 ${gameplayState.worldModel.civilization.statusLabel}</span>` : ""}
    `;

    this.planetStats.innerHTML = `
      <div><dt>${helpTerm("星球形态", "对这颗星球当前主导物质状态的概括性描述，例如气态巨行星、液态海洋星、冰壳固态星或岩质固态星。它不是严格科学分类，而是面向玩法和观察体验的读取。")}</dt><dd>${formLabel}</dd></div>
      <div><dt>气候带</dt><dd>${env.climateLabel}</dd></div>
      <div><dt>${helpTerm("轨道距离", "行星与恒星的平均距离。距离越远通常越冷，但也会和恒星光度一起决定实际环境。")}</dt><dd>${planet.orbitAU} ${helpTerm("AU", "天文单位。1 AU 约等于地球到太阳的平均距离。")}</dd></div>
      <div><dt>${helpTerm("表观温度", buildParameterGuideTooltip("temperatureC", env.temperatureC, "综合温室效应、潮汐加热和轨道条件后的估算温度。它更接近你在地表会遇到的整体环境。", occupiedGuideSet))}</dt><dd>${formatSigned(env.temperatureC, "°C")}</dd></div>
      <div><dt>${helpTerm("平衡温度", "只考虑恒星辐照和反照率、不考虑温室效应时的理论温度。可以用来判断大气的增温作用。")}</dt><dd>${formatSigned(env.equilibriumTempC, "°C")}</dd></div>
      <div><dt>${helpTerm("水量", buildParameterGuideTooltip("water", env.water, "0 到 10 的环境评分，不是绝对海洋体积。数值越高，越容易形成海洋、冰层或稳定水循环。", occupiedGuideSet))}</dt><dd>${env.water} / 10</dd></div>
      <div><dt>${helpTerm("大气", buildParameterGuideTooltip("atmosphere", env.atmosphere, "0 到 10 的大气保留与循环评分。更高通常意味着更强的温室、气候缓冲和云层。", occupiedGuideSet))}</dt><dd>${env.atmosphere} / 10</dd></div>
      <div><dt>${helpTerm("地质活性", buildParameterGuideTooltip("geology", env.geology, "0 到 10 的内部活跃度评分。高地质活性会影响火山、板块活动和长期碳循环。", occupiedGuideSet))}</dt><dd>${env.geology} / 10</dd></div>
      <div><dt>${helpTerm("磁场稳定", buildParameterGuideTooltip("magneticField", env.magneticField, "0 到 10 的磁场保护评分。磁场越稳，越能抵御恒星风剥离大气和表面辐射。", occupiedGuideSet))}</dt><dd>${env.magneticField} / 10</dd></div>
      <div><dt>${helpTerm("生机", buildParameterGuideTooltip("lifePotential", env.lifePotential, "0 到 10 的综合生存评分，受温度、水、大气、磁场和轨道稳定共同影响。", occupiedGuideSet))}</dt><dd>${env.lifePotential} / 10</dd></div>
      ${gameplayState && isOccupiedPlanet ? `<div><dt>生命演化</dt><dd>${evolutionLabel}</dd></div>` : ""}
      ${gameplayState && isOccupiedPlanet ? `<div><dt>主导生态位</dt><dd>${gameplayState.worldModel.ecosystem.dominantNiche.label}</dd></div>` : ""}
      ${gameplayState && isOccupiedPlanet ? `<div><dt>领跑谱系</dt><dd>${gameplayState.worldModel.lineages.dominantLineages[0]?.name ?? "尚未形成"}</dd></div>` : ""}
      ${gameplayState && isOccupiedPlanet ? `<div><dt>文明状态</dt><dd>${gameplayState.worldModel.civilization.statusLabel}</dd></div>` : ""}
      <div><dt>${helpTerm("重力", "以地球重力 g 为基准。重力越高越利于保住大气，但也会改变生物体型与环境压力。")}</dt><dd>${env.gravityEarth} ${helpTerm("g", "地球表面重力加速度单位。1 g 约等于地球标准重力。")}</dd></div>
      <div><dt>卫星数量</dt><dd>${planet.moonCount}</dd></div>
      <div><dt>星环</dt><dd>${yesNo(planet.ring, "存在", "无")}</dd></div>
      <div><dt>${helpTerm("公转周期", "绕恒星一周所需时间。周期越长，季节与长期气候节律也会更慢。")}</dt><dd>${planet.orbitalPeriodYears} 年</dd></div>
      <div><dt>${helpTerm("轨道偏心率", "轨道椭圆程度。越接近 0 越圆，越高代表远日点与近日点温差更明显。")}</dt><dd>${planet.eccentricity}</dd></div>
      ${gameplayState && isOccupiedPlanet ? `<div><dt>当前目标</dt><dd>${gameplayState.objectiveLabel}</dd></div>` : ""}
    `;
  }

  applyTheme(theme) {
    document.documentElement.style.setProperty("--bg-top", theme.backgroundTop);
    document.documentElement.style.setProperty("--bg-bottom", theme.backgroundBottom);
    document.documentElement.style.setProperty("--accent", theme.accent);
    document.documentElement.style.setProperty("--panel-line", "color-mix(in srgb, var(--accent) 28%, transparent)");
    document.documentElement.style.setProperty("--planet-bg-top", theme.backgroundTop);
    document.documentElement.style.setProperty("--planet-bg-bottom", theme.backgroundBottom);
  }

  showRendererFallback() {
    this.viewportElement.innerHTML = `
      <div class="fallback">
        <strong>当前环境无法初始化 WebGL。</strong>
        <span>系统和行星公式仍然正常运行，换到支持 WebGL 的浏览器后会显示整套 3D 星系、行星、卫星与星环。</span>
      </div>
    `;
  }
}
