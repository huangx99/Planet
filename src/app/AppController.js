import { randomSeedString } from "../core/random.js";
import { createStarSystem } from "../domain/system/createStarSystem.js";
import { createAstronomicalClockState, formatAstronomicalClock } from "../domain/system/astronomicalClock.js";
import {
  advanceGameplaySimulation,
  applyGameplayAction,
  createGameplayPlanetSnapshot,
  createGameplayPreview,
  createGameplayState,
  refreshGameplayMarket,
  toggleGameplayActionLock,
} from "../domain/gameplay/gameplayState.js";

export class AppController {
  constructor({ view, renderer }) {
    this.view = view;
    this.renderer = renderer;
    this.system = null;
    this.mode = "system";
    this.selectedPlanetIndex = 0;
    this.clockState = null;
    this.clockStartTime = 0;
    this.clockFrame = 0;
    this.gameplayState = null;
    this.selectedActionId = null;
    this.selectedActionIds = [];
    this.selectedLineageId = null;
    this.isApplyingAction = false;
    this.simulationPlaybackTimer = 0;
    this.simulationSpeedIndex = 0;
  }

  start() {
    this.view.bindEvents({
      onSubmitSeed: (seed) => this.applySeed(seed),
      onRandomSeed: () => this.applySeed(randomSeedString()),
      onSelectMode: (mode) => this.setMode(mode),
      onSelectPlanet: (index) => this.selectPlanet(index),
      onSelectAction: (actionId) => this.previewAction(actionId),
      onConfirmAction: () => this.applySelectedAction(),
      onRefreshActionMarket: () => this.refreshActionMarket(),
      onToggleActionLock: (actionId) => this.toggleActionLock(actionId),
      onCycleSimulationSpeed: () => this.cycleSimulationSpeed(),
      onOpenEvolutionTree: (lineageId) => this.openEvolutionTree(lineageId),
      onCloseEvolutionTree: () => this.closeEvolutionTree(),
    });

    this.renderer.onResize = () => this.view.syncViewportHeight();
    this.renderer.onPlanetActivate = (index) => this.selectPlanet(index);
    this.view.syncViewportHeight();
    this.view.setSessionStarted(false);
    this.view.renderAstronomicalClock({
      epoch: "待机",
      stellarTime: "载入星系后开始计时",
      detail: "输入 0 进入太阳系，或输入任意种子生成随机星系",
      annotation: "载入后种子锁定，天文时间按当前观察星球快速流逝",
    });
    this.view.renderGameplay(null);
  }

  getGameplayPreview() {
    if (
      !this.system ||
      !this.gameplayState ||
      !this.selectedActionId ||
      this.gameplayState.status !== "active" ||
      this.gameplayState.phase === "simulating"
    ) {
      return null;
    }

    return createGameplayPreview(
      this.system,
      this.gameplayState,
      this.selectedActionId,
    );
  }

  applySeed(seedInput) {
    this.stopSimulationPlayback();
    const normalizedSeed = String(seedInput ?? "").trim() || randomSeedString();
    this.system = createStarSystem(normalizedSeed);
    this.mode = "system";
    this.selectedPlanetIndex = this.system.occupiedPlanetIndex;
    this.gameplayState = createGameplayState(this.system);
    this.syncSelections();
    const selectedPlanet = createGameplayPlanetSnapshot(this.system, this.system.planets[this.selectedPlanetIndex], this.gameplayState);

    this.view.setSessionStarted(true);
    this.view.setSeedValue(this.system.inputSeed);
    this.view.renderSystem(this.system, this.mode, this.selectedPlanetIndex);
    this.view.renderPlanet(this.system, selectedPlanet, this.selectedPlanetIndex === this.system.occupiedPlanetIndex, this.gameplayState);
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
    this.view.applyTheme(selectedPlanet.visuals.theme);
    this.view.setViewMode(this.mode, selectedPlanet.visuals.theme);
    this.resetAstronomicalClock(selectedPlanet);

    if (this.renderer.isReady()) {
      this.renderer.applySystem(this.system);
      this.renderer.setFocusPlanet(this.system, selectedPlanet);
      this.renderer.setMode(this.mode);
    } else {
      this.view.showRendererFallback();
    }
  }

