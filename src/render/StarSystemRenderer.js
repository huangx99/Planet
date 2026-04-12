import * as THREE from "../../vendor/three.module.js";
import { OrbitControls } from "../../vendor/OrbitControls.js";
import { createPRNG, hashSeed } from "../core/random.js";
import {
  ATMOSPHERE_FRAGMENT_SHADER,
  ATMOSPHERE_VERTEX_SHADER,
  CLOUD_FRAGMENT_SHADER,
  CLOUD_VERTEX_SHADER,
  PLANET_FRAGMENT_SHADER,
  PLANET_VERTEX_SHADER,
} from "./planetDetailShaders.js";
import { RING_FRAGMENT_SHADER, RING_VERTEX_SHADER } from "./ringShaders.js";

const TAU = Math.PI * 2;
const SYSTEM_BACKGROUND_COLOR = 0x060b13;

function orbitToSceneSemiMajorAxis(orbitAU) {
  return 3.6 + Math.log2(orbitAU + 1) * 4.4;
}

function planetToSceneRadius(planet) {
  return 0.1 + Math.pow(Math.max(planet.radiusEarth, 0.08), 0.42) * 0.18;
}

function moonToSceneRadius(moon) {
  return 0.012 + Math.pow(Math.max(moon.radiusEarth, 0.01), 0.4) * 0.038;
}

function moonOrbitToSceneRadius(planetRadius, orbitRadiusPlanetRadii) {
  return planetRadius * (0.8 + Math.log2(orbitRadiusPlanetRadii + 1) * 0.58);
}

function clampMoonOrbitRadius(sceneOrbitRadius, planetRadius, moonRadius, laneWidth) {
  const hardMax = Math.max(planetRadius * 2.1, laneWidth * 0.34);
  return Math.min(sceneOrbitRadius, hardMax - moonRadius * 1.2);
}

function shouldRenderOverviewMoonOrbit(index, moonCount) {
  if (moonCount <= 20) {
    return true;
  }

  if (index === 0 || index === moonCount - 1) {
    return true;
  }

  return index % Math.max(2, Math.ceil(moonCount / 20)) === 0;
}

function detailMoonOrbitRadius(planet, moon, moonIndex, moonCount) {
  const sourceMin = planet.moons[0]?.orbitRadiusPlanetRadii ?? moon.orbitRadiusPlanetRadii;
  const sourceMax = planet.moons[planet.moons.length - 1]?.orbitRadiusPlanetRadii ?? moon.orbitRadiusPlanetRadii;
  const sourceRange = Math.max(sourceMax - sourceMin, 1e-6);
  const normalizedOrbit = THREE.MathUtils.clamp((moon.orbitRadiusPlanetRadii - sourceMin) / sourceRange, 0, 1);
  const fallbackOrbit = moonCount <= 1 ? 0.5 : moonIndex / (moonCount - 1);
  const orbitBias = sourceMax - sourceMin < 0.01 ? fallbackOrbit : normalizedOrbit;
  const ringOuterRadius = planet.ring ? 1.92 + planet.ring.outerFactor * 0.18 : 0;
  const innerRadius = Math.max(planet.kind.includes("giant") ? 2.5 : 2.2, ringOuterRadius + 0.34);
  const outerRadius = planet.kind.includes("giant") ? 9.2 : 6.6;
  return innerRadius + (outerRadius - innerRadius) * Math.pow(orbitBias, planet.kind.includes("giant") ? 0.82 : 0.92);
}

function detailMoonRadius(planet, moon, moonCount) {
  const densityScale = THREE.MathUtils.clamp(1.02 - moonCount / 180, 0.34, 1);
  const baseRadius = planet.kind.includes("giant") ? 0.028 : 0.044;
  const sizeScale = planet.kind.includes("giant") ? 0.055 : 0.07;
  return (baseRadius + Math.pow(Math.max(moon.radiusEarth, 0.01), 0.42) * sizeScale) * densityScale;
}

function shouldRenderDetailMoonOrbit(index, moonCount) {
  if (moonCount <= 18) {
    return true;
  }

  if (index === 0 || index === moonCount - 1) {
    return true;
  }

  return index % Math.max(2, Math.ceil(moonCount / 18)) === 0;
}

function solveEccentricAnomaly(meanAnomaly, eccentricity) {
  let eccentricAnomaly = meanAnomaly;
  for (let index = 0; index < 5; index += 1) {
    eccentricAnomaly -=
      (eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly) /
      (1 - eccentricity * Math.cos(eccentricAnomaly));
  }
  return eccentricAnomaly;
}

function orbitalElementsToRadians(elements) {
  return {
    inclination: THREE.MathUtils.degToRad(elements?.inclinationDeg ?? 0),
    ascendingNode: THREE.MathUtils.degToRad(elements?.ascendingNodeDeg ?? 0),
    argumentPeriapsis: THREE.MathUtils.degToRad(elements?.argumentPeriapsisDeg ?? 0),
  };
}

function positionOnOrbit(semiMajorAxis, eccentricity, anomaly, elements) {
  const eccentricAnomaly = solveEccentricAnomaly(anomaly, eccentricity);
  const radius = semiMajorAxis * (1 - eccentricity * Math.cos(eccentricAnomaly));
  const trueAnomaly =
    2 *
    Math.atan2(
      Math.sqrt(1 + eccentricity) * Math.sin(eccentricAnomaly * 0.5),
      Math.sqrt(Math.max(1 - eccentricity, 1e-6)) * Math.cos(eccentricAnomaly * 0.5),
    );
  const angles = orbitalElementsToRadians(elements);
  const argument = angles.argumentPeriapsis + trueAnomaly;
  const cosNode = Math.cos(angles.ascendingNode);
  const sinNode = Math.sin(angles.ascendingNode);
  const cosArgument = Math.cos(argument);
  const sinArgument = Math.sin(argument);
  const cosInclination = Math.cos(angles.inclination);
  const sinInclination = Math.sin(angles.inclination);

  return new THREE.Vector3(
    radius * (cosNode * cosArgument - sinNode * sinArgument * cosInclination),
    radius * (sinArgument * sinInclination),
    radius * (sinNode * cosArgument + cosNode * sinArgument * cosInclination),
  );
}

function createOrbitLine(semiMajorAxis, eccentricity, elements, color, opacity = 0.18) {
  const segments = 192;
  const points = [];

  for (let index = 0; index <= segments; index += 1) {
    const anomaly = (index / segments) * TAU;
    points.push(positionOnOrbit(semiMajorAxis, eccentricity, anomaly, elements));
  }

  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.LineLoop(
    geometry,
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
    }),
  );
}

function overviewOrbitOpacity(planet, isOccupiedPlanet) {
  if (isOccupiedPlanet) {
    return 0.3;
  }
  return 0.16;
}

function shouldShowOverviewOrbitLine() {
  return true;
}

function planetDisplayPeriodSeconds(periodYears) {
  return 12 + Math.log2(periodYears + 1) * 18;
}

function moonDisplayPeriodSeconds(periodDays) {
  return 4 + Math.log2(periodDays + 1) * 2.6;
}

