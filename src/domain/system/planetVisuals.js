import { clamp, remap } from "../../core/math.js";
import { createPRNG } from "../../core/random.js";

function hsl(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  return `hsl(${hue}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

function surfaceDescriptor(kind, env) {
  if (kind === "gas-giant") {
    return "气态风暴";
  }

  if (kind === "ice-giant") {
    return "冰巨行星";
  }

  if (env.water >= 6.5) {
    return "海洋主导";
  }

  if (env.temperatureC > 120) {
    return "灼热熔壳";
  }

  if (env.temperatureC < -70) {
    return "极寒冻原";
  }

  if (env.geology >= 6.5) {
    return "断裂高地";
  }

  return "混合大陆";
}

export function derivePlanetVisualProfile(systemSeed, planet) {
  const rand = createPRNG(`${systemSeed}:${planet.name}:${planet.orbitAU}`);
  const env = planet.environment;
  const isGiant = planet.kind.includes("giant");
  const isFrozen = env.temperatureC < -35;
  const isHot = env.temperatureC > 85;
  const normalizedWater = clamp(env.water / 10, 0, 1);
  const normalizedAtmosphere = clamp(env.atmosphere / 10, 0, 1);
  const normalizedGeology = clamp(env.geology / 10, 0, 1);
  const dryness = clamp(1 - normalizedWater * 0.88 - normalizedAtmosphere * 0.16 + (isHot ? 0.22 : 0), 0.04, 1);
  const iceAmount = clamp((isFrozen ? 0.38 : 0) + remap(-env.temperatureC, -20, 180, 0, 0.68), 0, 0.82);
  const banding = clamp(isGiant ? remap(env.orbitalStability, 0, 10, 0.62, 0.92) : remap(env.geology, 0, 10, 0.12, 0.34), 0.1, 0.94);
  const atmosphereDensity = clamp(remap(env.atmosphere, 0, 10, 0.18, 1), 0.14, 1);
  const cloudDensity = isGiant
    ? clamp(remap(env.atmosphere + env.water * 0.45, 0, 14, 0.3, 0.7), 0.28, 0.74)
    : clamp(remap(env.atmosphere * 0.85 + env.water * 0.55, 0, 12, 0.02, 0.42), 0.01, 0.46);
  const storminess = clamp(remap(env.bombardmentRisk + env.tidalHeating, 0, 20, 0.12, 0.88), 0.1, 0.92);
  let baseHue = remap(env.temperatureC, -160, 260, 205, 16);
  let accentHue = baseHue + remap(env.water, 0, 10, 0, 60);

  switch (planet.kind) {
    case "temperate":
      baseHue = 138;
      accentHue = 205;
      break;
    case "oceanic":
      baseHue = 154;
      accentHue = 196;
      break;
    case "arid":
      baseHue = 34;
      accentHue = 18;
      break;
    case "scorched":
    case "inferno":
      baseHue = 22;
      accentHue = 8;
      break;
    case "ice":
      baseHue = 192;
      accentHue = 214;
      break;
    case "gas-giant":
      baseHue = 34 + rand() * 18;
      accentHue = 210 + rand() * 18;
      break;
    case "ice-giant":
      baseHue = 206 + rand() * 14;
      accentHue = 182 + rand() * 18;
      break;
    default:
      break;
  }

  const oceanLevel = isGiant ? 0.9 : clamp(remap(env.water, 0, 10, 0.68, 0.33), 0.3, 0.76);
  const mountainScale = isGiant ? 0.01 : clamp(remap(env.geology, 0, 10, 0.014, 0.056), 0.012, 0.06);
  const surfaceScale = isGiant ? 0.92 + rand() * 0.18 : clamp(remap(env.geology + env.bombardmentRisk * 0.42, 0, 14, 1.18, 1.84), 1.14, 1.9);
  const hazeLightness = isGiant ? 74 : remap(env.atmosphere, 0, 10, 44, 74);
  const roughness = clamp(remap(env.geology + dryness * 4, 0, 14, 0.2, 0.78), 0.18, 0.82);

  const landLow = hsl(
    baseHue,
    isGiant ? 34 : isFrozen ? 12 + rand() * 10 : isHot ? 26 + rand() * 12 : 22 + rand() * 16,
    isGiant ? 48 : isFrozen ? 56 : remap(env.temperatureC, -100, 160, 24, 44),
  );
  const landHigh = hsl(
    baseHue - 8,
    isGiant ? 18 : 10 + rand() * 8,
    isGiant ? 64 : isFrozen ? 86 : remap(env.geology, 0, 10, 54, 72),
  );
  const oceanDeep = hsl(accentHue, isGiant ? 42 : 42 + rand() * 10, isGiant ? 24 : remap(env.water, 0, 10, 16, 26));
  const oceanShallow = hsl(accentHue + 8, isGiant ? 45 : 46 + rand() * 10, isGiant ? 42 : remap(env.water, 0, 10, 28, 44));
  const atmosphere = hsl(accentHue, 62 + rand() * 18, hazeLightness);

  const backgroundTop = hsl(accentHue, 38, isGiant ? 24 : 18 + env.water * 1.6);
  const backgroundBottom = hsl(baseHue - 12, 42, isGiant ? 10 : 8 + env.giantInfluence * 0.8);

  return {
    descriptor: surfaceDescriptor(planet.kind, env),
    surfaceScale,
    mountainScale,
    oceanLevel,
    cloudDensity,
    atmosphereDensity,
    dryness,
    iceAmount,
    banding,
    storminess,
    roughness,
    gasGiant: isGiant ? 1 : 0,
    colors: {
      landLow,
      landHigh,
      oceanDeep,
      oceanShallow,
      atmosphere,
    },
    theme: {
      backgroundTop,
      backgroundBottom,
      accent: atmosphere,
    },
  };
}
