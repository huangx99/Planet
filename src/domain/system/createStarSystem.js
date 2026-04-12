import { clamp01, roundTo } from "../../core/math.js";
import { createPRNG, maybe, pick, randomInt, randomRange } from "../../core/random.js";
import { SOLAR_SYSTEM_TEMPLATE } from "../../data/solarSystem.js";
import { computePlanetEnvironment } from "./environmentModel.js";
import { derivePlanetVisualProfile } from "./planetVisuals.js";

const EARTH_RADIUS_AU = 4.25875e-5;
const EARTH_MASS_SOLAR = 3.003e-6;

function mutualHillRadiusAU(starMassSolar, innerPlanet, outerPlanet) {
  const averageOrbit = (innerPlanet.orbitAU + outerPlanet.orbitAU) * 0.5;
  const totalMassSolar = Math.max((innerPlanet.massEarth + outerPlanet.massEarth) * EARTH_MASS_SOLAR, 1e-8);
  return averageOrbit * Math.cbrt(totalMassSolar / (3 * Math.max(starMassSolar, 0.08)));
}

function neighborOrbitGapAU(planets, index) {
  const current = planets[index];
  const previousGap = index > 0 ? Math.abs(current.orbitAU - planets[index - 1].orbitAU) : Infinity;
  const nextGap = index < planets.length - 1 ? Math.abs(planets[index + 1].orbitAU - current.orbitAU) : Infinity;
  const gap = Math.min(previousGap, nextGap);
  return Number.isFinite(gap) ? gap : current.orbitAU * 0.9;
}

function hillSphereAU(starMassSolar, planet) {
  const planetMassSolar = Math.max(planet.massEarth * EARTH_MASS_SOLAR, 1e-8);
  return planet.orbitAU * (1 - planet.eccentricity) * Math.cbrt(planetMassSolar / (3 * Math.max(starMassSolar, 0.08)));
}

const STAR_ARCHETYPES = [
  {
    key: "F",
    label: "F型白星",
    massRange: [1.05, 1.35],
    luminosityRange: [1.6, 3.8],
    ageRange: [1.5, 4.8],
    activityRange: [0.32, 0.55],
    color: "#fff4dc",
  },
  {
    key: "G",
    label: "G型黄星",
    massRange: [0.9, 1.08],
    luminosityRange: [0.8, 1.25],
    ageRange: [2.5, 8.5],
    activityRange: [0.24, 0.42],
    color: "#ffe8ad",
  },
  {
    key: "K",
    label: "K型橙星",
    massRange: [0.65, 0.88],
    luminosityRange: [0.25, 0.7],
    ageRange: [3.5, 10],
    activityRange: [0.18, 0.36],
    color: "#ffd2a3",
  },
  {
    key: "M",
    label: "M型红矮星",
    massRange: [0.18, 0.55],
    luminosityRange: [0.03, 0.18],
    ageRange: [2, 11],
    activityRange: [0.35, 0.72],
    color: "#ffb68e",
  },
];

const NAME_PREFIXES = ["Helio", "Cinder", "Nere", "Astra", "Vanta", "Luma", "Teth", "Oris", "Khe", "Rhea"];
const NAME_SUFFIXES = ["on", "aris", "ion", "ara", "eus", "ora", "eth", "is", "arae", " Prime"];
const PLANET_ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