function randomSphericalPoint(rand, radius) {
  const theta = rand() * TAU;
  const phi = Math.acos(2 * rand() - 1);
  return new THREE.Vector3(
    radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

function smoothPulse(value) {
  return Math.sin(value * Math.PI);
}

function cloneColorMap(colors) {
  return Object.fromEntries(
    Object.entries(colors).map(([key, value]) => [key, new THREE.Color(value)]),
  );
}

function createRingTextureSet(seedKey, planet, { detail = false } = {}) {
  const width = detail ? 1024 : 768;
  const profileCanvas = document.createElement("canvas");
  profileCanvas.width = width;
  profileCanvas.height = 8;
  const profileContext = profileCanvas.getContext("2d");
  const profileImage = profileContext.createImageData(profileCanvas.width, profileCanvas.height);

  const disturbanceCanvas = document.createElement("canvas");
  disturbanceCanvas.width = width;
  disturbanceCanvas.height = detail ? 256 : 128;
  const disturbanceContext = disturbanceCanvas.getContext("2d");
  const disturbanceImage = disturbanceContext.createImageData(disturbanceCanvas.width, disturbanceCanvas.height);

  const rand = createPRNG(`ring-profile:${seedKey}`);
  const baseColor = new THREE.Color(planet.ring.color);
  const coolColor = baseColor.clone().lerp(new THREE.Color("#e7edf2"), planet.kind === "ice-giant" ? 0.42 : 0.24);
  const warmColor = baseColor.clone().lerp(new THREE.Color("#8f7658"), planet.kind === "gas-giant" ? 0.24 : 0.12);
  const bands = [];
  const gaps = [];
  const bandCount = detail ? 18 : 12;
  const gapCount = detail ? 5 : 4;
  const sizeWeight = new Float32Array(width);
  const densityProfile = new Float32Array(width);

  for (let index = 0; index < bandCount; index += 1) {
    bands.push({
      center: 0.06 + rand() * 0.88,
      width: (detail ? 0.015 : 0.02) + rand() * (detail ? 0.07 : 0.09),
      density: 0.24 + rand() * 0.88,
      brightness: 0.46 + rand() * 0.48,
      grain: 0.18 + rand() * 0.82,
      tint: rand() * 0.3 - 0.15,
    });
  }

  for (let index = 0; index < gapCount; index += 1) {
    gaps.push({
      center: 0.12 + rand() * 0.76,
      width: (detail ? 0.012 : 0.018) + rand() * (detail ? 0.04 : 0.05),
      depth: 0.48 + rand() * 0.44,
    });
  }

  for (let x = 0; x < width; x += 1) {
    const radial = x / (width - 1);
    const edgeFade = Math.pow(Math.sin(radial * Math.PI), detail ? 0.58 : 0.76);
    let density = 0;
    let brightness = 0;
    let grain = 0;
    let tint = 0;

    bands.forEach((band) => {
      const d = Math.abs(radial - band.center);
      const response = Math.exp(-Math.pow(d / band.width, 2.0));
      density += response * band.density;
      brightness += response * band.brightness;
      grain += response * band.grain;
      tint += response * band.tint;
    });

    density /= Math.max(bands.length * 0.34, 1);
    brightness /= Math.max(bands.length * 0.34, 1);
    grain /= Math.max(bands.length * 0.34, 1);

    gaps.forEach((gap) => {
      const d = Math.abs(radial - gap.center);
      const response = Math.exp(-Math.pow(d / gap.width, 2.0));
      density *= 1.0 - response * gap.depth;
    });

    const fineStripes = 0.82 + 0.18 * Math.sin(radial * (detail ? 180.0 : 124.0) + 1.2);
    density = THREE.MathUtils.clamp(density * edgeFade * fineStripes, 0, 1);
    brightness = THREE.MathUtils.clamp(0.42 + brightness * 0.52, 0.28, 1);
    grain = THREE.MathUtils.clamp(0.24 + grain * 0.7, 0.14, 1);
    sizeWeight[x] = grain;
    densityProfile[x] = density;

    const ringColor = warmColor.clone().lerp(coolColor, 0.36 + grain * 0.34).offsetHSL(0, 0, tint * 0.08).multiplyScalar(brightness);

    for (let y = 0; y < profileCanvas.height; y += 1) {
      const offset = (y * width + x) * 4;
      profileImage.data[offset] = Math.round(THREE.MathUtils.clamp(ringColor.r, 0, 1) * 255);
      profileImage.data[offset + 1] = Math.round(THREE.MathUtils.clamp(ringColor.g, 0, 1) * 255);
      profileImage.data[offset + 2] = Math.round(THREE.MathUtils.clamp(ringColor.b, 0, 1) * 255);
      profileImage.data[offset + 3] = Math.round(density * 255);
    }
  }

  for (let y = 0; y < disturbanceCanvas.height; y += 1) {
    const azimuth = y / disturbanceCanvas.height;

    for (let x = 0; x < width; x += 1) {
      const radial = x / (width - 1);
      const grain = sizeWeight[x];
      const density = densityProfile[x];
      const cellA = 0.52 + 0.48 * Math.sin(azimuth * TAU * (5.0 + grain * 11.0) + radial * 17.0);
      const cellB = 0.52 + 0.48 * Math.sin(azimuth * TAU * (15.0 + grain * 28.0) + radial * 39.0 + 1.7);
      const cellC = 0.52 + 0.48 * Math.sin(azimuth * TAU * (36.0 + grain * 44.0) + radial * 81.0 + 0.6);
      const valueA = THREE.MathUtils.clamp((cellA * 0.45 + cellB * 0.55) * (0.42 + density * 0.74), 0, 1);
      const valueB = THREE.MathUtils.clamp((cellB * 0.42 + cellC * 0.58) * (0.38 + grain * 0.72), 0, 1);
      const offset = (y * width + x) * 4;
      disturbanceImage.data[offset] = Math.round(valueA * 255);
      disturbanceImage.data[offset + 1] = Math.round(valueB * 255);
      disturbanceImage.data[offset + 2] = Math.round(valueB * 255);
      disturbanceImage.data[offset + 3] = 255;
    }
  }

  profileContext.putImageData(profileImage, 0, 0);
  disturbanceContext.putImageData(disturbanceImage, 0, 0);

  const profileTexture = new THREE.CanvasTexture(profileCanvas);
  profileTexture.needsUpdate = true;
  profileTexture.colorSpace = THREE.SRGBColorSpace;
  profileTexture.wrapS = THREE.ClampToEdgeWrapping;
  profileTexture.wrapT = THREE.ClampToEdgeWrapping;
  profileTexture.minFilter = THREE.LinearFilter;
  profileTexture.magFilter = THREE.LinearFilter;

  const disturbanceTexture = new THREE.CanvasTexture(disturbanceCanvas);
  disturbanceTexture.needsUpdate = true;
  disturbanceTexture.wrapS = THREE.RepeatWrapping;
  disturbanceTexture.wrapT = THREE.RepeatWrapping;
  disturbanceTexture.minFilter = THREE.LinearFilter;
  disturbanceTexture.magFilter = THREE.LinearFilter;

  return {
    profileTexture,
    disturbanceTexture,
  };
}

function createRingMaterial(seedKey, planet, innerRadius, outerRadius, { detail = false } = {}) {
  const { profileTexture, disturbanceTexture } = createRingTextureSet(seedKey, planet, { detail });
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uProfileTex: { value: profileTexture },
      uDisturbanceTex: { value: disturbanceTexture },
      uLightDir: { value: new THREE.Vector3(0.58, 0.24, 0.78).normalize() },
      uInnerRadius: { value: innerRadius },
      uOuterRadius: { value: outerRadius },
      uOpacity: { value: detail ? Math.min(1.04, planet.ring.opacity + 0.28) : Math.min(1.28, planet.ring.opacity + 0.48) },
      uTime: { value: 0 },
      uRotationScale: { value: detail ? 0.22 : 0.14 },
      uBrightness: { value: detail ? 1.12 : 1.26 },
      uClumpContrast: { value: detail ? 0.46 : 0.28 },
      uDetailStrength: { value: detail ? 0.92 : 0.18 },
    },
    vertexShader: RING_VERTEX_SHADER,
    fragmentShader: RING_FRAGMENT_SHADER,
  });
}