  setMode(mode) {
    if (!this.system || (mode !== "system" && mode !== "planet")) {
      return;
    }

    this.mode = mode;
    const selectedPlanet = createGameplayPlanetSnapshot(this.system, this.system.planets[this.selectedPlanetIndex], this.gameplayState);
    this.view.renderSystem(this.system, this.mode, this.selectedPlanetIndex);
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
    this.view.setViewMode(this.mode, selectedPlanet.visuals.theme);
    if (this.renderer.isReady()) {
      this.renderer.setFocusPlanet(this.system, selectedPlanet);
      this.renderer.setMode(this.mode);
    }
  }

  selectPlanet(index) {
    if (!this.system || index < 0 || index >= this.system.planets.length) {
      return;
    }

    this.selectedPlanetIndex = index;
    this.mode = "planet";
    const selectedPlanet = createGameplayPlanetSnapshot(this.system, this.system.planets[index], this.gameplayState);
    const isOccupiedPlanet = index === this.system.occupiedPlanetIndex;

    this.view.renderSystem(this.system, this.mode, this.selectedPlanetIndex);
    this.view.renderPlanet(this.system, selectedPlanet, isOccupiedPlanet, this.gameplayState);
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
    this.view.applyTheme(selectedPlanet.visuals.theme);
    this.view.setViewMode(this.mode, selectedPlanet.visuals.theme);
    this.resetAstronomicalClock(selectedPlanet);

    if (this.renderer.isReady()) {
      this.renderer.setFocusPlanet(this.system, selectedPlanet);
      this.renderer.setMode(this.mode);
      this.renderer.setSelectedPlanet(index);
    }
  }

  previewAction(actionId) {
    if (this.gameplayState?.phase === "simulating" || !this.gameplayState?.actions?.some((action) => action.id === actionId)) {
      return;
    }

    this.selectedActionId = actionId;
    if (this.selectedActionIds.includes(actionId)) {
      this.selectedActionIds = this.selectedActionIds.filter((id) => id !== actionId);
    } else {
      this.selectedActionIds = [actionId];
    }
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
  }

  async applySelectedAction() {
    if (!this.system || !this.gameplayState || this.gameplayState.phase === "simulating" || this.isApplyingAction) {
      return;
    }

    this.isApplyingAction = true;

    try {
      const actionIds = this.selectedActionIds.length ? this.selectedActionIds : this.selectedActionId ? [this.selectedActionId] : [];
      if (!actionIds.length) {
        return;
      }

      this.gameplayState = await applyGameplayAction(
        this.system,
        this.gameplayState,
        actionIds,
      );
      const selectedPlanet = createGameplayPlanetSnapshot(this.system, this.system.planets[this.selectedPlanetIndex], this.gameplayState);
      const isOccupiedPlanet = this.selectedPlanetIndex === this.system.occupiedPlanetIndex;
      this.view.renderPlanet(this.system, selectedPlanet, isOccupiedPlanet, this.gameplayState);
      this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
      this.view.applyTheme(selectedPlanet.visuals.theme);
      this.view.setViewMode(this.mode, selectedPlanet.visuals.theme);
      if (this.renderer.isReady()) {
        this.renderer.setFocusPlanet(this.system, selectedPlanet);
      }

      if (this.gameplayState.phase === "simulating") {
        this.startSimulationPlayback();
      } else {
        this.syncSelections();
      }
    } finally {
      this.isApplyingAction = false;
    }
  }

  refreshActionMarket() {
    if (!this.system || !this.gameplayState || this.gameplayState.phase === "simulating") {
      return;
    }

    this.gameplayState = refreshGameplayMarket(this.system, this.gameplayState);
    this.syncSelections();
    const selectedPlanet = createGameplayPlanetSnapshot(this.system, this.system.planets[this.selectedPlanetIndex], this.gameplayState);
    const isOccupiedPlanet = this.selectedPlanetIndex === this.system.occupiedPlanetIndex;
    this.view.renderPlanet(this.system, selectedPlanet, isOccupiedPlanet, this.gameplayState);
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
    this.view.applyTheme(selectedPlanet.visuals.theme);
    this.view.setViewMode(this.mode, selectedPlanet.visuals.theme);
    if (this.renderer.isReady()) {
      this.renderer.setFocusPlanet(this.system, selectedPlanet);
    }
  }

  toggleActionLock(actionId) {
    if (!this.gameplayState || this.gameplayState.phase === "simulating") {
      return;
    }

    this.gameplayState = toggleGameplayActionLock(this.gameplayState, actionId);
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
  }

