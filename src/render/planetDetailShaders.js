export const PLANET_VERTEX_SHADER = `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  varying float vHeight;
  varying float vLatitude;

  uniform vec4 uSeed;
  uniform float uSurfaceScale;
  uniform float uMountainScale;
  uniform float uBanding;
  uniform float uGasGiant;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i);
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  float fbm(vec3 p) {
    float value = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 6; i++) {
      value += valueNoise(p) * amp;
      p = p * 2.03 + vec3(17.0, 31.0, 13.0);
      amp *= 0.52;
    }
    return value;
  }

  void main() {
    float baseRadius = length(position);
    vec3 unitPos = normalize(position);
    vec3 seedOffset = uSeed.xyz * 29.0 + vec3(3.0, 11.0, 23.0);
    float latitude = asin(clamp(unitPos.y, -1.0, 1.0));
    float latitudeMask = abs(unitPos.y);

    float height;
    float displacement;

    if (uGasGiant > 0.5) {
      float bands = sin(latitude * (8.0 + uBanding * 12.0) + fbm(unitPos.xzy * 3.2 + seedOffset) * 2.8);
      float storms = fbm(vec3(unitPos.x * 5.0, latitude * 7.0, unitPos.z * 5.0) + seedOffset * 1.7);
      height = 0.52 + bands * 0.12 + (storms - 0.5) * 0.08;
      displacement = 1.0 + (storms - 0.5) * uMountainScale * 0.12;
    } else {
      vec3 warp = vec3(
        fbm(unitPos * (uSurfaceScale * 0.8) + seedOffset),
        fbm(unitPos.zxy * (uSurfaceScale * 0.9) + seedOffset * 1.3),
        fbm(unitPos.yzx * (uSurfaceScale * 0.86) + seedOffset * 1.7)
      );
      float continents = fbm(unitPos * uSurfaceScale + warp * 1.1 + seedOffset);
      float ridges = 1.0 - abs(fbm(unitPos * (uSurfaceScale * 2.2) + warp * 0.7 + seedOffset * 1.4) * 2.0 - 1.0);
      float craters = fbm(unitPos * (uSurfaceScale * 3.6) + seedOffset * 2.2);
      height = continents * 0.64 + ridges * 0.28 + craters * 0.08;
      displacement = 1.0 + pow(max(height - 0.34, 0.0), 2.2) * uMountainScale * (1.0 - latitudeMask * 0.12);
    }

    vec3 displaced = unitPos * baseRadius * displacement;
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normalize(displaced));
    vHeight = height;
    vLatitude = latitude;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const PLANET_FRAGMENT_SHADER = `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  varying float vHeight;
  varying float vLatitude;

  uniform float uOceanLevel;
  uniform float uAtmosphereDensity;
  uniform float uDryness;
  uniform float uIceAmount;
  uniform float uBanding;
  uniform float uStorminess;
  uniform float uGasGiant;
  uniform float uRoughness;
  uniform float uBiosphere;
  uniform float uHazard;
  uniform float uCityLights;
  uniform float uPollution;
  uniform vec3 uLandLow;
  uniform vec3 uLandHigh;
  uniform vec3 uOceanDeep;
  uniform vec3 uOceanShallow;
  uniform vec3 uLightDir;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i);
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  float fbm(vec3 p) {
    float value = 0.0;
    float amp = 0.54;
    for (int i = 0; i < 5; i++) {
      value += valueNoise(p) * amp;
      p = p * 2.05 + vec3(19.0, 7.0, 31.0);
      amp *= 0.52;
    }
    return value;
  }

  float fresnel(vec3 normal, vec3 viewDir, float power) {
    return pow(1.0 - max(dot(normal, viewDir), 0.0), power);
  }

  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    vec3 lightDir = normalize(uLightDir);
    float nDotL = dot(normal, lightDir);
    float day = smoothstep(-0.16 - uAtmosphereDensity * 0.12, 0.95, nDotL);
    float latitudeMask = abs(sin(vLatitude));
    float rim = fresnel(normal, viewDir, 3.0 - uAtmosphereDensity * 0.7);
    float halfLambert = clamp(nDotL * 0.5 + 0.5, 0.0, 1.0);
    vec3 surfaceColor;
    float waterMask = 0.0;

    if (uGasGiant > 0.5) {
      float stripes = sin(vLatitude * (11.0 + uBanding * 14.0) + vHeight * 10.0);
      float turbulence = fbm(normal.xzy * 4.0 + vec3(vHeight * 2.4, vLatitude * 6.0, vHeight * 1.6));
      float stormBand = smoothstep(0.58, 0.86, turbulence + uStorminess * 0.18);
      vec3 bandLow = mix(uLandLow, uOceanDeep, 0.24 + uBanding * 0.16);
      vec3 bandHigh = mix(uLandHigh, uOceanShallow, 0.34 + uStorminess * 0.18);
      surfaceColor = mix(bandLow, bandHigh, stripes * 0.5 + 0.5);
      surfaceColor = mix(surfaceColor, uOceanShallow, stormBand * 0.28);
      surfaceColor = mix(surfaceColor, vec3(0.82, 0.48, 0.18), uHazard * stormBand * 0.18);
      surfaceColor *= 0.86 + turbulence * 0.28;
    } else {
      float waterBlend = smoothstep(uOceanLevel - 0.08, uOceanLevel + 0.04, vHeight);
      waterMask = 1.0 - waterBlend;
      float coastalMask = smoothstep(uOceanLevel - 0.03, uOceanLevel + 0.02, vHeight) - smoothstep(uOceanLevel + 0.02, uOceanLevel + 0.08, vHeight);
      float moistureNoise = fbm(normal * 4.8 + vec3(3.0, 7.0, 11.0));
      float dryMask = smoothstep(0.38, 0.88, uDryness + latitudeMask * 0.16 + (moistureNoise - 0.5) * 0.22);
      float iceMask = smoothstep(0.46, 0.88, latitudeMask * 0.76 + uIceAmount * 0.78 + max(vHeight - 0.62, 0.0) * 0.4);
      float biosphereNoise = fbm(normal.zxy * 6.4 + vec3(11.0, 4.0, 17.0));
      float hazardNoise = fbm(normal.yzx * 9.2 + vec3(vHeight * 2.2, 13.0, 5.0));

      vec3 oceanColor = mix(uOceanDeep, uOceanShallow, smoothstep(uOceanLevel - 0.16, uOceanLevel + 0.02, vHeight));
      vec3 landColor = mix(uLandLow, uLandHigh, smoothstep(uOceanLevel + 0.02, 0.92, vHeight));
      landColor = mix(landColor, mix(uLandLow, vec3(0.74, 0.62, 0.42), 0.6), dryMask * (1.0 - iceMask) * 0.55);
      float biosphereMask = smoothstep(0.42, 0.82, biosphereNoise + waterBlend * 0.22 - dryMask * 0.16);
      landColor = mix(landColor, vec3(0.16, 0.44, 0.18), biosphereMask * uBiosphere * (1.0 - iceMask) * waterBlend * 0.7);
      float hazardMask = smoothstep(0.74, 0.96, hazardNoise + max(vHeight - (uOceanLevel + 0.18), 0.0) * 0.9 + uHazard * 0.34);
      landColor = mix(landColor, vec3(0.98, 0.38, 0.12), hazardMask * uHazard * (1.0 - waterMask) * 0.56);
      landColor = mix(landColor, vec3(0.95, 0.97, 0.99), iceMask * 0.94);
      landColor = mix(landColor, vec3(0.48, 0.43, 0.39), uPollution * 0.26 * (1.0 - iceMask));
      surfaceColor = mix(oceanColor, landColor, waterBlend);
      surfaceColor += coastalMask * vec3(0.14, 0.11, 0.07);
    }

    vec3 litColor = surfaceColor * (0.12 + halfLambert * (0.92 + uAtmosphereDensity * 0.18));
    litColor += rim * mix(vec3(0.03, 0.05, 0.08), vec3(0.12, 0.18, 0.24), uAtmosphereDensity);
    litColor += max(-nDotL, 0.0) * uAtmosphereDensity * vec3(0.01, 0.02, 0.04);
    float cityNoise = fbm(normal * 17.0 + vec3(4.0, 12.0, 8.0));
    float cityMask = smoothstep(0.66, 0.9, cityNoise + (1.0 - waterMask) * 0.18 - uHazard * 0.06);
    litColor += vec3(1.0, 0.76, 0.38) * max(-nDotL, 0.0) * cityMask * uCityLights * (0.24 + uPollution * 0.16);
    litColor += vec3(0.08, 0.06, 0.03) * uHazard * max(-nDotL, 0.0) * (1.0 - waterMask);
    litColor *= mix(0.22 + uAtmosphereDensity * 0.06, 1.0, day);

    gl_FragColor = vec4(litColor, 1.0);
  }
