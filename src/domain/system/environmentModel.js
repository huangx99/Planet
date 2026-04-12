import { clamp01, roundTo } from "../../core/math.js";

const WATER_FREEZE_POINT = 0;

function computeNeighborContext(system, planetIndex) {
  const { planets } = system;
  const planet = planets[planetIndex];
  let giantInfluence = 0;
  let outerShield = 0;
  let orbitalCrowding = 0;

  for (let i = 0; i < planets.length; i += 1) {
    if (i === planetIndex) {
      continue;
    }

    const other = planets[i];
    const gap = Math.max(Math.abs(other.orbitAU - planet.orbitAU), 0.1);
    const massFactor = Math.min(other.massEarth / 40, 1.8);
    const influence = massFactor / (gap * gap);

    orbitalCrowding += Math.min(1 / gap, 6);

    if (other.kind.includes("giant")) {
      giantInfluence += influence * 0.38;

      if (other.orbitAU > planet.orbitAU) {
        outerShield += influence * 0.48;
      }
    }
  }

  const resonanceStress = clamp01(planet.eccentricity * 0.85 + orbitalCrowding * 0.06 + giantInfluence * 0.22 - outerShield * 0.18);
  const tidalHeating = clamp01(planet.eccentricity * 0.6 + giantInfluence * 0.42);
  const bombardmentRisk = clamp01(0.18 + orbitalCrowding * 0.05 + giantInfluence * 0.18 - outerShield * 0.12);
  const orbitalStability = clamp01(1 - resonanceStress * 0.88);

  return {
    giantInfluence,
    outerShield,
    orbitalCrowding,
    resonanceStress,
    tidalHeating,
    bombardmentRisk,
    orbitalStability,
  };
}

function describeClimate(kind, temperatureC, water, atmosphere) {
  if (kind === "gas-giant") {
    return "条带云海";
  }

  if (kind === "ice-giant") {
    return "深冷风暴层";
  }

  if (temperatureC > 180) {
    return "熔蚀地表";
  }

  if (temperatureC < -120) {
    return "冰封死寂";
  }

  if (water > 0.72 && atmosphere > 0.45) {
    return "海洋丰沛";
  }

  if (water < 0.18 && temperatureC > 25) {
    return "干旱荒漠";
  }

  if (water < 0.2 && temperatureC <= WATER_FREEZE_POINT) {
    return "寒冷荒原";
  }

  if (temperatureC >= -10 && temperatureC <= 40 && atmosphere >= 0.35) {
    return "温带循环";
  }

  return "过渡地貌";
}

function describeLifePotential(kind, lifePotential) {
  if (kind.includes("giant")) {
    return lifePotential > 0.4 ? "卫星生态潜力" : "主星难以落脚";
  }

  if (lifePotential >= 0.78) {
    return "高潜力生境";
  }

  if (lifePotential >= 0.55) {
    return "可塑生命窗口";
  }

  if (lifePotential >= 0.32) {
    return "微生物机会区";
  }

  return "严苛环境";
}

export function computePlanetEnvironment(system, planetIndex) {
  const planet = system.planets[planetIndex];
  const { star } = system;
  const neighbor = computeNeighborContext(system, planetIndex);

  const gravityEarth = planet.massEarth / (planet.radiusEarth * planet.radiusEarth);
  const gravityScore = clamp01(gravityEarth / 1.8);
  const massScore = clamp01(planet.massEarth / 4);
  const rotationScore = clamp01(40 / Math.max(Math.abs(planet.rotationHours), 10));
  const ageScore = clamp01(1 - star.ageGyr / 11);
  const insolation = star.luminosity / (planet.orbitAU * planet.orbitAU);
  const equilibriumK = 278 * Math.pow(star.luminosity, 0.25) / Math.sqrt(planet.orbitAU) * Math.pow(Math.max(1 - planet.albedo, 0.05), 0.25);
  const provisionalMagnetic = clamp01(
    planet.coreFraction * 0.34 +
      rotationScore * 0.28 +
      massScore * 0.16 +
      planet.geologyBias * 0.12 +
      neighbor.tidalHeating * 0.1 -
      star.activity * 0.08,
  );

  const geology = clamp01(
    massScore * 0.32 +
      planet.coreFraction * 0.24 +
      planet.geologyBias * 0.22 +
      neighbor.tidalHeating * 0.15 +
      ageScore * 0.07,
  );

  const radiationStress = clamp01(star.activity * 0.48 + insolation * 0.16 + neighbor.bombardmentRisk * 0.34 - provisionalMagnetic * 0.52);

  const atmosphere = clamp01(
    gravityScore * 0.34 +
      planet.volatileIndex * 0.28 +
      provisionalMagnetic * 0.14 +
      geology * 0.12 +
      neighbor.outerShield * 0.08 -
      radiationStress * 0.22,
  );

  const greenhouseBoostC = 128 * planet.greenhouse * (0.42 + atmosphere * 0.58);
  const temperatureC = equilibriumK - 273.15 + greenhouseBoostC + neighbor.tidalHeating * 26 - neighbor.outerShield * 3.5;
  const temperatureComfort = clamp01(1 - Math.abs(temperatureC - 18) / 155);
  const liquidWindow = clamp01(1 - Math.abs(temperatureC - 12) / 120);
  const frostReservoir = planet.orbitAU > system.frostLineAU ? 0.55 : 0.08;
  const vaporPenalty = clamp01((temperatureC - 90) / 180);

  const water = clamp01(
    planet.volatileIndex * 0.34 +
      atmosphere * 0.2 +
      liquidWindow * 0.18 +
      frostReservoir * 0.16 +
      neighbor.outerShield * 0.06 -
      vaporPenalty * 0.26,
  );

  const magneticField = clamp01(
    provisionalMagnetic * 0.82 +
      geology * 0.08 +
      gravityScore * 0.05 +
      neighbor.tidalHeating * 0.05,
  );

  const lifePotential = clamp01(
    temperatureComfort * 0.31 +
      water * 0.28 +
      atmosphere * 0.18 +
      magneticField * 0.13 +
      neighbor.orbitalStability * 0.1,
  );

  return {
    gravityEarth: roundTo(gravityEarth, 2),
    stellarFlux: roundTo(insolation, 2),
    equilibriumTempC: roundTo(equilibriumK - 273.15, 1),
    temperatureC: roundTo(temperatureC, 1),
    geology: roundTo(geology * 10, 1),
    atmosphere: roundTo(atmosphere * 10, 1),
    water: roundTo(water * 10, 1),
    magneticField: roundTo(magneticField * 10, 1),
    lifePotential: roundTo(lifePotential * 10, 1),
    tidalHeating: roundTo(neighbor.tidalHeating * 10, 1),
    orbitalStability: roundTo(neighbor.orbitalStability * 10, 1),
    giantInfluence: roundTo(clamp01(neighbor.giantInfluence) * 10, 1),
    bombardmentRisk: roundTo(neighbor.bombardmentRisk * 10, 1),
    climateLabel: describeClimate(planet.kind, temperatureC, water, atmosphere),
    lifeLabel: describeLifePotential(planet.kind, lifePotential),
  };
}
