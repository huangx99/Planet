import { clamp, remap, roundTo } from "../../core/math.js";
import { derivePlanetVisualProfile } from "./planetVisuals.js";

function averageMetric(values) {
  if (!values.length) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function buildPlanetRenderState(planet, gameplayState, visuals) {
  const environment = planet.environment;
  const worldModel = gameplayState?.worldModel ?? null;
  const trackers = gameplayState?.trackers ?? {};
  const civilization = gameplayState?.civilization ?? {};
  const activeLineages = worldModel?.lineages?.activeCount ?? 0;
  const momentum = clamp((trackers.momentum ?? 0) / 10, 0, 1);
  const instability = clamp((trackers.instability ?? 0) / 10, 0, 1);
  const magneticField = clamp(environment.magneticField / 10, 0, 1);
  const atmosphere = clamp(environment.atmosphere / 10, 0, 1);
  const water = clamp(environment.water / 10, 0, 1);
  const lifePotential = clamp(environment.lifePotential / 10, 0, 1);
  const ecologicalBreadth = clamp(remap(activeLineages, 0, 7, 0.08, 1), 0.08, 1);
  const heatStress = clamp(remap(environment.temperatureC, 48, 260, 0, 1), 0, 1);
  const coldStress = clamp(remap(-environment.temperatureC, 24, 220, 0, 1), 0, 1);
  const droughtStress = clamp(remap(environment.water, 4.2, 0, 0, 1), 0, 1);
  const geologyStress = clamp(remap(environment.geology, 7.2, 10, 0, 0.42), 0, 0.42);
  const climatePenalty = Math.max(heatStress, coldStress) * 0.58 + droughtStress * 0.22 + geologyStress;
  const civilizationLevel = clamp(
    averageMetric([
      civilization.cohesion ?? 0,
      civilization.science ?? 0,
      civilization.industry ?? 0,
      civilization.astral ?? 0,
    ]) / 10,
    0,
    1,
  );
  const industry = clamp((civilization.industry ?? 0) / 10, 0, 1);
  const science = clamp((civilization.science ?? 0) / 10, 0, 1);
  const astral = clamp((civilization.astral ?? 0) / 10, 0, 1);
  const giantPenalty = visuals.gasGiant > 0.5 ? 0.4 : 0;

  const biosphere = clamp(
    lifePotential *
      ecologicalBreadth *
      (0.4 + water * 0.35 + atmosphere * 0.25) *
      (0.72 + momentum * 0.28) *
      (1 - instability * 0.52) *
      (1 - climatePenalty * 0.68) *
      (1 - giantPenalty),
    0,
    1,
  );

  const hazard = clamp(
    instability * 0.56 +
      Math.max(heatStress, coldStress) * 0.34 +
      droughtStress * 0.16 +
      (planet.kind.includes("giant") ? 0.08 : 0),
    0,
    1,
  );

  const aurora = clamp(
    magneticField * atmosphere * (0.34 + momentum * 0.18 + (planet.kind.includes("ice") ? 0.16 : 0)),
    0,
    1,
  );

  const cityLights = clamp(
    civilizationLevel * (0.28 + industry * 0.42 + astral * 0.3) * (visuals.gasGiant > 0.5 ? 0.08 : 1),
    0,
    1,
  );

  const pollution = clamp(
    civilizationLevel * (0.18 + industry * 0.36) * (0.24 + instability * 0.42),
    0,
    1,
  );

  const orbitalTraffic = clamp(
    civilizationLevel * 0.18 + industry * 0.16 + science * 0.18 + astral * 0.48 - 0.26,
    0,
    1,
  );
  const orbitalTier = astral >= 0.72 ? 3 : astral >= 0.52 ? 2 : astral >= 0.34 ? 1 : 0;

  return {
    biosphere: roundTo(biosphere, 3),
    hazard: roundTo(hazard, 3),
    aurora: roundTo(aurora, 3),
    cityLights: roundTo(cityLights, 3),
    pollution: roundTo(pollution, 3),
    waterRatio: roundTo(water, 3),
    orbitalTraffic: roundTo(orbitalTraffic, 3),
    orbitalTier,
  };
}

export function deriveGameplayPlanetProfile(systemSeed, planet, gameplayState) {
  const isTargetPlanet = gameplayState && planet.index === gameplayState.targetPlanetIndex;
  const environment = isTargetPlanet
    ? {
        ...planet.environment,
        ...gameplayState.adjustedEnvironment,
      }
    : planet.environment;
  const runtimePlanet = {
    ...planet,
    environment,
  };
  const visuals = derivePlanetVisualProfile(systemSeed, runtimePlanet);

  return {
    ...runtimePlanet,
    visuals,
    renderState: buildPlanetRenderState(runtimePlanet, isTargetPlanet ? gameplayState : null, visuals),
  };
}