  startSimulationPlayback() {
    this.stopSimulationPlayback();

    const tick = () => {
      if (!this.system || !this.gameplayState || this.gameplayState.phase !== "simulating") {
        this.stopSimulationPlayback();
        return;
      }

      this.gameplayState = advanceGameplaySimulation(this.gameplayState);
      const selectedPlanet = createGameplayPlanetSnapshot(this.system, this.system.planets[this.selectedPlanetIndex], this.gameplayState);
      const isOccupiedPlanet = this.selectedPlanetIndex === this.system.occupiedPlanetIndex;
      this.view.renderPlanet(this.system, selectedPlanet, isOccupiedPlanet, this.gameplayState);
      this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), null);
      this.view.applyTheme(selectedPlanet.visuals.theme);
      this.view.setViewMode(this.mode, selectedPlanet.visuals.theme);
      if (this.renderer.isReady()) {
        this.renderer.setFocusPlanet(this.system, selectedPlanet);
      }

      if (this.gameplayState.phase === "simulating") {
        this.simulationPlaybackTimer = window.setTimeout(tick, this.getSimulationPlaybackDelay());
      } else {
        this.stopSimulationPlayback();
        this.syncSelections();
        this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
      }
    };

    this.simulationPlaybackTimer = window.setTimeout(tick, this.getSimulationPlaybackDelay());
  }

  stopSimulationPlayback() {
    if (this.simulationPlaybackTimer) {
      window.clearTimeout(this.simulationPlaybackTimer);
      this.simulationPlaybackTimer = 0;
    }
  }

  openEvolutionTree(lineageId) {
    if (!this.gameplayState?.lineages?.some((lineage) => lineage.id === lineageId)) {
      return;
    }

    this.selectedLineageId = lineageId;
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
  }

  closeEvolutionTree() {
    if (!this.selectedLineageId) {
      return;
    }

    this.selectedLineageId = null;
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
  }

  syncSelections() {
    const actions = this.gameplayState?.actions ?? [];
    const lineages = this.gameplayState?.lineages ?? [];
    if (!actions.length) {
      this.selectedActionId = null;
      this.selectedActionIds = [];
    } else if (!actions.some((action) => action.id === this.selectedActionId)) {
      this.selectedActionId = actions[0].id;
    }
    this.selectedActionIds = this.selectedActionIds.filter((actionId) => actions.some((action) => action.id === actionId));

    if (this.selectedLineageId && !lineages.some((lineage) => lineage.id === this.selectedLineageId)) {
      this.selectedLineageId = null;
    }
  }

  getGameplaySelections() {
    return {
      selectedActionId: this.selectedActionId,
      selectedActionIds: this.selectedActionIds,
      selectedLineageId: this.selectedLineageId,
      simulationSpeedMultiplier: this.getSimulationSpeedMultiplier(),
      simulationSpeedLabel: this.getSimulationSpeedLabel(),
    };
  }

  getSimulationSpeedMultiplier() {
    return [1, 2, 3][this.simulationSpeedIndex] ?? 1;
  }

  getSimulationPlaybackDelay() {
    return Math.round(3000 / this.getSimulationSpeedMultiplier());
  }

  getSimulationSpeedLabel() {
    return `${this.getSimulationSpeedMultiplier()}x`;
  }

  cycleSimulationSpeed() {
    this.simulationSpeedIndex = (this.simulationSpeedIndex + 1) % 3;
    if (!this.gameplayState) {
      return;
    }

    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
    if (this.gameplayState.phase === "simulating") {
      this.startSimulationPlayback();
    }
  }

  resetAstronomicalClock(planet) {
    if (!this.system || !planet) {
      return;
    }

    this.clockState = createAstronomicalClockState(this.system, planet);
    this.clockStartTime = performance.now();
    this.updateAstronomicalClock();
    this.startClockLoop();
  }

  updateAstronomicalClock() {
    if (!this.system || !this.clockState) {
      return;
    }

    const planet = this.system.planets[this.selectedPlanetIndex];
    const elapsedSeconds = Math.max(0, (performance.now() - this.clockStartTime) / 1000);
    this.view.renderAstronomicalClock(formatAstronomicalClock(this.clockState, planet, elapsedSeconds));
  }

  startClockLoop() {
    if (this.clockFrame) {
      cancelAnimationFrame(this.clockFrame);
    }

    const tick = () => {
      if (!this.system || !this.clockState) {
        this.clockFrame = 0;
        return;
      }

      this.updateAstronomicalClock();
      this.clockFrame = requestAnimationFrame(tick);
    };

    this.clockFrame = requestAnimationFrame(tick);
  }
}