const PLANET_PRESETS = {
  scorched: {
    label: "灼烧岩星",
    massRange: [0.25, 1.2],
    radiusRange: [0.45, 1.05],
    albedoRange: [0.08, 0.26],
    greenhouseRange: [0.02, 0.14],
    volatileRange: [0.05, 0.22],
    eccentricityRange: [0.01, 0.14],
    rotationRange: [18, 180],
    coreRange: [0.48, 0.82],
    geologyRange: [0.35, 0.72],
    moonRange: [0, 1],
  },
  inferno: {
    label: "厚气炼狱星",
    massRange: [0.65, 1.8],
    radiusRange: [0.85, 1.25],
    albedoRange: [0.45, 0.78],
    greenhouseRange: [0.72, 0.98],
    volatileRange: [0.22, 0.5],
    eccentricityRange: [0.0, 0.08],
    rotationRange: [60, 5000],
    coreRange: [0.34, 0.62],
    geologyRange: [0.45, 0.82],
    moonRange: [0, 2],
  },
  arid: {
    label: "贫水荒漠星",
    massRange: [0.28, 1.3],
    radiusRange: [0.48, 1.08],
    albedoRange: [0.14, 0.34],
    greenhouseRange: [0.05, 0.24],
    volatileRange: [0.12, 0.34],
    eccentricityRange: [0.02, 0.18],
    rotationRange: [14, 50],
    coreRange: [0.32, 0.58],
    geologyRange: [0.24, 0.54],
    moonRange: [0, 3],
  },
  temperate: {
    label: "温带地球型",
    massRange: [0.65, 1.35],
    radiusRange: [0.8, 1.12],
    albedoRange: [0.2, 0.36],
    greenhouseRange: [0.18, 0.42],
    volatileRange: [0.56, 0.9],
    eccentricityRange: [0.0, 0.08],
    rotationRange: [14, 38],
    coreRange: [0.42, 0.62],
    geologyRange: [0.34, 0.7],
    moonRange: [0, 3],
  },
  oceanic: {
    label: "海洋丰沛星",
    massRange: [0.7, 1.55],
    radiusRange: [0.88, 1.22],
    albedoRange: [0.16, 0.28],
    greenhouseRange: [0.18, 0.36],
    volatileRange: [0.74, 0.98],
    eccentricityRange: [0.0, 0.06],
    rotationRange: [16, 42],
    coreRange: [0.36, 0.58],
    geologyRange: [0.26, 0.6],
    moonRange: [1, 4],
  },
  ice: {
    label: "冰封海洋星",
    massRange: [0.22, 1.6],
    radiusRange: [0.42, 1.18],
    albedoRange: [0.32, 0.72],
    greenhouseRange: [0.05, 0.22],
    volatileRange: [0.52, 0.92],
    eccentricityRange: [0.01, 0.12],
    rotationRange: [12, 80],
    coreRange: [0.16, 0.42],
    geologyRange: [0.18, 0.48],
    moonRange: [0, 5],
  },
  "gas-giant": {
    label: "气态巨行星",
    massRange: [35, 320],
    radiusRange: [4.2, 11.5],
    albedoRange: [0.26, 0.58],
    greenhouseRange: [0.56, 0.86],
    volatileRange: [0.82, 0.98],
    eccentricityRange: [0.0, 0.1],
    rotationRange: [8, 20],
    coreRange: [0.08, 0.24],
    geologyRange: [0.16, 0.46],
    moonRange: [8, 64],
  },
  "ice-giant": {
    label: "冰巨行星",
    massRange: [8, 25],
    radiusRange: [2.6, 4.6],
    albedoRange: [0.28, 0.54],
    greenhouseRange: [0.28, 0.52],
    volatileRange: [0.72, 0.9],
    eccentricityRange: [0.0, 0.08],
    rotationRange: [10, 24],
    coreRange: [0.1, 0.22],
    geologyRange: [0.14, 0.32],
    moonRange: [4, 28],
  },
};

function rangeFromPreset(rand, preset, key) {
  const [min, max] = preset[key];
  return randomRange(rand, min, max);
}

function createSystemName(rand) {
  return `${pick(rand, NAME_PREFIXES)}${pick(rand, NAME_SUFFIXES)}`.replace("  ", " ");
}

function generateStar(rand, systemName) {
  const roll = rand();
  const archetype = roll < 0.18 ? STAR_ARCHETYPES[0] : roll < 0.5 ? STAR_ARCHETYPES[1] : roll < 0.82 ? STAR_ARCHETYPES[2] : STAR_ARCHETYPES[3];

  const mass = randomRange(rand, archetype.massRange[0], archetype.massRange[1]);
  const luminosity = randomRange(rand, archetype.luminosityRange[0], archetype.luminosityRange[1]);
  const ageGyr = randomRange(rand, archetype.ageRange[0], archetype.ageRange[1]);
  const activity = randomRange(rand, archetype.activityRange[0], archetype.activityRange[1]);
  const habitableInner = 0.95 * Math.sqrt(luminosity);
  const habitableOuter = 1.67 * Math.sqrt(luminosity);

  return {
    name: `${systemName} ${archetype.key}`,
    typeLabel: archetype.label,
    mass: roundTo(mass, 2),
    luminosity: roundTo(luminosity, 2),
    ageGyr: roundTo(ageGyr, 1),
    activity: roundTo(activity, 2),
    habitableZone: {
      inner: roundTo(habitableInner, 2),
      outer: roundTo(habitableOuter, 2),
    },
    lightColor: archetype.color,
  };
}

