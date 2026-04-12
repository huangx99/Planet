import { randomSeedString } from "../core/random.js";
import { createStarSystem } from "../domain/system/createStarSystem.js";
import { createAstronomicalClockState, formatAstronomicalClock } from "../domain/system/astronomicalClock.js";
import { applyGameplayAction, createGameplayPlanetSnapshot, createGameplayPreview, createGameplayState } from "../domain/gameplay/gameplayState.js";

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
    this.selectedLineageId = null;
    this.isApplyingAction = false;
  }

  start() {
    this.view.bindEvents({
      onSubmitSeed: (seed) => this.applySeed(seed),
      onRandomSeed: () => this.applySeed(randomSeedString()),
      onSelectMode: (mode) => this.setMode(mode),
      onSelectPlanet: (index) => this.selectPlanet(index),
      onSelectAction: (actionId) => this.previewAction(actionId),
      onConfirmAction: () => this.applySelectedAction(),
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
    if (!this.system || !this.gameplayState || !this.selectedActionId || this.gameplayState.status !== "active") {
      return null;
    }

    return createGameplayPreview(
      this.system,
      this.gameplayState,
      this.selectedActionId,
    );
  }

  applySeed(seedInput) {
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
    if (!this.gameplayState?.actions?.some((action) => action.id === actionId)) {
      return;
    }

    this.selectedActionId = actionId;
    this.view.renderGameplay(this.gameplayState, this.getGameplaySelections(), this.getGameplayPreview());
  }

  async applySelectedAction() {
    if (!this.system || !this.gameplayState || !this.selectedActionId || this.isApplyingAction) {
      return;
    }

    this.isApplyingAction = true;

    try {
      this.gameplayState = await applyGameplayAction(
        this.system,
        this.gameplayState,
        this.selectedActionId,
      );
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
    } finally {
      this.isApplyingAction = false;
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
    } else if (!actions.some((action) => action.id === this.selectedActionId)) {
      this.selectedActionId = actions[0].id;
    }

    if (this.selectedLineageId && !lineages.some((lineage) => lineage.id === this.selectedLineageId)) {
      this.selectedLineageId = null;
    }
  }

  getGameplaySelections() {
    return {
      selectedActionId: this.selectedActionId,
      selectedLineageId: this.selectedLineageId,
    };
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