`;

export const CLOUD_VERTEX_SHADER = `
  varying vec3 vNormalDir;
  varying vec3 vWorldPosition;
  varying vec3 vUnitPosition;

  void main() {
    vec3 unitPos = normalize(position);
    float baseRadius = length(position);
    vec3 displaced = unitPos * baseRadius * 1.018;
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPosition = worldPosition.xyz;
    vNormalDir = normalize(mat3(modelMatrix) * unitPos);
    vUnitPosition = unitPos;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const CLOUD_FRAGMENT_SHADER = `
  varying vec3 vNormalDir;
  varying vec3 vWorldPosition;
  varying vec3 vUnitPosition;

  uniform float uTime;
  uniform vec4 uSeed;
  uniform float uCloudDensity;
  uniform float uStorminess;
  uniform float uAtmosphereDensity;
  uniform float uGasGiant;
  uniform float uPollution;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i);
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  float fbm(vec3 p) {
    float value = 0.0;
    float amp = 0.56;
    for (int i = 0; i < 5; i++) {
      value += valueNoise(p) * amp;
      p = p * 2.0 + vec3(17.0, 9.0, 29.0);
      amp *= 0.52;
    }
    return value;
  }

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float horizon = pow(1.0 - max(dot(normalize(vNormalDir), viewDir), 0.0), 2.6);
    vec3 flow = vec3(uTime * mix(0.008, 0.024, uGasGiant), uTime * 0.01, 0.0);
    float coverage = fbm(vUnitPosition * mix(5.0, 7.4, uGasGiant) + uSeed.xyz * 13.0 + flow);
    float detail = fbm(vUnitPosition.zxy * 10.0 + uSeed.yzw * 17.0 - flow * 1.2);
    float cloud = mix(coverage, detail, 0.28 + uStorminess * 0.18);
    float threshold = mix(0.9, 0.56, uCloudDensity);
    float mask = smoothstep(threshold, threshold + 0.16, cloud);
    float alpha = mask * mix(0.04, 0.18, uAtmosphereDensity) + horizon * (0.02 + uAtmosphereDensity * 0.08) + uPollution * 0.05;
    vec3 color = mix(vec3(0.55, 0.62, 0.7), vec3(0.92, 0.95, 0.98), mask);
    color = mix(color, vec3(0.82, 0.74, 0.66), uPollution * 0.2);
    gl_FragColor = vec4(color, alpha);
  }
`;

export const ATMOSPHERE_VERTEX_SHADER = `
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec3 unitPos = normalize(position);
    float baseRadius = length(position);
    vec4 worldPosition = modelMatrix * vec4(unitPos * baseRadius * 1.08, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * unitPos);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const ATMOSPHERE_FRAGMENT_SHADER = `
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  uniform vec3 uColor;
  uniform vec3 uLightDir;
  uniform float uDensity;
  uniform float uAura;
  uniform float uPollution;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    vec3 normal = normalize(vWorldNormal);
    float rim = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.3);
    float daySide = pow(max(dot(normal, normalize(uLightDir)), 0.0), 1.4);
    float glow = rim * (0.14 + uDensity * 0.52) + rim * daySide * (0.2 + uDensity * 0.26);
    float nightSide = pow(max(dot(normal, normalize(-uLightDir)), 0.0), 1.8);
    float aurora = rim * nightSide * (0.08 + uAura * 0.46);
    vec3 glowColor = mix(uColor, vec3(0.34, 0.94, 0.68), uAura * 0.4);
    glowColor = mix(glowColor, vec3(0.94, 0.62, 0.28), uPollution * 0.12);
    gl_FragColor = vec4(glowColor, glow + aurora);
  }
`;
