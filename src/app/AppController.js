import { randomSeedString } from "../core/random.js";
import { createStarSystem } from "../domain/system/createStarSystem.js";

export class AppController {
  constructor({ view, renderer }) {
    this.view = view;
    this.renderer = renderer;
    this.system = null;
    this.mode = "system";
    this.selectedPlanetIndex = 0;
  }

  start() {
    this.view.bindEvents({
      onSubmitSeed: (seed) => this.applySeed(seed),
      onRandomSeed: () => this.applySeed(randomSeedString()),
      onSelectMode: (mode) => this.setMode(mode),
      onSelectPlanet: (index) => this.selectPlanet(index),
    });

    this.renderer.onResize = () => this.view.syncViewportHeight();
    this.renderer.onPlanetActivate = (index) => this.selectPlanet(index);
    this.view.syncViewportHeight();
    this.applySeed("0");
  }

  applySeed(seedInput) {
    const normalizedSeed = String(seedInput ?? "").trim() || randomSeedString();
    this.system = createStarSystem(normalizedSeed);
    this.mode = "system";
    this.selectedPlanetIndex = this.system.occupiedPlanetIndex;
    const selectedPlanet = this.system.planets[this.selectedPlanetIndex];

    this.view.setSeedValue(this.system.inputSeed);
    this.view.renderSystem(this.system, this.mode, this.selectedPlanetIndex);
    this.view.renderPlanet(this.system, selectedPlanet, this.selectedPlanetIndex === this.system.occupiedPlanetIndex);
    this.view.applyTheme(selectedPlanet.visuals.theme);
    this.view.setViewMode(this.mode, selectedPlanet.visuals.theme);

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
    this.view.renderSystem(this.system, this.mode, this.selectedPlanetIndex);
    this.view.setViewMode(this.mode, this.system.planets[this.selectedPlanetIndex].visuals.theme);
    if (this.renderer.isReady()) {
      this.renderer.setMode(this.mode);
    }
  }

  selectPlanet(index) {
    if (!this.system || index < 0 || index >= this.system.planets.length) {
      return;
    }

    this.selectedPlanetIndex = index;
    this.mode = "planet";
    const selectedPlanet = this.system.planets[index];
    const isOccupiedPlanet = index === this.system.occupiedPlanetIndex;

    this.view.renderSystem(this.system, this.mode, this.selectedPlanetIndex);
    this.view.renderPlanet(this.system, selectedPlanet, isOccupiedPlanet);
    this.view.applyTheme(selectedPlanet.visuals.theme);
    this.view.setViewMode(this.mode, selectedPlanet.visuals.theme);

    if (this.renderer.isReady()) {
      this.renderer.setFocusPlanet(this.system, selectedPlanet);
      this.renderer.setMode(this.mode);
      this.renderer.setSelectedPlanet(index);
    }
  }
}