function createOverviewPlanetTexture(systemSeed, planet) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const rand = createPRNG(`overview-planet:${systemSeed}:${planet.name}`);
  const { colors } = planet.visuals;
  const isWetWorld = planet.environment.water >= 4.5;

  if (planet.kind.includes("giant")) {
    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, colors.landHigh);
    gradient.addColorStop(0.22, colors.oceanShallow);
    gradient.addColorStop(0.42, colors.landLow);
    gradient.addColorStop(0.7, colors.oceanDeep);
    gradient.addColorStop(1, colors.landHigh);
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);

    for (let band = 0; band < 18; band += 1) {
      const y = (band / 16) * canvas.height;
      const height = 6 + rand() * 16;
      context.globalAlpha = 0.24 + rand() * 0.22;
      context.fillStyle = band % 2 === 0 ? colors.oceanShallow : colors.landHigh;
      context.fillRect(0, y, canvas.width, height);
    }

    for (let storm = 0; storm < 5; storm += 1) {
      const x = rand() * canvas.width;
      const y = rand() * canvas.height;
      const radius = 8 + rand() * 18;
      const stormGradient = context.createRadialGradient(x, y, radius * 0.2, x, y, radius);
      stormGradient.addColorStop(0, "rgba(255,244,224,0.62)");
      stormGradient.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = stormGradient;
      context.beginPath();
      context.ellipse(x, y, radius * 1.6, radius, rand() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }
  } else {
    context.fillStyle = isWetWorld ? colors.oceanDeep : colors.landLow;
    context.fillRect(0, 0, canvas.width, canvas.height);

    for (let layer = 0; layer < 24; layer += 1) {
      const x = rand() * canvas.width;
      const y = rand() * canvas.height;
      const rx = 16 + rand() * 56;
      const ry = 10 + rand() * 26;
      context.fillStyle = layer % 3 === 0 ? colors.landHigh : colors.landLow;
      context.globalAlpha = 0.68 + rand() * 0.24;
      context.beginPath();
      context.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }

    if (isWetWorld) {
      for (let coast = 0; coast < 10; coast += 1) {
        const x = rand() * canvas.width;
        const y = rand() * canvas.height;
        const rx = 10 + rand() * 36;
        const ry = 6 + rand() * 18;
        context.globalAlpha = 0.24 + rand() * 0.14;
        context.fillStyle = colors.oceanShallow;
        context.beginPath();
        context.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        context.fill();
      }
    }

    if (planet.visuals.iceAmount > 0.2) {
      context.globalAlpha = 0.85;
      context.fillStyle = "rgba(245,248,252,0.85)";
      context.fillRect(0, 0, canvas.width, 14 + planet.visuals.iceAmount * 28);
      context.fillRect(0, canvas.height - (14 + planet.visuals.iceAmount * 28), canvas.width, 14 + planet.visuals.iceAmount * 28);
    }

    if (planet.visuals.dryness > 0.45) {
      for (let band = 0; band < 6; band += 1) {
        context.globalAlpha = 0.18 + rand() * 0.16;
        context.fillStyle = "rgba(224,186,118,0.72)";
        context.fillRect(0, (0.18 + band * 0.12 + rand() * 0.04) * canvas.height, canvas.width, 5 + rand() * 8);
      }
    }

    context.globalAlpha = 0.14;
    context.fillStyle = "rgba(0,0,0,0.9)";
    for (let shadow = 0; shadow < 14; shadow += 1) {
      const x = rand() * canvas.width;
      const y = rand() * canvas.height;
      const rx = 14 + rand() * 54;
      const ry = 8 + rand() * 22;
      context.beginPath();
      context.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }
  }

  context.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPlanetLabelTexture(text, { isHome = false, isSelected = false } = {}) {
  const paddingX = 24;
  const paddingY = 14;
  const fontSize = 30;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  context.font = `600 ${fontSize}px "Space Grotesk", "Noto Sans SC", sans-serif`;
  const metrics = context.measureText(text);
  canvas.width = Math.ceil(metrics.width + paddingX * 2);
  canvas.height = Math.ceil(fontSize + paddingY * 2);

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = `600 ${fontSize}px "Space Grotesk", "Noto Sans SC", sans-serif`;
  context.textBaseline = "middle";
  context.textAlign = "center";

  const radius = 18;
  const background = isHome ? "rgba(139, 220, 255, 0.92)" : isSelected ? "rgba(84, 120, 160, 0.9)" : "rgba(12, 20, 32, 0.78)";
  const border = isHome ? "rgba(255,255,255,0.95)" : isSelected ? "rgba(139,220,255,0.9)" : "rgba(255,255,255,0.16)";
  const textColor = isHome ? "#05101c" : "#f5f7fb";

  context.beginPath();
  context.moveTo(radius, 0);
  context.lineTo(canvas.width - radius, 0);
  context.quadraticCurveTo(canvas.width, 0, canvas.width, radius);
  context.lineTo(canvas.width, canvas.height - radius);
  context.quadraticCurveTo(canvas.width, canvas.height, canvas.width - radius, canvas.height);
  context.lineTo(radius, canvas.height);
  context.quadraticCurveTo(0, canvas.height, 0, canvas.height - radius);
  context.lineTo(0, radius);
  context.quadraticCurveTo(0, 0, radius, 0);
  context.closePath();
  context.fillStyle = background;
  context.fill();
  context.lineWidth = isHome ? 4 : 2;
  context.strokeStyle = border;
  context.stroke();

  context.fillStyle = textColor;
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  return {
    texture,
    aspect: canvas.width / canvas.height,
  };
}

export class StarSystemRenderer {
  constructor(viewportElement) {
    this.viewportElement = viewportElement;
    this.ready = false;
    this.onResize = null;
    this.onPlanetActivate = null;
    this.system = null;
    this.focusPlanet = null;
    this.mode = "system";
    this.selectedPlanetIndex = 0;
    this.bodyRecords = [];

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.clock = null;
    this.sunLight = null;
    this.ambientLight = null;
    this.overviewGroup = null;
    this.detailGroup = null;
    this.starfieldGeometry = null;
    this.starfield = null;
    this.systemStarMesh = null;
    this.detailStarGlow = null;
    this.starGeometry = null;
    this.planetGeometry = null;
    this.moonGeometry = null;
    this.detailUniforms = null;
    this.detailCloudUniforms = null;
    this.detailAtmosphereMaterial = null;
    this.detailRenderTargets = null;
    this.detailBackgroundColor = new THREE.Color(SYSTEM_BACKGROUND_COLOR);
    this.detailCloudMesh = null;
    this.detailPlanetGroup = null;
    this.detailSatelliteGroup = null;
    this.detailArtificialGroup = null;
    this.detailMoonRecords = [];
    this.detailRingMeshes = [];
    this.detailRingMaterials = [];
    this.detailArtificialRecords = [];
    this.detailArtifactSignature = "";
    this.meteorGroup = null;
    this.meteorRecords = [];
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.resizeObserver = null;
    this.resizeFrame = 0;
    this.boundResize = () => this.scheduleResize();
    this.boundOrientationResize = () => {
      this.scheduleResize();
      window.setTimeout(() => this.scheduleResize(), 120);
      window.setTimeout(() => this.scheduleResize(), 320);
    };

    this.init();
  }