function choosePlanetKind(rand, star, orbitAU, index, planetCount) {
  const habInner = star.habitableZone.inner;
  const habOuter = star.habitableZone.outer;
  const frostLine = 4.85 * Math.sqrt(star.luminosity);

  if (orbitAU < habInner * 0.55) {
    return maybe(rand, 0.55) ? "scorched" : "inferno";
  }

  if (orbitAU >= habInner && orbitAU <= habOuter) {
    const roll = rand();
    if (roll < 0.25) {
      return "oceanic";
    }

    if (roll < 0.78) {
      return "temperate";
    }

    return "arid";
  }

  if (orbitAU < frostLine * 0.72) {
    return maybe(rand, 0.55) ? "arid" : "ice";
  }

  if (orbitAU < frostLine * 1.35) {
    const roll = rand();
    if (index >= planetCount - 2 && roll < 0.35) {
      return "ice";
    }

    return roll < 0.7 ? "gas-giant" : "ice-giant";
  }

  return maybe(rand, 0.58) ? "ice-giant" : "ice";
}

function generatePlanet(rand, systemName, star, orbitAU, index, planetCount) {
  const kind = choosePlanetKind(rand, star, orbitAU, index, planetCount);
  const preset = PLANET_PRESETS[kind];
  const axialTiltDeg =
    kind === "gas-giant"
      ? randomRange(rand, 4, 24)
      : kind === "ice-giant"
        ? maybe(rand, 0.14)
          ? randomRange(rand, 55, 98)
          : randomRange(rand, 10, 34)
        : kind === "inferno"
          ? randomRange(rand, 0.5, 12)
          : randomRange(rand, 2, 38);

  return {
    name: `${systemName} ${PLANET_ROMANS[index] ?? index + 1}`,
    kind,
    orbitAU: roundTo(orbitAU, 2),
    massEarth: roundTo(rangeFromPreset(rand, preset, "massRange"), 2),
    radiusEarth: roundTo(rangeFromPreset(rand, preset, "radiusRange"), 2),
    albedo: roundTo(rangeFromPreset(rand, preset, "albedoRange"), 2),
    greenhouse: roundTo(rangeFromPreset(rand, preset, "greenhouseRange"), 2),
    volatileIndex: roundTo(rangeFromPreset(rand, preset, "volatileRange"), 2),
    eccentricity: roundTo(rangeFromPreset(rand, preset, "eccentricityRange"), 3),
    rotationHours: roundTo(rangeFromPreset(rand, preset, "rotationRange"), 1),
    coreFraction: roundTo(rangeFromPreset(rand, preset, "coreRange"), 2),
    geologyBias: roundTo(rangeFromPreset(rand, preset, "geologyRange"), 2),
    moonCount: randomInt(rand, preset.moonRange[0], preset.moonRange[1] + 1),
    orbitPhase: roundTo(rand() * Math.PI * 2, 3),
    axialTiltDeg: roundTo(axialTiltDeg, 1),
    typeLabel: preset.label,
  };
}

