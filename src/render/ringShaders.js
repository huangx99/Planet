export const RING_VERTEX_SHADER = `
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vRadius01;
  varying float vRadiusActual;
  varying float vTheta;

  uniform float uInnerRadius;
  uniform float uOuterRadius;

  void main() {
    float radius = length(position.xy);
    float width = max(uOuterRadius - uInnerRadius, 0.0001);
    vRadiusActual = radius;
    vRadius01 = clamp((radius - uInnerRadius) / width, 0.0, 1.0);
    vTheta = atan(position.y, position.x) / (6.28318530718) + 0.5;

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const RING_FRAGMENT_SHADER = `
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vRadius01;
  varying float vRadiusActual;
  varying float vTheta;

  uniform sampler2D uProfileTex;
  uniform sampler2D uDisturbanceTex;
  uniform vec3 uLightDir;
  uniform float uInnerRadius;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uRotationScale;
  uniform float uBrightness;
  uniform float uClumpContrast;
  uniform float uDetailStrength;

  void main() {
    vec4 profile = texture2D(uProfileTex, vec2(vRadius01, 0.5));
    float density = profile.a;

    if (density < 0.01) {
      discard;
    }

    float omega = uRotationScale * pow(max(uInnerRadius, 0.001) / max(vRadiusActual, 0.001), 1.5);
    float driftA = fract(vTheta + uTime * omega);
    float driftB = fract(vTheta - uTime * omega * 0.37);
    float disturbA = texture2D(uDisturbanceTex, vec2(driftA, vRadius01)).r;
    float disturbB = texture2D(uDisturbanceTex, vec2(driftB, fract(vRadius01 * 0.79 + 0.11))).g;
    float detailNoise = texture2D(uDisturbanceTex, vec2(fract(driftA * 2.7 + vRadius01 * 0.13), fract(vRadius01 * 1.93 + driftB * 0.41))).b;
    float clump = mix(disturbA, disturbB, 0.42);
    clump = mix(clump, clump * (0.8 + detailNoise * 0.95), uDetailStrength);

    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    vec3 normal = normalize(vWorldNormal);
    vec3 lightDir = normalize(uLightDir);
    float lit = 0.24 + abs(dot(normal, lightDir)) * 0.34;
    float forwardScatter = pow(1.0 - abs(dot(normal, viewDir)), 2.2) * 0.58;
    float densityBoost = mix(1.0 - uClumpContrast, 1.0 + uClumpContrast, clump);
    float alpha = density * densityBoost * uOpacity;

    if (alpha < 0.01) {
      discard;
    }

    vec3 color = profile.rgb * (lit + forwardScatter + detailNoise * uDetailStrength * 0.16) * uBrightness;
    gl_FragColor = vec4(color, alpha);
  }
`;