  init() {
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.setSize(this.viewportElement.clientWidth, this.viewportElement.clientHeight, false);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.9;
      this.renderer.setClearColor(SYSTEM_BACKGROUND_COLOR, 1);
      this.renderer.domElement.style.width = "100%";
      this.renderer.domElement.style.height = "100%";
      this.renderer.domElement.style.display = "block";
      this.viewportElement.appendChild(this.renderer.domElement);

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(SYSTEM_BACKGROUND_COLOR);
      this.scene.fog = new THREE.FogExp2(0x070c16, 0.018);

      this.camera = new THREE.PerspectiveCamera(46, this.viewportElement.clientWidth / this.viewportElement.clientHeight, 0.1, 400);
      this.camera.position.set(0, 24, 32);

      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enablePan = false;
      this.controls.enableDamping = true;

      this.ambientLight = new THREE.AmbientLight(0x7b8faf, 0.42);
      this.scene.add(this.ambientLight);

      this.sunLight = new THREE.DirectionalLight(0xffffff, 1.6);
      this.sunLight.position.set(8, 4, 10);
      this.scene.add(this.sunLight);

      this.overviewGroup = new THREE.Group();
      this.overviewGroup.rotation.x = 0.34;
      this.scene.add(this.overviewGroup);

      this.detailGroup = new THREE.Group();
      this.detailGroup.visible = false;
      this.scene.add(this.detailGroup);

      this.starGeometry = new THREE.SphereGeometry(1, 24, 24);
      this.planetGeometry = new THREE.SphereGeometry(1, 20, 20);
      this.moonGeometry = new THREE.SphereGeometry(1, 12, 12);

      this.systemStarMesh = new THREE.Mesh(
        this.starGeometry,
        new THREE.MeshBasicMaterial({
          color: 0xfff0b4,
        }),
      );
      this.overviewGroup.add(this.systemStarMesh);

      this.initDetailPlanet();

      this.starfieldGeometry = new THREE.BufferGeometry();
      this.starfield = new THREE.Points(
        this.starfieldGeometry,
        new THREE.PointsMaterial({
          color: 0xf4f8ff,
          size: 0.12,
          sizeAttenuation: true,
          transparent: true,
          opacity: 0.9,
          fog: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      this.scene.add(this.starfield);

      this.meteorGroup = new THREE.Group();
      this.scene.add(this.meteorGroup);

      this.clock = new THREE.Clock();
      this.ready = true;

      this.setMode("system");
      window.addEventListener("resize", this.boundResize);
      window.addEventListener("orientationchange", this.boundOrientationResize);
      window.visualViewport?.addEventListener?.("resize", this.boundResize);
      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver(() => this.scheduleResize());
        this.resizeObserver.observe(this.viewportElement);
      }
      this.renderer.domElement.addEventListener("pointerup", (event) => this.handlePointerUp(event));
      this.animate();
    } catch (error) {
      this.ready = false;
    }
  }

  scheduleResize() {
    if (!this.ready) {
      return;
    }

    if (this.resizeFrame) {
      cancelAnimationFrame(this.resizeFrame);
    }

    this.resizeFrame = requestAnimationFrame(() => {
      this.resizeFrame = 0;
      this.resize();
    });
  }

  initDetailPlanet() {
    this.detailPlanetGroup = new THREE.Group();
    this.detailGroup.add(this.detailPlanetGroup);
    this.detailSatelliteGroup = new THREE.Group();
    this.detailPlanetGroup.add(this.detailSatelliteGroup);
    this.detailArtificialGroup = new THREE.Group();
    this.detailPlanetGroup.add(this.detailArtificialGroup);

    const sphereGeometry = new THREE.IcosahedronGeometry(1.45, 64);

    this.detailUniforms = {
      uTime: { value: 0 },
      uSeed: { value: new THREE.Vector4(0.11, 0.35, 0.58, 0.82) },
      uSurfaceScale: { value: 2.1 },
      uMountainScale: { value: 0.06 },
      uOceanLevel: { value: 0.48 },
      uAtmosphereDensity: { value: 0.6 },
      uDryness: { value: 0.4 },
      uIceAmount: { value: 0.12 },
      uBanding: { value: 0.2 },
      uStorminess: { value: 0.2 },
      uGasGiant: { value: 0 },
      uRoughness: { value: 0.45 },
      uBiosphere: { value: 0.22 },
      uHazard: { value: 0.14 },
      uCityLights: { value: 0 },
      uPollution: { value: 0 },
      uLandLow: { value: new THREE.Color("#4d8f5f") },
      uLandHigh: { value: new THREE.Color("#dfe8c8") },
      uOceanDeep: { value: new THREE.Color("#12325e") },
      uOceanShallow: { value: new THREE.Color("#37b5d8") },
      uLightDir: { value: new THREE.Vector3(0.58, 0.24, 0.78).normalize() },
    };

    const planetMaterial = new THREE.ShaderMaterial({
      uniforms: this.detailUniforms,
      vertexShader: PLANET_VERTEX_SHADER,
      fragmentShader: PLANET_FRAGMENT_SHADER,
    });

    this.detailPlanetGroup.add(new THREE.Mesh(sphereGeometry, planetMaterial));

    this.detailCloudUniforms = {
      uTime: { value: 0 },
      uSeed: { value: new THREE.Vector4(0.17, 0.42, 0.76, 0.91) },
      uCloudDensity: { value: 0.45 },
      uStorminess: { value: 0.3 },
      uAtmosphereDensity: { value: 0.6 },
      uGasGiant: { value: 0 },
      uPollution: { value: 0 },
    };

    const cloudMaterial = new THREE.ShaderMaterial({
      uniforms: this.detailCloudUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
    });

    this.detailCloudMesh = new THREE.Mesh(sphereGeometry, cloudMaterial);
    this.detailPlanetGroup.add(this.detailCloudMesh);

    this.detailAtmosphereMaterial = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color("#8bdcff") },
        uLightDir: { value: new THREE.Vector3(0.58, 0.24, 0.78).normalize() },
        uDensity: { value: 0.6 },
        uAura: { value: 0.2 },
        uPollution: { value: 0 },
      },
      vertexShader: ATMOSPHERE_VERTEX_SHADER,
      fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
    });

    this.detailPlanetGroup.add(new THREE.Mesh(sphereGeometry, this.detailAtmosphereMaterial));
  }

  buildDetailRenderProfile(planet) {
    const profile = planet.visuals;
    const environment = planet.environment ?? {};
    const renderState = planet.renderState ?? {};
    const pollution = renderState.pollution ?? 0;
    const hazard = renderState.hazard ?? 0;
    const waterRatio = renderState.waterRatio ?? THREE.MathUtils.clamp((environment.water ?? 0) / 10, 0, 1);
    const livability = THREE.MathUtils.clamp(
      ((environment.lifePotential ?? 0) / 10) * 0.44 +
        ((environment.water ?? 0) / 10) * 0.18 +
        ((environment.atmosphere ?? 0) / 10) * 0.16 +
        ((environment.magneticField ?? 0) / 10) * 0.12 +
        (renderState.biosphere ?? 0) * 0.1 -
        hazard * 0.22 -
        pollution * 0.18,
      0,
      1,
    );
    const atmosphereDensity = THREE.MathUtils.clamp(profile.atmosphereDensity + pollution * 0.08, 0.08, 1);
    const storminess = THREE.MathUtils.clamp(profile.storminess + hazard * 0.12, 0.06, 1);
    const colors = cloneColorMap({
      landLow: profile.colors.landLow,
      landHigh: profile.colors.landHigh,
      oceanDeep: profile.colors.oceanDeep,
      oceanShallow: profile.colors.oceanShallow,
    });
    const aridBlend = 1 - waterRatio;
    colors.oceanDeep.lerp(colors.landLow, aridBlend * 0.82);
    colors.oceanShallow.lerp(colors.landHigh, aridBlend * 0.66);
    colors.oceanDeep.lerp(new THREE.Color("#0d3f7a"), waterRatio * 0.32);
    colors.oceanShallow.lerp(new THREE.Color("#39a8ff"), waterRatio * 0.36);
    colors.landLow.lerp(new THREE.Color("#326c3b"), (renderState.biosphere ?? 0) * waterRatio * 0.24);
    colors.landHigh.lerp(new THREE.Color("#8f7a55"), aridBlend * 0.22);
    const atmosphereColor = new THREE.Color(profile.colors.atmosphere)
      .lerp(new THREE.Color("#c87946"), hazard * 0.26 + pollution * 0.12)
      .lerp(new THREE.Color("#89ecff"), livability * 0.52)
      .lerp(new THREE.Color("#d9fbff"), livability * 0.18);
    const oceanLevel =
      profile.gasGiant > 0.5
        ? profile.oceanLevel
        : THREE.MathUtils.clamp(0.8 - waterRatio * 0.56, 0.24, 0.8);

    return {
      surface: {
        uSurfaceScale: profile.surfaceScale,
        uMountainScale: profile.mountainScale,
        uOceanLevel: oceanLevel,
        uAtmosphereDensity: atmosphereDensity,
        uDryness: profile.dryness,
        uIceAmount: profile.iceAmount,
        uBanding: profile.banding,
        uStorminess: storminess,
        uGasGiant: profile.gasGiant,
        uRoughness: profile.roughness,
        uBiosphere: renderState.biosphere ?? 0,
        uHazard: hazard,
        uCityLights: renderState.cityLights ?? 0,
        uPollution: pollution,
      },
      clouds: {
        uCloudDensity: THREE.MathUtils.clamp(profile.cloudDensity + hazard * 0.08 + pollution * 0.12, 0.02, 0.92),
        uStorminess: storminess,
        uAtmosphereDensity: atmosphereDensity,
        uGasGiant: profile.gasGiant,
        uPollution: pollution,
      },
      atmosphere: {
        uColor: atmosphereColor,
        uDensity: THREE.MathUtils.clamp(atmosphereDensity + (renderState.aurora ?? 0) * 0.12, 0.08, 1.1),
        uAura: renderState.aurora ?? 0,
        uPollution: pollution,
      },
      colors,
      backgroundColor: new THREE.Color(SYSTEM_BACKGROUND_COLOR),
      fogColor: new THREE.Color(profile.theme.backgroundBottom),
      artifacts: {
        orbitalTier: renderState.orbitalTier ?? 0,
        orbitalTraffic: renderState.orbitalTraffic ?? 0,
      },
    };
  }

  applyDetailRenderProfile(targetProfile, { immediate = false } = {}) {
    if (!targetProfile) {
      return;
    }

    this.detailRenderTargets = targetProfile;
    if (!immediate) {
      return;
    }

    Object.entries(targetProfile.surface).forEach(([key, value]) => {
      this.detailUniforms[key].value = value;
    });
    Object.entries(targetProfile.clouds).forEach(([key, value]) => {
      this.detailCloudUniforms[key].value = value;
    });
    this.detailAtmosphereMaterial.uniforms.uColor.value.copy(targetProfile.atmosphere.uColor);
    this.detailAtmosphereMaterial.uniforms.uDensity.value = targetProfile.atmosphere.uDensity;
    this.detailAtmosphereMaterial.uniforms.uAura.value = targetProfile.atmosphere.uAura;
    this.detailAtmosphereMaterial.uniforms.uPollution.value = targetProfile.atmosphere.uPollution;
    this.detailUniforms.uLandLow.value.copy(targetProfile.colors.landLow);
    this.detailUniforms.uLandHigh.value.copy(targetProfile.colors.landHigh);
    this.detailUniforms.uOceanDeep.value.copy(targetProfile.colors.oceanDeep);
    this.detailUniforms.uOceanShallow.value.copy(targetProfile.colors.oceanShallow);
    this.detailBackgroundColor.copy(targetProfile.backgroundColor);
    this.scene.fog.color.copy(targetProfile.fogColor);
    if (this.scene.background?.isColor) {
      this.scene.background.copy(this.detailBackgroundColor);
    }
    if (this.mode === "planet") {
      this.renderer.setClearColor(this.detailBackgroundColor, 1);
    }
  }

  updateDetailRenderProfile(alpha = 0.1) {
    if (!this.detailRenderTargets) {
      return;
    }

    Object.entries(this.detailRenderTargets.surface).forEach(([key, value]) => {
      this.detailUniforms[key].value = THREE.MathUtils.lerp(this.detailUniforms[key].value, value, alpha);
    });
    Object.entries(this.detailRenderTargets.clouds).forEach(([key, value]) => {
      this.detailCloudUniforms[key].value = THREE.MathUtils.lerp(this.detailCloudUniforms[key].value, value, alpha);
    });
    this.detailAtmosphereMaterial.uniforms.uDensity.value = THREE.MathUtils.lerp(
      this.detailAtmosphereMaterial.uniforms.uDensity.value,
      this.detailRenderTargets.atmosphere.uDensity,
      alpha,
    );
    this.detailAtmosphereMaterial.uniforms.uAura.value = THREE.MathUtils.lerp(
      this.detailAtmosphereMaterial.uniforms.uAura.value,
      this.detailRenderTargets.atmosphere.uAura,
      alpha,
    );
    this.detailAtmosphereMaterial.uniforms.uPollution.value = THREE.MathUtils.lerp(
      this.detailAtmosphereMaterial.uniforms.uPollution.value,
      this.detailRenderTargets.atmosphere.uPollution,
      alpha,
    );
    this.detailAtmosphereMaterial.uniforms.uColor.value.lerp(this.detailRenderTargets.atmosphere.uColor, alpha);
    this.detailUniforms.uLandLow.value.lerp(this.detailRenderTargets.colors.landLow, alpha);
    this.detailUniforms.uLandHigh.value.lerp(this.detailRenderTargets.colors.landHigh, alpha);
    this.detailUniforms.uOceanDeep.value.lerp(this.detailRenderTargets.colors.oceanDeep, alpha);
    this.detailUniforms.uOceanShallow.value.lerp(this.detailRenderTargets.colors.oceanShallow, alpha);
    this.detailBackgroundColor.lerp(this.detailRenderTargets.backgroundColor, alpha);
    this.scene.fog.color.lerp(this.detailRenderTargets.fogColor, alpha);
    if (this.scene.background?.isColor) {
      this.scene.background.copy(this.detailBackgroundColor);
    }
    if (this.mode === "planet") {
      this.renderer.setClearColor(this.detailBackgroundColor, 1);
    }
  }

  updateOverviewPlanetVisual(record, system, planet) {
    if (!record || !planet) {
      return;
    }

    const nextTexture = createOverviewPlanetTexture(system.inputSeed, planet);
    if (record.planetMesh.material.map) {
      record.planetMesh.material.map.dispose();
    }
    record.planetMesh.material.map = nextTexture;
    record.planetMesh.material.emissive.set(planet.visuals.colors.landLow);
    record.planetMesh.material.emissiveIntensity = planet.kind.includes("giant") ? 0.015 : 0;
    record.planetMesh.material.needsUpdate = true;
  }

  clearDetailArtifacts() {
    this.detailArtificialRecords = [];
    this.detailArtifactSignature = "";
    while (this.detailArtificialGroup.children.length) {
      const child = this.detailArtificialGroup.children[this.detailArtificialGroup.children.length - 1];
      this.detailArtificialGroup.remove(child);
    }
  }

  createOrbitalCraftMesh(colorHex, scale) {
    const craft = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(scale * 1.1, scale * 0.45, scale * 0.45),
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    const leftPanel = new THREE.Mesh(
      new THREE.BoxGeometry(scale * 0.7, scale * 0.08, scale * 0.34),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex).offsetHSL(0.05, 0.08, 0.12) }),
    );
    const rightPanel = leftPanel.clone();
    leftPanel.position.x = -scale * 0.92;
    rightPanel.position.x = scale * 0.92;
    craft.add(body, leftPanel, rightPanel);
    return craft;
  }

  rebuildDetailArtifacts(planet, artifactProfile = null) {
    this.clearDetailArtifacts();
    const tier = artifactProfile?.orbitalTier ?? 0;
    const traffic = artifactProfile?.orbitalTraffic ?? 0;
    if (tier <= 0 || traffic <= 0.06) {
      return;
    }

    const count = Math.max(2, tier * 2 + Math.round(traffic * 4));
    const rand = createPRNG(`artifacts:${planet.name}:${tier}:${count}`);
    this.detailArtifactSignature = `${tier}:${Math.round(traffic * 100)}`;

    for (let index = 0; index < count; index += 1) {
      const orbitRadius = 2.08 + (index % Math.max(2, tier + 1)) * 0.22 + rand() * 0.12;
      const orbitTilt = -18 + rand() * 36;
      const orbitNode = rand() * 360;
      const orbitArgs = rand() * 360;
      const elements = {
        inclinationDeg: orbitTilt,
        ascendingNodeDeg: orbitNode,
        argumentPeriapsisDeg: orbitArgs,
      };
      if (index < Math.min(5, count)) {
        const orbitLine = createOrbitLine(orbitRadius, 0.01 + rand() * 0.02, elements, new THREE.Color("#8bdcff"), 0.08 + traffic * 0.08);
        this.detailArtificialGroup.add(orbitLine);
      }
      const anchor = new THREE.Group();
      this.detailArtificialGroup.add(anchor);
      const craftScale = 0.06 + tier * 0.012 + rand() * 0.012;
      const craft = this.createOrbitalCraftMesh(index % 3 === 0 ? "#ffd682" : "#92d7ff", craftScale);
      anchor.add(craft);
      this.detailArtificialRecords.push({
        anchor,
        craft,
        semiMajorAxis: orbitRadius,
        eccentricity: 0.01 + rand() * 0.02,
        phase: rand() * TAU,
        displayPeriodSeconds: 12 + orbitRadius * 3.6 - traffic * 2,
        elements,
        spinSpeed: 0.02 + rand() * 0.015,
      });
    }
  }

  clearDetailSatellites() {
    this.detailMoonRecords = [];
    this.detailRingMeshes = [];
    this.detailRingMaterials = [];
    while (this.detailSatelliteGroup.children.length) {
      const child = this.detailSatelliteGroup.children[this.detailSatelliteGroup.children.length - 1];
      this.detailSatelliteGroup.remove(child);
    }
  }

  isReady() {
    return this.ready;
  }

  applySystem(system) {
    if (!this.ready) {
      return;
    }

    this.system = system;
    this.selectedPlanetIndex = system.occupiedPlanetIndex;
    this.scene.background = new THREE.Color(SYSTEM_BACKGROUND_COLOR);
    this.renderer.setClearColor(SYSTEM_BACKGROUND_COLOR, 1);
    this.clearOverviewBodies();
    this.buildStarfield(system.inputSeed);
    this.buildMeteors(system.inputSeed);
    this.buildOverviewBodies(system);
  }

  setSelectedPlanet(index) {
    this.selectedPlanetIndex = index;
    this.updateOverviewSelectionState();
  }

  setFocusPlanet(system, planet) {
    if (!this.ready || !planet) {
      return;
    }

    const previousPlanetName = this.focusPlanet?.name ?? "";
    const focusChanged = previousPlanetName !== planet.name;
    this.focusPlanet = planet;
    const starColor = new THREE.Color(system.star.lightColor);
    this.sunLight.color.copy(starColor);
    this.systemStarMesh.material.color.copy(starColor);
    if (this.detailStarGlow) {
      this.detailStarGlow.material.color.copy(starColor);
    }

    const seedRand = createPRNG(`${system.inputSeed}:${planet.name}:${hashSeed(planet.name)}`);
    const detailRenderProfile = this.buildDetailRenderProfile(planet);
    const artifactSignature = `${detailRenderProfile.artifacts.orbitalTier}:${Math.round(detailRenderProfile.artifacts.orbitalTraffic * 100)}`;

    this.detailUniforms.uSeed.value.set(seedRand(), seedRand(), seedRand(), seedRand());
    this.detailAtmosphereMaterial.uniforms.uLightDir.value.copy(this.sunLight.position).normalize();
    this.detailUniforms.uLightDir.value.copy(this.sunLight.position).normalize();

    this.detailCloudUniforms.uSeed.value.set(seedRand(), seedRand(), seedRand(), seedRand());
    this.applyDetailRenderProfile(detailRenderProfile, { immediate: focusChanged });
    if (focusChanged) {
      this.detailPlanetGroup.rotation.z = THREE.MathUtils.degToRad(planet.axialTiltDeg ?? 0);
      this.rebuildDetailSatellites(system, planet);
    }
    if (focusChanged || this.detailArtifactSignature !== artifactSignature) {
      this.rebuildDetailArtifacts(planet, detailRenderProfile.artifacts);
    }

    const overviewRecord = this.bodyRecords.find((record) => record.planetIndex === planet.index);
    if (overviewRecord) {
      this.updateOverviewPlanetVisual(overviewRecord, system, planet);
    }
  }

  rebuildDetailSatellites(system, planet) {
    this.clearDetailSatellites();

    if (planet.ring) {
      const outerRadius = 1.92 + planet.ring.outerFactor * 0.18;
      const innerRadius = Math.max(1.56, outerRadius - 0.32);
      const ringMaterial = createRingMaterial(`detail:${system.inputSeed}:${planet.name}`, planet, innerRadius, outerRadius, { detail: true });

      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(innerRadius, outerRadius, 160),
        ringMaterial,
      );
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.rotation.z = THREE.MathUtils.degToRad(planet.ring.tiltDeg ?? 0);
      this.detailSatelliteGroup.add(ringMesh);

      const dustMesh = new THREE.Mesh(
        new THREE.RingGeometry(innerRadius * 0.92, outerRadius * 1.1, 160),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(planet.ring.color).offsetHSL(0.01, -0.04, 0.08),
          transparent: true,
          opacity: Math.min(0.1, planet.ring.opacity * 0.05 + 0.02),
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.NormalBlending,
        }),
      );
      dustMesh.rotation.copy(ringMesh.rotation);
      this.detailSatelliteGroup.add(dustMesh);
      this.detailRingMeshes.push(ringMesh, dustMesh);
      this.detailRingMaterials.push(ringMaterial);
    }

    const detailMoonCount = planet.moons.length;
    for (let index = 0; index < detailMoonCount; index += 1) {
      const moon = planet.moons[index];
      const orbitRadius = detailMoonOrbitRadius(planet, moon, index, detailMoonCount);
      const moonRadius = detailMoonRadius(planet, moon, detailMoonCount);
      if (shouldRenderDetailMoonOrbit(index, detailMoonCount)) {
        const orbitLine = createOrbitLine(orbitRadius, moon.eccentricity, moon, new THREE.Color("#5e6c80"), 0.12);
        this.detailSatelliteGroup.add(orbitLine);
      }

      const moonAnchor = new THREE.Group();
      this.detailSatelliteGroup.add(moonAnchor);
      const moonMesh = new THREE.Mesh(
        this.moonGeometry,
        new THREE.MeshLambertMaterial({
          color: new THREE.Color(moon.color),
          emissive: new THREE.Color(moon.color),
          emissiveIntensity: planet.kind.includes("giant") ? 0.01 : 0.018,
        }),
      );
      moonMesh.scale.setScalar(moonRadius);
      moonAnchor.add(moonMesh);

      this.detailMoonRecords.push({
        anchor: moonAnchor,
        mesh: moonMesh,
        semiMajorAxis: orbitRadius,
        eccentricity: moon.eccentricity,
        displayPeriodSeconds: Math.max(5, moonDisplayPeriodSeconds(moon.orbitalPeriodDays) * 0.6),
        phase: moon.phase,
        elements: moon,
      });
    }
  }

  setMode(mode) {
    if (!this.ready) {
      return;
    }

    this.mode = mode;
    const isSystem = mode === "system";
    this.overviewGroup.visible = isSystem;
    this.detailGroup.visible = !isSystem;
    this.starfield.visible = true;
    this.meteorGroup.visible = isSystem;
    this.controls.enabled = true;

    if (isSystem) {
      this.scene.background = new THREE.Color(SYSTEM_BACKGROUND_COLOR);
      this.renderer.setClearColor(SYSTEM_BACKGROUND_COLOR, 1);
      this.starfield.material.size = 0.12;
      this.starfield.material.opacity = 0.9;
      this.camera.position.set(0, 24, 32);
      this.controls.target.set(0, 0, 0);
      this.controls.minDistance = 12;
      this.controls.maxDistance = 120;
      this.controls.minPolarAngle = Math.PI * 0.14;
      this.controls.maxPolarAngle = Math.PI * 0.48;
    } else {
      const detailBackground = this.detailBackgroundColor?.clone?.() ?? new THREE.Color(SYSTEM_BACKGROUND_COLOR);
      this.scene.background = detailBackground;
      this.renderer.setClearColor(detailBackground, 1);
      this.starfield.material.size = 0.18;
      this.starfield.material.opacity = 1;
      this.camera.position.set(0, 1.1, 5.6);
      this.controls.target.set(0, 0, 0);
      this.controls.minDistance = 2.4;
      this.controls.maxDistance = 12;
      this.controls.minPolarAngle = 0.4;
      this.controls.maxPolarAngle = Math.PI - 0.3;
    }

    this.starfield.material.needsUpdate = true;
    this.controls.update();
  }

  clearOverviewBodies() {
    this.bodyRecords = [];

    while (this.overviewGroup.children.length > 1) {
      const child = this.overviewGroup.children[this.overviewGroup.children.length - 1];
      this.overviewGroup.remove(child);
    }
  }

  clearMeteors() {
    this.meteorRecords = [];
    while (this.meteorGroup.children.length) {
      const child = this.meteorGroup.children[this.meteorGroup.children.length - 1];
      this.meteorGroup.remove(child);
    }
  }

  buildMeteors(seed) {
    this.clearMeteors();
    const rand = createPRNG(`meteors:${seed}`);
    const meteorCount = 4 + Math.floor(rand() * 6);

    for (let index = 0; index < meteorCount; index += 1) {
      const trailLength = 0.9 + rand() * 2.4;
      const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-trailLength, 0, 0)]);
      const color = new THREE.Color().setHSL(0.08 + rand() * 0.12, 0.85, 0.72);
      const material = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geometry, material);
      const anchor = new THREE.Group();
      anchor.add(line);
      this.meteorGroup.add(anchor);

      const radius = 72 + rand() * 68;
      const start = randomSphericalPoint(rand, radius);
      const tangent = new THREE.Vector3(-start.z, rand() * 18 - 9, start.x).normalize();
      const distance = 16 + rand() * 28;
      anchor.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), tangent.clone().normalize());

      this.meteorRecords.push({
        anchor,
        line,
        start,
        direction: tangent,
        distance,
        duration: 3.8 + rand() * 7.4,
        delay: rand() * 8,
        flicker: rand() * TAU,
      });
    }
  }

  buildOverviewBodies(system) {
    const starColor = new THREE.Color(system.star.lightColor);
    this.systemStarMesh.material.color.copy(starColor);
    this.systemStarMesh.scale.setScalar(0.78 + Math.sqrt(system.star.luminosity) * 0.34);
    this.sunLight.intensity = 1.2 + system.star.luminosity * 0.35;

    const occupiedIndex = system.occupiedPlanetIndex;

    system.planets.forEach((planet, index) => {
      const semiMajorAxis = orbitToSceneSemiMajorAxis(planet.orbitAU);
      const previousOrbit = index > 0 ? orbitToSceneSemiMajorAxis(system.planets[index - 1].orbitAU) : 0;
      const nextOrbit = index < system.planets.length - 1 ? orbitToSceneSemiMajorAxis(system.planets[index + 1].orbitAU) : semiMajorAxis + 10;
      const availableLane = Math.min(semiMajorAxis - previousOrbit, nextOrbit - semiMajorAxis);
      const planetRadius = planetToSceneRadius(planet);
      const ringMaterials = [];
      const overviewTexture = createOverviewPlanetTexture(system.inputSeed, planet);
      const isOccupiedPlanet = index === occupiedIndex;
      const isSelectedPlanet = index === this.selectedPlanetIndex;
      const baseOrbitOpacity = overviewOrbitOpacity(planet, isOccupiedPlanet);
      const orbitLine = createOrbitLine(
        semiMajorAxis,
        planet.eccentricity,
        planet,
        isOccupiedPlanet ? starColor : new THREE.Color("#6f8297"),
        baseOrbitOpacity,
      );
      orbitLine.visible = true;
      this.overviewGroup.add(orbitLine);

      const planetAnchor = new THREE.Group();
      this.overviewGroup.add(planetAnchor);
      const planetVisualGroup = new THREE.Group();
      planetVisualGroup.rotation.z = THREE.MathUtils.degToRad(planet.axialTiltDeg ?? 0);
      planetAnchor.add(planetVisualGroup);
      const satellitePlaneGroup = new THREE.Group();
      satellitePlaneGroup.rotation.z = THREE.MathUtils.degToRad(planet.axialTiltDeg ?? 0);
      planetAnchor.add(satellitePlaneGroup);
      const overviewUniforms = {
        uTime: { value: 0 },
        uSeed: { value: new THREE.Vector4(0.11, 0.35, 0.58, 0.82) },
        uSurfaceScale: { value: planet.visuals.surfaceScale },
        uMountainScale: { value: planet.visuals.mountainScale },
        uOceanLevel: { value: planet.visuals.oceanLevel },
        uAtmosphereDensity: { value: planet.visuals.atmosphereDensity * (planet.kind.includes("giant") ? 0.34 : 0.18) },
        uDryness: { value: planet.visuals.dryness },
        uIceAmount: { value: planet.visuals.iceAmount },
        uBanding: { value: planet.visuals.banding },
        uStorminess: { value: planet.visuals.storminess * 0.72 },
        uGasGiant: { value: planet.visuals.gasGiant },
        uRoughness: { value: planet.visuals.roughness },
        uLandLow: { value: new THREE.Color(planet.visuals.colors.landLow) },
        uLandHigh: { value: new THREE.Color(planet.visuals.colors.landHigh) },
        uOceanDeep: { value: new THREE.Color(planet.visuals.colors.oceanDeep) },
        uOceanShallow: { value: new THREE.Color(planet.visuals.colors.oceanShallow) },
        uLightDir: { value: this.sunLight.position.clone().normalize() },
      };

      const seedRand = createPRNG(`${system.inputSeed}:${planet.name}:${hashSeed(planet.name)}`);
      overviewUniforms.uSeed.value.set(seedRand(), seedRand(), seedRand(), seedRand());

      const planetMesh = new THREE.Mesh(
        this.planetGeometry,
        new THREE.MeshLambertMaterial({
          map: overviewTexture,
          color: new THREE.Color("#ffffff"),
          emissive: new THREE.Color(planet.visuals.colors.landLow),
          emissiveIntensity: planet.kind.includes("giant") ? 0.015 : 0,
        }),
      );
      planetMesh.scale.setScalar(planetRadius);
      planetVisualGroup.add(planetMesh);

      const cloudUniforms = { uTime: { value: 0 } };
      const cloudMesh = new THREE.Object3D();
      cloudMesh.visible = false;
      planetVisualGroup.add(cloudMesh);

      const showOverviewAtmosphere = planet.kind.includes("giant") || (planetRadius > 0.19 && planet.visuals.atmosphereDensity > 0.32);
      if (showOverviewAtmosphere) {
        const atmosphereMesh = new THREE.Mesh(
          this.planetGeometry,
          new THREE.ShaderMaterial({
            transparent: true,
            side: THREE.BackSide,
            depthWrite: false,
            blending: THREE.NormalBlending,
            uniforms: {
              uColor: { value: new THREE.Color(planet.visuals.colors.atmosphere) },
              uLightDir: { value: this.sunLight.position.clone().normalize() },
              uDensity: { value: planet.visuals.atmosphereDensity * (planet.kind.includes("giant") ? 0.1 : 0.03) },
            },
            vertexShader: ATMOSPHERE_VERTEX_SHADER,
            fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
          }),
        );
        atmosphereMesh.scale.setScalar(planetRadius * 1.024);
        planetVisualGroup.add(atmosphereMesh);
      }

      if (planet.ring) {
        const ringOuterRadius = Math.min(planetRadius * planet.ring.outerFactor, availableLane * 0.22);
        const ringInnerRadius = Math.min(planetRadius * planet.ring.innerFactor, ringOuterRadius * 0.84);
        const ringGeometry = new THREE.RingGeometry(ringInnerRadius, ringOuterRadius, 96);
        const backdropMesh = new THREE.Mesh(
          new THREE.RingGeometry(ringInnerRadius * 0.996, ringOuterRadius * 1.004, 96),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(planet.ring.color).offsetHSL(0, 0, 0.08),
            transparent: true,
            opacity: Math.min(0.24, planet.ring.opacity * 0.24 + 0.12),
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending,
          }),
        );
        backdropMesh.rotation.x = Math.PI / 2;
        backdropMesh.rotation.z = THREE.MathUtils.degToRad(planet.ring.tiltDeg ?? 0);
        satellitePlaneGroup.add(backdropMesh);
        const ringMaterial = createRingMaterial(`${system.inputSeed}:${planet.name}`, planet, ringInnerRadius, ringOuterRadius);
        const ringMesh = new THREE.Mesh(ringGeometry, ringMaterial);
        ringMesh.rotation.x = Math.PI / 2;
        ringMesh.rotation.z = THREE.MathUtils.degToRad(planet.ring.tiltDeg ?? 0);
        satellitePlaneGroup.add(ringMesh);
        ringMaterials.push(ringMaterial);
      }

      const labelStates = {
        normal: createPlanetLabelTexture(planet.name, {}),
        home: createPlanetLabelTexture(planet.name, { isHome: true }),
        selected: createPlanetLabelTexture(planet.name, { isSelected: true }),
        homeSelected: createPlanetLabelTexture(planet.name, { isHome: true, isSelected: true }),
      };
      const initialLabel = index === occupiedIndex ? labelStates.homeSelected : index === this.selectedPlanetIndex ? labelStates.selected : labelStates.normal;
      const labelMaterial = new THREE.SpriteMaterial({
        map: initialLabel.texture,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      });
      const labelSprite = new THREE.Sprite(labelMaterial);
      const labelHeight = planetRadius * 2.2;
      const labelWidth = labelHeight * initialLabel.aspect;
      const labelSide = index % 2 === 0 ? 1 : -1;
      const labelOffset = new THREE.Vector3(
        labelSide * planetRadius * (2.4 + (index % 3) * 0.34),
        planetRadius * (2.35 + (index % 3) * 0.22),
        0,
      );
      labelSprite.position.copy(labelOffset);
      labelSprite.scale.set(labelWidth, labelHeight, 1);
      labelSprite.renderOrder = 20;
      planetAnchor.add(labelSprite);

      const leaderGeometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(labelSide * planetRadius * 0.55, planetRadius * 0.58, 0),
        new THREE.Vector3(labelOffset.x * 0.92, labelOffset.y * 0.9, 0),
      ]);
      const leaderLine = new THREE.Line(
        leaderGeometry,
        new THREE.LineBasicMaterial({
          color: index === occupiedIndex ? new THREE.Color("#e9fbff") : new THREE.Color("#88a4bd"),
          transparent: true,
          opacity: index === occupiedIndex ? 0.92 : 0.52,
          depthWrite: false,
        }),
      );
      leaderLine.renderOrder = 19;
      planetAnchor.add(leaderLine);
      planetMesh.userData.planetIndex = index;

      const moonRecords = [];
      planet.moons.forEach((moon, moonIndex) => {
        const moonRadius = moonToSceneRadius(moon);
        const moonOrbitRadius = clampMoonOrbitRadius(
          moonOrbitToSceneRadius(planetRadius, moon.orbitRadiusPlanetRadii),
          planetRadius,
          moonRadius,
          availableLane,
        );
        if (shouldRenderOverviewMoonOrbit(moonIndex, planet.moons.length)) {
          const moonOrbitLine = createOrbitLine(moonOrbitRadius, moon.eccentricity, moon, new THREE.Color("#607083"), 0.06);
          satellitePlaneGroup.add(moonOrbitLine);
        }

        const moonAnchor = new THREE.Group();
        satellitePlaneGroup.add(moonAnchor);

        const moonMesh = new THREE.Mesh(
          this.moonGeometry,
          new THREE.MeshLambertMaterial({
            color: new THREE.Color(moon.color),
          }),
        );
        moonMesh.scale.setScalar(moonRadius);
        moonAnchor.add(moonMesh);

        moonRecords.push({
          anchor: moonAnchor,
          mesh: moonMesh,
          semiMajorAxis: moonOrbitRadius,
          eccentricity: moon.eccentricity,
          displayPeriodSeconds: moonDisplayPeriodSeconds(moon.orbitalPeriodDays),
          phase: moon.phase + moonIndex * 0.07,
          elements: moon,
        });
      });

      this.bodyRecords.push({
        anchor: planetAnchor,
        orbitLine,
        baseOrbitOpacity,
        planetVisualGroup,
        satellitePlaneGroup,
        planetMesh,
        overviewUniforms,
        cloudUniforms,
        cloudMesh,
        labelSprite,
        leaderLine,
        labelOffset,
        labelBaseHeight: labelHeight,
        labelStates,
        planetIndex: index,
        semiMajorAxis,
        eccentricity: planet.eccentricity,
        elements: planet,
        displayPeriodSeconds: planetDisplayPeriodSeconds(planet.orbitalPeriodYears),
        orbitPhase: planet.orbitPhase ?? 0,
        moonRecords,
        ringMaterials,
        axialSpeed: planet.kind.includes("giant") ? 0.005 : 0.0034,
      });
    });

    this.updateOverviewSelectionState();
  }

  updateOverviewSelectionState() {
    this.bodyRecords.forEach((record) => {
      const isHome = this.system && record.planetIndex === this.system.occupiedPlanetIndex;
      const isSelected = record.planetIndex === this.selectedPlanetIndex;
      const planet = this.system.planets[record.planetIndex];
      const labelState = isHome && isSelected ? record.labelStates.homeSelected : isHome ? record.labelStates.home : isSelected ? record.labelStates.selected : record.labelStates.normal;
      record.labelSprite.material.map = labelState.texture;
      record.labelSprite.material.needsUpdate = true;
      const labelHeight = planetToSceneRadius(planet) * (isHome ? 2.45 : isSelected ? 2.3 : 2.2);
      const labelWidth = labelHeight * labelState.aspect;
      record.labelSprite.scale.set(labelWidth, labelHeight, 1);
      record.labelSprite.material.opacity = isHome ? 1 : isSelected ? 0.96 : 0.78;
      const offsetScale = isHome ? 1.08 : isSelected ? 1.03 : 1;
      record.labelOffsetScale = offsetScale;
      record.labelSprite.position.copy(record.labelOffset).multiplyScalar(offsetScale);
      record.orbitLine.visible = true;
      record.orbitLine.material.opacity = isHome ? 0.3 : isSelected ? Math.max(0.18, record.baseOrbitOpacity) : record.baseOrbitOpacity;
      record.orbitLine.material.color.set(isHome ? this.system.star.lightColor : isSelected ? "#8bdcff" : "#6f8297");
      record.leaderLine.material.opacity = isHome ? 0.96 : isSelected ? 0.74 : 0.52;
      record.leaderLine.material.color.set(isHome ? "#e9fbff" : isSelected ? "#8bdcff" : "#88a4bd");
      const planetRadius = planetToSceneRadius(planet);
      const labelSide = Math.sign(record.labelOffset.x) || 1;
      record.leaderLine.geometry.setFromPoints([
        new THREE.Vector3(labelSide * planetRadius * 0.55, planetRadius * 0.58, 0),
        new THREE.Vector3(record.labelOffset.x * 0.92 * offsetScale, record.labelOffset.y * 0.9 * offsetScale, 0),
      ]);
    });
  }

  updateOverviewLabelLayout() {
    const placed = [];
    this.bodyRecords.forEach((record) => {
      const offsetScale = record.labelOffsetScale ?? 1;
      const baseLabelPosition = record.labelOffset.clone().multiplyScalar(offsetScale);
      record.labelSprite.position.copy(baseLabelPosition);

      const worldPosition = record.labelSprite.getWorldPosition(new THREE.Vector3()).project(this.camera);
      const screenX = ((worldPosition.x + 1) * 0.5) * this.viewportElement.clientWidth;
      const screenY = ((1 - worldPosition.y) * 0.5) * this.viewportElement.clientHeight;
      let extraY = 0;
      const maxExtraY = 1.1;

      for (const previous of placed) {
        const overlapsX = Math.abs(screenX - previous.x) < (record.labelSprite.scale.x + previous.width) * 16;
        const overlapsY = Math.abs(screenY + extraY - previous.y) < 34;
        if (overlapsX && overlapsY) {
          extraY = Math.min(maxExtraY, extraY + 0.22);
        }
      }

      record.labelSprite.position.set(baseLabelPosition.x, baseLabelPosition.y + extraY, baseLabelPosition.z);
      const labelSide = Math.sign(record.labelOffset.x) || 1;
      const planetRadius = planetToSceneRadius(this.system.planets[record.planetIndex]);
      record.leaderLine.geometry.setFromPoints([
        new THREE.Vector3(labelSide * planetRadius * 0.55, planetRadius * 0.58, 0),
        new THREE.Vector3(record.labelSprite.position.x * 0.92, record.labelSprite.position.y * 0.9, 0),
      ]);

      placed.push({
        x: screenX,
        y: screenY + extraY * 100,
        width: record.labelSprite.scale.x,
      });
    });
  }

  handlePointerUp(event) {
    if (!this.ready || this.mode !== "system" || !this.onPlanetActivate) {
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const targets = this.bodyRecords.map((record) => record.planetMesh);
    const intersections = this.raycaster.intersectObjects(targets, false);
    const picked = intersections.find((entry) => typeof entry.object.userData?.planetIndex === "number");
    if (picked) {
      this.onPlanetActivate(picked.object.userData.planetIndex);
    }
  }

  buildStarfield(seed) {
    const rand = createPRNG(`stars:${seed}`);
    const starCount = 1800;
    const positions = new Float32Array(starCount * 3);

    for (let index = 0; index < starCount; index += 1) {
      const radius = 60 + rand() * 120;
      const theta = rand() * TAU;
      const phi = Math.acos(2 * rand() - 1);
      positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[index * 3 + 1] = radius * Math.cos(phi);
      positions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }

    this.starfieldGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  }

  resize() {
    if (!this.ready) {
      return;
    }

    const width = this.viewportElement.clientWidth;
    const height = this.viewportElement.clientHeight;
    if (!width || !height) {
      return;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.controls.update();

    if (this.onResize) {
      this.onResize();
    }
  }

  animate() {
    if (!this.ready) {
      return;
    }

    const elapsed = this.clock.getElapsedTime();

    this.bodyRecords.forEach((record) => {
      record.overviewUniforms.uTime.value = elapsed;
      record.cloudUniforms.uTime.value = elapsed;
      record.ringMaterials.forEach((material) => {
        material.uniforms.uTime.value = elapsed;
        material.uniforms.uLightDir.value.copy(this.sunLight.position).normalize();
      });
      const orbitPosition = positionOnOrbit(
        record.semiMajorAxis,
        record.eccentricity,
        record.orbitPhase + (elapsed / record.displayPeriodSeconds) * TAU,
        record.elements,
      );
      record.anchor.position.copy(orbitPosition);
      record.planetMesh.rotation.y += record.axialSpeed;
      record.cloudMesh.rotation.y += record.axialSpeed * 0.72;

      record.moonRecords.forEach((moon) => {
        const moonPosition = positionOnOrbit(
          moon.semiMajorAxis,
          moon.eccentricity,
          moon.phase + (elapsed / moon.displayPeriodSeconds) * TAU,
          moon.elements,
        );
        moon.anchor.position.copy(moonPosition);
        moon.mesh.rotation.y += 0.012;
      });
    });

    if (this.mode === "system") {
      this.updateOverviewLabelLayout();
    }

    this.meteorRecords.forEach((meteor) => {
      const cycle = (elapsed + meteor.delay) / meteor.duration;
      const phase = cycle - Math.floor(cycle);
      const progress = phase;
      meteor.anchor.position.copy(meteor.start).addScaledVector(meteor.direction, meteor.distance * progress);
      meteor.line.material.opacity = Math.max(0, smoothPulse(progress) ** 3) * (0.34 + Math.sin(elapsed * 4 + meteor.flicker) * 0.08);
    });

    this.detailUniforms.uTime.value = elapsed;
    this.detailCloudUniforms.uTime.value = elapsed;
    this.detailRingMaterials.forEach((material) => {
      material.uniforms.uTime.value = elapsed;
      material.uniforms.uLightDir.value.copy(this.sunLight.position).normalize();
    });
    this.updateDetailRenderProfile();
    this.detailPlanetGroup.rotation.y += 0.0018;
    this.detailCloudMesh.rotation.y += 0.0012;
    this.detailCloudMesh.rotation.x = Math.sin(elapsed * 0.08) * 0.04;
    this.detailMoonRecords.forEach((moon) => {
      const moonPosition = positionOnOrbit(
        moon.semiMajorAxis,
        moon.eccentricity,
        moon.phase + (elapsed / moon.displayPeriodSeconds) * TAU,
        moon.elements,
      );
      moon.anchor.position.copy(moonPosition);
      moon.mesh.rotation.y += 0.01;
    });
    this.detailArtificialRecords.forEach((record) => {
      const craftPosition = positionOnOrbit(
        record.semiMajorAxis,
        record.eccentricity,
        record.phase + (elapsed / record.displayPeriodSeconds) * TAU,
        record.elements,
      );
      record.anchor.position.copy(craftPosition);
      record.craft.rotation.y += record.spinSpeed;
      record.craft.rotation.z = Math.sin(elapsed * 1.1 + record.phase) * 0.12;
    });
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(() => this.animate());
  }
}
