export const OVERVIEW_VERTEX_SHADER = `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const OVERVIEW_FRAGMENT_SHADER = `
  precision highp float;

  #define PI 3.14159265359
  #define MAX_PLANETS 12
  #define MAX_MOONS 48
  #define MAX_RINGS 12
  #define MAX_METEORS 6

  varying vec2 vUv;

  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uPlanetCount;
  uniform float uMoonCount;
  uniform float uRingCount;
  uniform float uMeteorCount;
  uniform vec2 uSunPosition;
  uniform vec3 uSunColor;
  uniform float uSunRadius;
  uniform vec4 uPlanetBodies[MAX_PLANETS];
  uniform vec3 uPlanetColors[MAX_PLANETS];
  uniform vec4 uPlanetOrbits[MAX_PLANETS];
  uniform vec2 uPlanetOrbitRot[MAX_PLANETS];
  uniform vec4 uMoonBodies[MAX_MOONS];
  uniform vec3 uMoonColors[MAX_MOONS];
  uniform vec4 uRingBodies[MAX_RINGS];
  uniform vec3 uRingColors[MAX_RINGS];
  uniform vec4 uMeteors[MAX_METEORS];
  uniform vec3 uMeteorColors[MAX_METEORS];

  float sdCircle(vec2 p, vec2 c, float r) {
    return length(p - c) - r;
  }

  float sdEllipse(vec2 p, vec2 center, vec2 axis, vec2 rot) {
    vec2 q = p - center;
    q = vec2(dot(q, vec2(rot.x, rot.y)), dot(q, vec2(-rot.y, rot.x)));
    float k = length(q / axis);
    return abs(k - 1.0) * min(axis.x, axis.y);
  }

  float sdRing(vec2 p, vec2 center, float innerRadius, float outerRadius) {
    float l = length(p - center);
    return max(innerRadius - l, l - outerRadius);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * vec3(.1031, .11369, .13787));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  float starLayer(vec2 p, float scale, float intensity) {
    vec2 cell = floor(p * scale);
    vec2 local = fract(p * scale) - 0.5;
    float spark = smoothstep(0.98, 1.0, hash21(cell));
    float shape = smoothstep(intensity, 0.0, length(local));
    return spark * shape;
  }

  float fallingStar(vec2 p, vec4 meteor) {
    vec2 a = meteor.xy;
    vec2 b = meteor.zw;
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
    vec2 d = pa - ba * h;
    return h * smoothstep(0.018, 0.0, length(d));
  }

  vec3 calcBgColor(vec2 p) {
    vec3 color = vec3(0.008, 0.012, 0.028);
    color += vec3(starLayer(p + vec2(uTime * 0.003, 0.0), 24.0, 0.12)) * vec3(0.28, 0.45, 0.75);
    color += vec3(starLayer(p - vec2(0.0, uTime * 0.004), 38.0, 0.11)) * vec3(0.55, 0.32, 0.78);
    color += vec3(starLayer(p + vec2(uTime * 0.002, uTime * 0.001), 54.0, 0.10)) * vec3(0.62, 0.58, 0.38);
    return color;
  }

  vec3 lightPlanet(vec2 p, vec2 center, float radius, vec3 baseColor, float stripeK) {
    vec2 local = (p - center) / radius;
    float rr = dot(local, local);
    if (rr > 1.0) {
      return vec3(0.0);
    }

    vec3 normal = normalize(vec3(local, sqrt(max(1.0 - rr, 0.0))));
    vec2 sunDir2 = normalize(uSunPosition - center);
    vec3 lightDir = normalize(vec3(sunDir2, 0.65));
    float diffuse = max(dot(normal, lightDir), 0.0);
    float stripe = sin(local.y * stripeK) * 0.1 + 0.92;
    float fresnel = pow(1.0 - max(normal.z, 0.0), 3.0);
    return baseColor * stripe * (0.18 + diffuse * 0.92) + fresnel * baseColor * 0.12;
  }

  vec3 ringColor(vec2 p, vec4 ringBody, vec3 color) {
    vec2 d = p - ringBody.xy;
    float radius = length(d);
    float stripe = sin(radius * 160.0) * 0.18 + sin(radius * 64.0) * 0.12 + 0.7;
    float alpha = smoothstep(ringBody.z, ringBody.z + 0.008, radius) * (1.0 - smoothstep(ringBody.w - 0.008, ringBody.w, radius));
    return color * stripe * alpha;
  }

  void main() {
    vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    vec2 p = (vUv * 2.0 - 1.0) * aspect;
    vec3 color = calcBgColor(p);

    for (int i = 0; i < MAX_METEORS; i += 1) {
      if (float(i) >= uMeteorCount) {
        continue;
      }
      color += fallingStar(p, uMeteors[i]) * uMeteorColors[i];
    }

    float sunDist = sdCircle(p, uSunPosition, uSunRadius);
    float sunGlow = 0.03 / max(length(p - uSunPosition) - uSunRadius * 0.4, 0.02);
    color += sunGlow * uSunColor * 0.42;

    for (int i = 0; i < MAX_PLANETS; i += 1) {
      if (float(i) >= uPlanetCount) {
        continue;
      }
      float orbitMask = smoothstep(0.01, 0.0, sdEllipse(p, uPlanetOrbits[i].xy, uPlanetOrbits[i].zw, uPlanetOrbitRot[i]));
      color = mix(color, color + vec3(0.12) * orbitMask, 0.42);
    }

    for (int i = 0; i < MAX_RINGS; i += 1) {
      if (float(i) >= uRingCount) {
        continue;
      }
      color += ringColor(p, uRingBodies[i], uRingColors[i]);
    }

    for (int i = 0; i < MAX_MOONS; i += 1) {
      if (float(i) >= uMoonCount) {
        continue;
      }
      float d = sdCircle(p, uMoonBodies[i].xy, uMoonBodies[i].z);
      if (d < 0.0) {
        color = lightPlanet(p, uMoonBodies[i].xy, uMoonBodies[i].z, uMoonColors[i], uMoonBodies[i].w);
      }
    }

    for (int i = 0; i < MAX_PLANETS; i += 1) {
      if (float(i) >= uPlanetCount) {
        continue;
      }
      float d = sdCircle(p, uPlanetBodies[i].xy, uPlanetBodies[i].z);
      if (d < 0.0) {
        color = lightPlanet(p, uPlanetBodies[i].xy, uPlanetBodies[i].z, uPlanetColors[i], uPlanetBodies[i].w);
      }
    }

    if (sunDist < 0.0) {
      vec2 local = (p - uSunPosition) / max(uSunRadius, 0.0001);
      float glowNoise = hash31(vec3(local * 14.0, floor(uTime * 0.7)));
      float corona = 1.0 - length(local);
      color = uSunColor * (1.2 + corona * 0.65 + glowNoise * 0.18);
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;
