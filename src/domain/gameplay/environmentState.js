import { clamp, roundTo } from "../../core/math.js";
import { STAGES } from "./constants.js";

export const ENVIRONMENT_KEYS = ["temperatureC", "water", "atmosphere", "geology", "magneticField", "lifePotential"];

export function createEmptyEnvironmentModifiers() {
  return ENVIRONMENT_KEYS.reduce((modifiers, key) => {
    modifiers[key] = 0;
    return modifiers;
  }, {});
}

export function createEmptyProgress() {
  return STAGES.reduce((progress, stage) => {
    progress[stage.track] = 0;
    return progress;
  }, {});
}

export function cloneProgress(progress) {
  return STAGES.reduce((nextProgress, stage) => {
    nextProgress[stage.track] = progress[stage.track];
    return nextProgress;
  }, {});
}

export function clampEnvironment(environment) {
  return {
    ...environment,
    temperatureC: roundTo(clamp(environment.temperatureC, -220, 520), 1),
    water: roundTo(clamp(environment.water, 0, 10), 1),
    atmosphere: roundTo(clamp(environment.atmosphere, 0, 10), 1),
    geology: roundTo(clamp(environment.geology, 0, 10), 1),
    magneticField: roundTo(clamp(environment.magneticField, 0, 10), 1),
    lifePotential: roundTo(clamp(environment.lifePotential, 0, 10), 1),
  };
}

export function applyEffects(baseEnvironment, modifiers) {
  return clampEnvironment({
    ...baseEnvironment,
    temperatureC: baseEnvironment.temperatureC + modifiers.temperatureC,
    water: baseEnvironment.water + modifiers.water,
    atmosphere: baseEnvironment.atmosphere + modifiers.atmosphere,
    geology: baseEnvironment.geology + modifiers.geology,
    magneticField: baseEnvironment.magneticField + modifiers.magneticField,
    lifePotential: baseEnvironment.lifePotential + modifiers.lifePotential,
  });
}

export function mergeEnvironmentModifiers(current, delta) {
  return ENVIRONMENT_KEYS.reduce((nextModifiers, key) => {
    nextModifiers[key] = roundTo((current[key] ?? 0) + (delta[key] ?? 0), 1);
    return nextModifiers;
  }, {});
}