function createOrbitalElements(rand, planet, starMassSolar, planets, index) {
  const nearestGapAU = neighborOrbitGapAU(planets, index);
  const previousPlanet = index > 0 ? planets[index - 1] : null;
  const nextPlanet = index < planets.length - 1 ? planets[index + 1] : null;
  const mutualHillPrevious = previousPlanet ? mutualHillRadiusAU(starMassSolar, previousPlanet, planet) : Infinity;
  const mutualHillNext = nextPlanet ? mutualHillRadiusAU(starMassSolar, planet, nextPlanet) : Infinity;
  const spacingPrevious = previousPlanet ? (planet.orbitAU - previousPlanet.orbitAU) / Math.max(mutualHillPrevious, 1e-6) : 24;
  const spacingNext = nextPlanet ? (nextPlanet.orbitAU - planet.orbitAU) / Math.max(mutualHillNext, 1e-6) : 24;
  const spacingScore = Math.min(spacingPrevious, spacingNext);
  const gapRatio = nearestGapAU / Math.max(planet.orbitAU, 0.1);
  const presetCap =
    planet.kind === "gas-giant"
      ? 0.1
      : planet.kind === "ice-giant"
        ? 0.08
        : planet.kind === "inferno"
          ? 0.05
          : 0.16;
  const stabilityCap = clamp01((spacingScore - 7) / 16) * 0.09 + clamp01(gapRatio / 0.44) * 0.05 + 0.012;
  const eccentricityCap = Math.min(presetCap, stabilityCap);
  const eccentricity = roundTo(Math.min(planet.eccentricity, eccentricityCap) * randomRange(rand, 0.45, 0.92), 3);
  const inclinationLimit =
    planet.kind.includes("giant")
      ? 1.8
      : planet.kind === "inferno"
        ? 2.4
        : 4.6;
  const inclinationDeg = roundTo(randomRange(rand, 0, inclinationLimit) * clamp01((spacingScore - 5) / 12 + 0.35), 2);
  const ascendingNodeDeg = roundTo(rand() * 360, 2);
  const argumentPeriapsisDeg = roundTo(rand() * 360, 2);

  return {
    eccentricity,
    inclinationDeg,
    ascendingNodeDeg,
    argumentPeriapsisDeg,
  };
}

function createRingProfile(systemSeed, planet, orbitalConstraints) {
  const seeded = createPRNG(`rings:${systemSeed}:${planet.name}`);

  if (planet.ring) {
    return {
      ...planet.ring,
      tiltDeg: planet.ring.tiltDeg ?? roundTo(randomRange(seeded, -16, 16), 1),
    };
  }

  const chance =
    planet.kind === "gas-giant"
      ? 0.78
      : planet.kind === "ice-giant"
        ? 0.58
        : planet.moonCount >= 2
          ? 0.14
          : 0.03;

  if (!maybe(seeded, chance)) {
    return null;
  }

  const maxOuterFactorFromPhysics = Math.max(2.05, orbitalConstraints.maxRingRadiusAU / Math.max(planet.radiusEarth * EARTH_RADIUS_AU, 1e-8));
  const safeOuterFactor = Math.min(4.2, maxOuterFactorFromPhysics);
  const safeInnerFactor = Math.min(2.15, Math.max(1.45, safeOuterFactor * 0.52));

  if (safeOuterFactor <= safeInnerFactor + 0.2) {
    return null;
  }

  return {
    innerFactor: roundTo(randomRange(seeded, 1.45, safeInnerFactor), 2),
    outerFactor: roundTo(randomRange(seeded, safeInnerFactor + 0.16, safeOuterFactor), 2),
    opacity: roundTo(
      randomRange(
        seeded,
        planet.kind === "gas-giant" ? 0.34 : planet.kind === "ice-giant" ? 0.24 : 0.16,
        planet.kind === "gas-giant" ? 0.74 : planet.kind === "ice-giant" ? 0.52 : 0.36,
      ),
      2,
    ),
    color: planet.kind === "ice-giant" ? "#b8dde3" : planet.kind.includes("giant") ? "#d8c2a0" : "#b7cad5",
    tiltDeg: roundTo(randomRange(seeded, -18, 18), 1),
  };
}

function createMoonProfiles(systemSeed, planet, orbitalConstraints) {
  const rand = createPRNG(`moons:${systemSeed}:${planet.name}`);
  const moons = [];
  const planetRadiusAU = Math.max(planet.radiusEarth * EARTH_RADIUS_AU, 1e-8);
  const ringOuterAU = planet.ring ? planetRadiusAU * planet.ring.outerFactor : 0;
  const minOrbitAU = Math.max(planetRadiusAU * (planet.kind.includes("giant") ? 3.6 : 8.6), ringOuterAU * 1.7);
  const maxOrbitAU = Math.max(minOrbitAU * 1.25, orbitalConstraints.maxMoonOrbitAU);

  if (maxOrbitAU <= minOrbitAU) {
    return moons;
  }

  const maxRenderableMoonCount =
    planet.kind === "gas-giant"
      ? 160
      : planet.kind === "ice-giant"
        ? 48
        : planet.kind.includes("giant")
          ? 32
          : 12;
  const moonCount = Math.min(planet.moonCount, maxRenderableMoonCount);

  for (let index = 0; index < moonCount; index += 1) {
    const giant = planet.kind.includes("giant");
    const lane = index / Math.max(moonCount - 1, 1);
    const laneNoise = randomRange(rand, 0.9, 1.08);
    const orbitFraction = Math.min(Math.pow((lane + 0.08) * laneNoise, giant ? 1.15 : 1.05), 1);
    const semiMajorAxisAU = minOrbitAU + (maxOrbitAU - minOrbitAU) * orbitFraction;
    const orbitRadiusPlanetRadii = semiMajorAxisAU / planetRadiusAU;
    const centralMassSolar = Math.max(planet.massEarth * EARTH_MASS_SOLAR, 1e-8);
    const orbitalPeriodDays = roundTo(365.25 * Math.sqrt((semiMajorAxisAU ** 3) / centralMassSolar), 2);
    const radiusEarth = roundTo(randomRange(rand, giant ? 0.02 : 0.01, giant ? 0.16 : 0.08), 2);

    moons.push({
      name: `${planet.name}-${index + 1}`,
      orbitRadiusPlanetRadii,
      semiMajorAxisAU: roundTo(semiMajorAxisAU, 5),
      orbitalPeriodDays,
      radiusEarth,
      phase: roundTo(rand() * Math.PI * 2, 3),
      eccentricity: roundTo(randomRange(rand, 0, giant ? 0.025 : 0.04), 3),
      tiltDeg: roundTo(randomRange(rand, -6, 6), 1),
      inclinationDeg: roundTo(randomRange(rand, 0.2, giant ? 3.5 : 5.2), 2),
      ascendingNodeDeg: roundTo(rand() * 360, 2),
      argumentPeriapsisDeg: roundTo(rand() * 360, 2),
      color: rand() > 0.55 ? "#c9d1d8" : "#9ca8b4",
    });
  }

  return moons;
}

function chooseOccupiedPlanetIndex(system, systemSeed) {
  if (system.mode === "solar") {
    return system.planets.find((planet) => planet.name === "地球")?.index ?? 2;
  }

  const rand = createPRNG(`occupied:${systemSeed}`);
  const candidates = system.planets.filter((planet) => !planet.kind.includes("giant"));
  const pool = candidates.length ? candidates : system.planets;
  const weights = pool.map((planet) => 0.35 + planet.environment.lifePotential * 0.07 + planet.environment.orbitalStability * 0.04);
  const totalWeight = weights.reduce((sum, value) => sum + value, 0);
  let roll = rand() * totalWeight;

  for (let index = 0; index < pool.length; index += 1) {
    roll -= weights[index];
    if (roll <= 0) {
      return pool[index].index;
    }
  }

  return pool[0].index;
}

function hydrateSystem(baseSystem) {
  const phaseRand = createPRNG(`phases:${baseSystem.inputSeed}`);
  const orbitRand = createPRNG(`orbits:${baseSystem.inputSeed}`);
  const frostLineAU = roundTo(4.85 * Math.sqrt(baseSystem.star.luminosity), 2);
  const habitableZone = baseSystem.star.habitableZone ?? {
    inner: roundTo(0.95 * Math.sqrt(baseSystem.star.luminosity), 2),
    outer: roundTo(1.67 * Math.sqrt(baseSystem.star.luminosity), 2),
  };

  const system = {
    ...baseSystem,
    star: {
      ...baseSystem.star,
      habitableZone,
    },
    frostLineAU,
    planets: baseSystem.planets.map((planet, index) => ({
      ...planet,
      index,
      orbitPhase: planet.orbitPhase ?? roundTo(phaseRand() * Math.PI * 2, 3),
      typeLabel: planet.typeLabel ?? PLANET_PRESETS[planet.kind]?.label ?? planet.kind,
    })),
  };

  system.planets = system.planets.map((planet, index) => {
    if (
      typeof planet.inclinationDeg === "number" &&
      typeof planet.ascendingNodeDeg === "number" &&
      typeof planet.argumentPeriapsisDeg === "number"
    ) {
      return planet;
    }

    return {
      ...planet,
      ...createOrbitalElements(orbitRand, planet, system.star.mass, system.planets, index),
    };
  });

  system.planets = system.planets.map((planet, index) => {
    const environment = computePlanetEnvironment(system, index);
    const orbitalPeriodYears = roundTo(Math.sqrt((planet.orbitAU ** 3) / Math.max(system.star.mass, 0.08)), 2);
    const nearestGapAU = neighborOrbitGapAU(system.planets, index);
    const hillSphere = hillSphereAU(system.star.mass, planet);
    const maxMoonOrbitAU = Math.max(
      planet.radiusEarth * EARTH_RADIUS_AU * 6,
      Math.min(hillSphere * 0.32, nearestGapAU * 0.18),
    );
    const maxRingRadiusAU = Math.max(
      planet.radiusEarth * EARTH_RADIUS_AU * 1.9,
      Math.min(hillSphere * 0.08, nearestGapAU * 0.035),
    );
    const orbitalConstraints = {
      hillSphereAU: roundTo(hillSphere, 5),
      nearestGapAU: roundTo(nearestGapAU, 3),
      maxMoonOrbitAU: roundTo(maxMoonOrbitAU, 5),
      maxRingRadiusAU: roundTo(maxRingRadiusAU, 5),
    };
    const ring = createRingProfile(system.inputSeed, planet, orbitalConstraints);
    const planetWithRing = { ...planet, ring };
    const moons = createMoonProfiles(system.inputSeed, planetWithRing, orbitalConstraints);
    const visuals = derivePlanetVisualProfile(system.inputSeed, { ...planetWithRing, environment, ring });

    return {
      ...planetWithRing,
      environment,
      orbitalPeriodYears,
      orbitalConstraints,
      moons,
      visuals,
    };
  });

  const occupiedPlanetIndex = chooseOccupiedPlanetIndex(system, system.inputSeed);
  const occupiedPlanet = system.planets[occupiedPlanetIndex];

  return {
    ...system,
    occupiedPlanetIndex,
    occupiedPlanetName: occupiedPlanet.name,
  };
}

function createSolarSystem() {
  return hydrateSystem({
    ...SOLAR_SYSTEM_TEMPLATE,
    star: {
      ...SOLAR_SYSTEM_TEMPLATE.star,
      habitableZone: {
        inner: 0.95,
        outer: 1.67,
      },
    },
  });
}

function createRandomSystem(seed) {
  const rand = createPRNG(seed);
  const name = createSystemName(rand);
  const star = generateStar(rand, name);
  const planetCount = randomInt(rand, 4, 11);
  const planets = [];
  let orbitAU = randomRange(rand, 0.28, 0.52);
  const architectureBias = randomRange(rand, 0.96, 1.08);

  for (let i = 0; i < planetCount; i += 1) {
    if (i > 0) {
      const compactness = i < 2 ? randomRange(rand, 1.42, 1.68) : randomRange(rand, 1.34, 1.58);
      const beyondFrostLine = orbitAU > 4.85 * Math.sqrt(star.luminosity);
      orbitAU *= compactness * architectureBias * (beyondFrostLine ? randomRange(rand, 1.02, 1.14) : 1);
    }

    planets.push(generatePlanet(rand, name, star, orbitAU, i, planetCount));
  }

  return hydrateSystem({
    inputSeed: seed,
    mode: "generated",
    name,
    subtitle: "随机单恒星系",
    star,
    planets,
  });
}

export function createStarSystem(seedInput) {
  const normalized = String(seedInput).trim() || "0";
  return normalized === "0" ? createSolarSystem() : createRandomSystem(normalized);
}
