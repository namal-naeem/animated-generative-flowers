"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { EffectComposer, Bloom } from "@react-three/postprocessing";

// ================================================
// DETERMINISTIC PRNG & COLOR PALETTE HELPERS
// ================================================

function createRng(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mixColor(out, a, b, t) {
  out.r = a.r + (b.r - a.r) * t;
  out.g = a.g + (b.g - a.g) * t;
  out.b = a.b + (b.b - a.b) * t;
  return out;
}

const PALETTE = {
  emerald: new THREE.Color("#07dc7a"),
  turquoise: new THREE.Color("#00d9f5"),
  electricBlue: new THREE.Color("#1f55ff"),
  violet: new THREE.Color("#6a28f0"),
  lavender: new THREE.Color("#a882ff"),
  magenta: new THREE.Color("#de2085"),
  coral: new THREE.Color("#ff6548"),
  gold: new THREE.Color("#ffc234"),
  iceCyan: new THREE.Color("#7eeeff"),
};

function sampleBioluminescentColor(t, s, hueBias, isEdge, random) {
  const sAbs = Math.abs(s);
  const c = new THREE.Color();
  const tmp = new THREE.Color();

  // Emerald & turquoise throat -> electric blue -> violet -> lavender/magenta/coral/gold
  mixColor(c, PALETTE.emerald, PALETTE.turquoise, smoothstep(0.02, 0.22, t));
  mixColor(c, c, PALETTE.electricBlue, smoothstep(0.18, 0.44, t));
  mixColor(c, c, PALETTE.violet, smoothstep(0.38, 0.62, t));

  const midJewel = mixColor(
    tmp.clone(),
    PALETTE.lavender,
    PALETTE.magenta,
    clamp01(0.20 + hueBias * 0.65)
  );
  mixColor(c, c, midJewel, smoothstep(0.54, 0.80, t));

  const warmAccent = mixColor(
    tmp.clone(),
    PALETTE.coral,
    PALETTE.gold,
    clamp01(0.28 + (1.0 - hueBias) * 0.58 + (t - 0.55) * 0.4)
  );
  const warmWeight =
    smoothstep(0.64, 0.98, t) * (0.35 + 0.42 * (1.0 - hueBias)) +
    (sAbs < 0.14 && t > 0.25 ? 0.30 : 0.0);
  mixColor(c, c, warmAccent, clamp01(warmWeight));

  if (isEdge || sAbs > 0.84) {
    const rim = mixColor(
      tmp.clone(),
      PALETTE.turquoise,
      PALETTE.lavender,
      0.5 + 0.5 * Math.sin(t * 6.0 + hueBias * 6.28)
    );
    mixColor(c, c, rim, isEdge ? 0.48 : 0.28);
  }

  if (random) {
    const roll = random();
    if (roll > 0.88) {
      mixColor(c, c, PALETTE.gold, 0.68);
    } else if (roll > 0.76) {
      mixColor(c, c, PALETTE.turquoise, 0.65);
    } else if (roll > 0.64) {
      mixColor(c, c, PALETTE.coral, 0.60);
    }
  }

  return c;
}

// ================================================
// BOTANICAL STARGAZER LILY TEPAL GEOMETRY
// Alternating 3 outer sepals & 3 inner petals
// Deep funnel throat -> broad curved blade -> recurved pointed tip
// ================================================

const PETAL_CONFIGS = [
  // Outer tepal #1 (upper-right, behind inner petals)
  {
    isInner: false,
    angle: 0.14,
    scale: 1.0,
    cupPitch: 0.02,
    rollTwist: 0.04,
    yawOffset: 0.015,
    radialOffset: 0.155,
    zOffset: -0.045,
    length: 3.26,
    baseHalfWidth: 0.088,
    maxHalfWidth: 0.47,
    thetaBase: 0.23,
    flare: 1.32,
    tipCurl: 0.88,
    twist: 0.08,
    lateralBend: 0.07,
    ruffleAmp: 0.032,
    rufflePhase: 0.5,
    hueBias: 0.78,
    layerShade: 0.80,
    seed: 13,
  },
  // Inner petal #1 (upper-left, broader, overlapping outer #1 & #2)
  {
    isInner: true,
    angle: 1.16,
    scale: 1.01,
    cupPitch: 0.05,
    rollTwist: -0.035,
    yawOffset: -0.015,
    radialOffset: 0.115,
    zOffset: 0.045,
    length: 3.12,
    baseHalfWidth: 0.098,
    maxHalfWidth: 0.59,
    thetaBase: 0.15,
    flare: 1.14,
    tipCurl: 0.70,
    twist: -0.07,
    lateralBend: -0.06,
    ruffleAmp: 0.044,
    rufflePhase: 1.8,
    hueBias: 0.16,
    layerShade: 1.0,
    seed: 29,
  },
  // Outer tepal #2 (lower-left, wider flare and natural gravity)
  {
    isInner: false,
    angle: 2.20,
    scale: 1.0,
    cupPitch: -0.03,
    rollTwist: -0.045,
    yawOffset: 0.015,
    radialOffset: 0.158,
    zOffset: -0.048,
    length: 3.28,
    baseHalfWidth: 0.088,
    maxHalfWidth: 0.46,
    thetaBase: 0.24,
    flare: 1.36,
    tipCurl: 0.82,
    twist: -0.08,
    lateralBend: -0.08,
    ruffleAmp: 0.034,
    rufflePhase: 3.0,
    hueBias: 0.90,
    layerShade: 0.80,
    seed: 43,
  },
  // Inner petal #2 (bottom-front, sweeping outward and overlapping outer #2 & #3)
  {
    isInner: true,
    angle: 3.28,
    scale: 1.02,
    cupPitch: -0.04,
    rollTwist: 0.04,
    yawOffset: 0.02,
    radialOffset: 0.115,
    zOffset: 0.048,
    length: 3.18,
    baseHalfWidth: 0.100,
    maxHalfWidth: 0.61,
    thetaBase: 0.17,
    flare: 1.24,
    tipCurl: 0.78,
    twist: 0.07,
    lateralBend: 0.07,
    ruffleAmp: 0.046,
    rufflePhase: 4.2,
    hueBias: 0.46,
    layerShade: 1.0,
    seed: 59,
  },
  // Outer tepal #3 (lower-right, dramatic backward tip curl)
  {
    isInner: false,
    angle: 4.35,
    scale: 1.01,
    cupPitch: -0.04,
    rollTwist: 0.035,
    yawOffset: -0.015,
    radialOffset: 0.155,
    zOffset: -0.044,
    length: 3.34,
    baseHalfWidth: 0.088,
    maxHalfWidth: 0.48,
    thetaBase: 0.25,
    flare: 1.40,
    tipCurl: 0.96,
    twist: 0.07,
    lateralBend: 0.06,
    ruffleAmp: 0.033,
    rufflePhase: 5.4,
    hueBias: 0.62,
    layerShade: 0.80,
    seed: 71,
  },
  // Inner petal #3 (right, cupped forward, overlapping outer #3 & #1)
  {
    isInner: true,
    angle: 5.38,
    scale: 1.0,
    cupPitch: 0.06,
    rollTwist: -0.04,
    yawOffset: -0.015,
    radialOffset: 0.115,
    zOffset: 0.042,
    length: 3.10,
    baseHalfWidth: 0.098,
    maxHalfWidth: 0.58,
    thetaBase: 0.15,
    flare: 1.12,
    tipCurl: 0.66,
    twist: -0.06,
    lateralBend: -0.05,
    ruffleAmp: 0.043,
    rufflePhase: 1.1,
    hueBias: 0.30,
    layerShade: 1.0,
    seed: 89,
  },
];

function buildPetalSpine(config) {
  const steps = 128;
  const samples = new Array(steps + 1);
  let y = config.radialOffset;
  let z = 0;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const tipFactor = Math.max(0, (t - 0.50) / 0.50);
    const theta =
      config.thetaBase +
      config.flare * smoothstep(0.04, 0.72, t) +
      config.tipCurl * Math.pow(tipFactor, 1.75);

    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    if (i > 0) {
      const prev = samples[i - 1];
      const dt = 1 / steps;
      y += ((prev.sinT + sinT) * 0.5) * config.length * dt;
      z += ((prev.cosT + cosT) * 0.5) * config.length * dt;
    }

    samples[i] = { y, z, sinT, cosT };
  }
  return samples;
}

const PETAL_SPINES = PETAL_CONFIGS.map((cfg) => buildPetalSpine(cfg));

function sampleSpine(spine, t) {
  const scaled = clamp01(t) * (spine.length - 1);
  const idx = Math.min(spine.length - 2, Math.floor(scaled));
  const f = scaled - idx;
  const a = spine[idx];
  const b = spine[idx + 1];
  const sinT = a.sinT + (b.sinT - a.sinT) * f;
  const cosT = a.cosT + (b.cosT - a.cosT) * f;
  const invLen = 1 / Math.hypot(sinT, cosT);
  return {
    y: a.y + (b.y - a.y) * f,
    z: a.z + (b.z - a.z) * f,
    sinT: sinT * invLen,
    cosT: cosT * invLen,
  };
}

function evaluatePetalSurface(
  t,
  s,
  configIndex,
  outPos = new THREE.Vector3(),
  outNormal = null
) {
  const config = PETAL_CONFIGS[configIndex];
  const spine = PETAL_SPINES[configIndex];
  const sp = sampleSpine(spine, t);

  const sAbs = Math.abs(s);
  const sinPiT = Math.sin(Math.PI * t);

  // Connected base around throat -> overlapping bowl belly -> long pointed tip
  const baseClaw = config.baseHalfWidth * Math.pow(1.0 - t, 2.2);
  const bladeEnvelope = Math.pow(
    Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.92))),
    1.45
  );
  const widthWave =
    Math.sin(t * Math.PI * 7.0 + config.rufflePhase) *
    0.016 *
    sinPiT *
    smoothstep(0.24, 0.65, t);

  const halfWidth =
    baseClaw + bladeEnvelope * config.maxHalfWidth + widthWave * sAbs;

  // Cross-sectional 3D folds, central midrib ridge, and wavy edges
  const centerRidge = Math.pow(1.0 - sAbs, 2.3) * 0.10 * sinPiT;
  const twinValley =
    -Math.pow(Math.sin(Math.PI * sAbs), 1.8) * 0.055 * sinPiT;
  const flute =
    Math.cos(s * Math.PI * 3.0) * 0.010 * sinPiT * (1.0 - 0.5 * sAbs);
  const edgeRuffle =
    Math.sin(t * 20.0 + s * 2.2 + config.rufflePhase) *
    config.ruffleAmp *
    Math.pow(sAbs, 2.3) *
    sinPiT *
    smoothstep(0.22, 0.68, t);
  const twistOffset = s * Math.pow(t, 1.75) * config.twist;

  // Normal in the (y, z) spine plane pointing inward/forward toward the bloom center
  const nY = -sp.cosT;
  const nZ = sp.sinT;

  const displacement = centerRidge + twinValley + flute + edgeRuffle + twistOffset;

  // Subtle organic lateral curve along the tepal
  const lateralSweep = config.lateralBend * Math.pow(t, 1.65) * Math.sin(t * Math.PI * 0.82);

  const x = s * halfWidth + lateralSweep;
  const y = sp.y + nY * displacement;
  const z = sp.z + nZ * displacement;

  outPos.set(x, y, z);

  if (outNormal) {
    const eps = 0.008;
    const t2 = Math.min(1.0, t + eps);
    const s2 = s + (s > 0.98 ? -eps : eps);
    const pT = evaluatePetalSurface(t2, s, configIndex, new THREE.Vector3());
    const pS = evaluatePetalSurface(t, s2, configIndex, new THREE.Vector3());
    const dT = pT.sub(outPos);
    const dS = pS.sub(outPos).multiplyScalar(s > 0.98 ? -1 : 1);
    outNormal.crossVectors(dS, dT).normalize();
  }

  return outPos;
}

function createPetalGeometry(configIndex) {
  const geometry = new THREE.BufferGeometry();
  const lengthSegments = 104;
  const widthSegments = 48;

  const positions = [];
  const uvs = [];
  const indices = [];
  const pos = new THREE.Vector3();

  for (let i = 0; i <= lengthSegments; i++) {
    const t = i / lengthSegments;
    for (let j = 0; j <= widthSegments; j++) {
      const u = j / widthSegments;
      const s = u * 2 - 1;

      evaluatePetalSurface(t, s, configIndex, pos);
      positions.push(pos.x, pos.y, pos.z);
      uvs.push(u, t);

      if (i < lengthSegments && j < widthSegments) {
        const a = i * (widthSegments + 1) + j;
        const b = a + widthSegments + 1;
        indices.push(a, b, a + 1);
        indices.push(b, b + 1, a + 1);
      }
    }
  }

  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

// ================================================
// SHARED NORMAL-ALONG WAVE DISPLACEMENT (GLSL)
// Keeps particles glued to breathing 3D curved tepals
// ================================================

const GLSL_PETAL_WAVE = `
  vec3 computePetalMotion(vec3 pos, vec3 nrm, vec2 uv, float time, float seed) {
    float t = uv.y;
    float s = uv.x * 2.0 - 1.0;
    float anchor = smoothstep(0.12, 0.92, t);
    float breathe = sin(time * 0.68 - t * 2.8 + seed) * 0.036 * anchor;
    float edgeRipple = sin(time * 1.18 + s * 4.2 + t * 5.2 + seed * 1.5) * 0.015 * pow(abs(s), 2.2) * sin(t * 3.14159);
    float swayX = sin(time * 0.50 + t * 2.0 + seed * 0.9) * 0.018 * t * t;
    pos += nrm * (breathe + edgeRipple);
    pos.x += swayX;
    return pos;
  }
`;

// ================================================
// PETAL SHADERS (CRISP 3D SILHOUETTE, IRIDESCENCE, CONTROLLED GLOW)
// ================================================

const petalVertexShader = `
  uniform float uTime;
  uniform float uSeed;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  ${GLSL_PETAL_WAVE}

  void main() {
    vUv = uv;
    vec3 pos = computePetalMotion(position, normal, uv, uTime, uSeed);

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const petalFragmentShader = `
  uniform float uTime;
  uniform float uHueBias;
  uniform float uLayerShade;
  uniform float uSeed;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  vec3 iridescentSpectrum(float x) {
    vec3 a = vec3(0.42, 0.36, 0.56);
    vec3 b = vec3(0.46, 0.40, 0.42);
    vec3 c = vec3(1.0, 1.0, 1.0);
    vec3 d = vec3(0.08, 0.34, 0.68);
    return clamp(a + b * cos(6.28318 * (c * x + d)), 0.0, 1.0);
  }

  void main() {
    float t = vUv.y;
    float s = vUv.x * 2.0 - 1.0;
    float sAbs = abs(s);

    // Multicolored jewel palette
    vec3 emerald      = vec3(0.03, 0.85, 0.46);
    vec3 turquoise    = vec3(0.02, 0.84, 0.94);
    vec3 electricBlue = vec3(0.10, 0.31, 0.98);
    vec3 deepViolet   = vec3(0.36, 0.11, 0.88);
    vec3 lavender     = vec3(0.66, 0.48, 0.98);
    vec3 magenta      = vec3(0.86, 0.12, 0.52);
    vec3 coral        = vec3(0.98, 0.38, 0.28);
    vec3 gold         = vec3(0.98, 0.74, 0.20);

    // Vivid green & turquoise throat -> electric blue -> violet -> lavender/magenta -> coral/gold tips
    vec3 baseColor = mix(emerald, turquoise, smoothstep(0.03, 0.22, t));
    baseColor = mix(baseColor, electricBlue, smoothstep(0.18, 0.45, t));
    baseColor = mix(baseColor, deepViolet, smoothstep(0.38, 0.64, t));

    vec3 midJewel = mix(lavender, magenta, clamp(0.20 + uHueBias * 0.65, 0.0, 1.0));
    baseColor = mix(baseColor, midJewel, smoothstep(0.54, 0.82, t));

    vec3 tipJewel = mix(coral, gold, clamp(0.28 + (1.0 - uHueBias) * 0.60, 0.0, 1.0));
    float tipBlend = smoothstep(0.68, 0.98, t) * (0.36 + 0.44 * (1.0 - uHueBias));
    baseColor = mix(baseColor, tipJewel, tipBlend);

    // Midrib keel glow & fine botanical nectar veins
    float midribMask = exp(-sAbs * sAbs * 38.0) * (1.0 - smoothstep(0.78, 1.0, t));
    vec3 midribColor = mix(turquoise, mix(electricBlue, gold, smoothstep(0.32, 0.88, t)), smoothstep(0.15, 0.68, t));
    baseColor = mix(baseColor, midribColor, midribMask * 0.65);

    float veinWave = pow(max(0.5 + 0.5 * cos(s * 26.0 - t * 3.2 * sign(s + 0.0001)), 0.0), 7.0);
    float veinFade = smoothstep(0.08, 0.28, t) * (1.0 - smoothstep(0.66, 0.95, t)) * (1.0 - sAbs * 0.55);
    vec3 veinColor = mix(turquoise, mix(lavender, coral, uHueBias), t);
    baseColor += veinColor * veinWave * veinFade * 0.20;

    // Subtle bioluminescent Stargazer spots
    vec2 grid = vUv * vec2(20.0, 42.0);
    vec2 cell = floor(grid);
    vec2 local = fract(grid);
    float rnd = hash(cell + uSeed * 0.13);
    vec2 spotCenter = vec2(hash(cell + 14.2), hash(cell + 41.9));
    float distSpot = length((local - spotCenter) * vec2(1.0, 1.25));
    float spotMask =
      smoothstep(0.20, 0.03, distSpot) *
      step(0.60, rnd) *
      smoothstep(0.15, 0.28, t) *
      (1.0 - smoothstep(0.58, 0.80, t)) *
      (1.0 - smoothstep(0.65, 0.92, sAbs));
    float spotTwinkle = 0.72 + 0.28 * sin(uTime * 1.7 + rnd * 25.0);
    vec3 spotColor = mix(coral, gold, hash(cell + 7.7));
    spotColor = mix(spotColor, turquoise, step(0.84, rnd));
    baseColor += spotColor * spotMask * spotTwinkle * 0.55;

    // 3D Shading, Deep Throat Shadow & Overlapping Whorl Depth
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) {
      N = -N;
    }
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

    vec3 keyDir = normalize(vec3(-0.45, 0.82, 0.65));
    vec3 rimDir = normalize(vec3(0.68, 0.35, -0.78));
    vec3 fillDir = normalize(vec3(0.40, -0.70, 0.45));
    vec3 coreDir = normalize(vec3(0.0, 0.0, 0.35) - vWorldPos);

    float keyDiff = max(dot(N, keyDir), 0.0);
    float fillDiff = max(dot(N, fillDir), 0.0);
    float coreDiff = max(dot(N, coreDir), 0.0);

    vec3 H1 = normalize(keyDir + V);
    vec3 H2 = normalize(rimDir + V);
    float spec1 = pow(max(dot(N, H1), 0.0), 38.0);
    float spec2 = pow(max(dot(N, H2), 0.0), 24.0);

    // Translucent subsurface transmission without overexposure
    float backScatter = pow(clamp(dot(V, -rimDir), 0.0, 1.0), 2.8) * (0.25 + 0.55 * sAbs);
    float throatDepthGlow = exp(-t * 4.5) * (0.78 + 0.22 * sin(uTime * 1.3));

    // Strong depth contrast inside deep funnel throat and beneath overlapping inner petals
    float throatAO = mix(0.24, 1.0, smoothstep(0.0, 0.28, t));
    float foldCrease = 1.0 - 0.28 * pow(max(sin(3.14159 * sAbs), 0.0), 1.6) * sin(3.14159 * t);
    float depthShadow = throatAO * foldCrease * uLayerShade;

    // Subtle thin-film iridescence
    float fresnel = pow(max(1.0 - ndotv, 0.0), 2.8);
    float iridPhase = (1.0 - ndotv) * 0.85 + t * 0.40 + uHueBias * 0.5 + uTime * 0.025;
    vec3 iridColor = iridescentSpectrum(iridPhase);

    vec3 shaded = baseColor * (0.22 + 0.68 * keyDiff + 0.24 * fillDiff) * depthShadow;
    shaded += baseColor * coreDiff * 0.20 * uLayerShade;
    shaded += vec3(0.22, 0.85, 1.0) * spec1 * 0.30;
    shaded += mix(coral, lavender, uHueBias) * spec2 * 0.24;
    shaded += mix(electricBlue, coral, 0.5 + 0.5 * sin(t * 4.0 + uHueBias * 3.0)) * backScatter * 0.28;

    // Deep throat emerald-turquoise inner glow
    vec3 throatTint = mix(emerald, turquoise, smoothstep(0.0, 0.18, t));
    shaded += throatTint * throatDepthGlow * (0.52 - 0.24 * sAbs);

    // Crisp, colorful rim contour (no white blowout)
    float edgeMask = clamp(smoothstep(0.84, 1.0, sAbs) + smoothstep(0.88, 1.0, t) * 0.4, 0.0, 1.0);
    shaded += iridColor * fresnel * (0.28 + 0.22 * edgeMask);
    shaded += mix(turquoise, lavender, 0.5) * pow(edgeMask, 2.4) * 0.14;

    float micro = hash(floor(vUv * 900.0));
    shaded += (micro - 0.5) * 0.016;

    gl_FragColor = vec4(shaded, 1.0);
  }
`;

// ================================================
// PETAL PARTICLE SYSTEM (SURFACE + TIGHT AURA + SPARKLES)
// ================================================

function createPetalParticles(configIndex) {
  const config = PETAL_CONFIGS[configIndex];
  const geometry = new THREE.BufferGeometry();
  const rng = createRng(config.seed * 131 + 7);

  const totalCount = 3400;
  const positions = new Float32Array(totalCount * 3);
  const normals = new Float32Array(totalCount * 3);
  const colors = new Float32Array(totalCount * 3);
  const aUv = new Float32Array(totalCount * 2);
  const aSize = new Float32Array(totalCount);
  const aPhase = new Float32Array(totalCount);
  const aSpeed = new Float32Array(totalCount);
  const aKind = new Float32Array(totalCount); // 0 = surface, 1 = edge aura, 2 = star sparkle

  const pos = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i < totalCount; i++) {
    let kind = 0;
    if (i >= 2250 && i < 3070) {
      kind = 1; // tight edge aura
    } else if (i >= 3070) {
      kind = 2; // star sparkle
    }

    let t;
    let s;
    let normalLift;
    let edgeOutward = 0;

    if (kind === 1) {
      const isTip = rng() > 0.80;
      if (isTip) {
        t = 0.82 + rng() * 0.175;
        s = (rng() * 2 - 1) * (0.25 + rng() * 0.75);
      } else {
        t = 0.08 + rng() * 0.90;
        const side = rng() > 0.5 ? 1 : -1;
        s = side * (0.93 + rng() * 0.07);
      }
      normalLift = (rng() - 0.45) * 0.032;
      edgeOutward = 0.005 + Math.pow(rng(), 1.5) * 0.042;
    } else if (kind === 2) {
      t = 0.08 + rng() * 0.90;
      if (rng() > 0.62) {
        const side = rng() > 0.5 ? 1 : -1;
        s = side * (0.80 + rng() * 0.18);
      } else {
        s = (rng() * 2 - 1) * 0.86;
      }
      normalLift = 0.010 + rng() * 0.022;
    } else {
      t = 0.04 + Math.pow(rng(), 0.95) * 0.94;
      const bias = rng();
      if (bias < 0.24) {
        s = (rng() - 0.5) * 0.22;
      } else if (bias < 0.46) {
        const side = rng() > 0.5 ? 1 : -1;
        s = side * (0.52 + rng() * 0.42);
      } else {
        s = rng() * 2 - 1;
      }
      normalLift = 0.005 + rng() * 0.014;
    }

    evaluatePetalSurface(t, s, configIndex, pos, normal);

    const sideSign = s >= 0 ? 1 : -1;
    positions[i * 3] =
      pos.x + normal.x * normalLift + sideSign * edgeOutward + (rng() - 0.5) * 0.010;
    positions[i * 3 + 1] = pos.y + normal.y * normalLift + (rng() - 0.5) * 0.010;
    positions[i * 3 + 2] = pos.z + normal.z * normalLift + (rng() - 0.5) * 0.010;

    normals[i * 3] = normal.x;
    normals[i * 3 + 1] = normal.y;
    normals[i * 3 + 2] = normal.z;

    aUv[i * 2] = (s + 1) * 0.5;
    aUv[i * 2 + 1] = t;

    const color = sampleBioluminescentColor(t, s, config.hueBias, kind === 1, rng);
    const intensity =
      kind === 2
        ? 0.82 + rng() * 0.28
        : kind === 1
          ? 0.42 + rng() * 0.34
          : 0.42 + rng() * 0.44;

    colors[i * 3] = color.r * intensity;
    colors[i * 3 + 1] = color.g * intensity;
    colors[i * 3 + 2] = color.b * intensity;

    if (kind === 0) {
      aSize[i] = 0.11 + rng() * 0.13;
      aSpeed[i] = 1.1 + rng() * 2.0;
    } else if (kind === 1) {
      aSize[i] = 0.18 + rng() * 0.20;
      aSpeed[i] = 0.8 + rng() * 1.4;
    } else {
      aSize[i] = 0.34 + rng() * 0.38;
      aSpeed[i] = 1.6 + rng() * 2.6;
    }

    aPhase[i] = rng() * Math.PI * 2;
    aKind[i] = kind;
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aUv", new THREE.BufferAttribute(aUv, 2));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
  geometry.setAttribute("aSpeed", new THREE.BufferAttribute(aSpeed, 1));
  geometry.setAttribute("aKind", new THREE.BufferAttribute(aKind, 1));

  return geometry;
}

const particleVertexShader = `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSeed;

  attribute vec3 aColor;
  attribute vec2 aUv;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aKind;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vKind;

  ${GLSL_PETAL_WAVE}

  void main() {
    vColor = aColor;
    vKind = aKind;

    vec3 pos = computePetalMotion(position, normal, aUv, uTime, uSeed);

    if (aKind > 0.5 && aKind < 1.5) {
      float drift = sin(uTime * 0.9 + aPhase) * 0.010;
      pos += normal * drift;
    }

    float wave = max(0.5 + 0.5 * sin(uTime * aSpeed + aPhase), 0.0);
    if (aKind > 1.5) {
      vTwinkle = 0.18 + 0.88 * pow(wave, 2.8);
    } else if (aKind > 0.5) {
      vTwinkle = 0.50 + 0.45 * wave;
    } else {
      vTwinkle = 0.40 + 0.58 * pow(wave, 1.4);
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float sizePulse = aKind > 1.5 ? (0.72 + 0.42 * vTwinkle) : (0.86 + 0.22 * vTwinkle);
    gl_PointSize = clamp(
      aSize * uPixelRatio * (275.0 / max(-mvPosition.z, 0.8)) * sizePulse,
      1.0,
      78.0
    );
  }
`;

const particleFragmentShader = `
  varying vec3 vColor;
  varying float vTwinkle;
  varying float vKind;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;

    if (d > 1.0) discard;

    if (vKind > 1.5) {
      // Crisp jewel-toned 4-point star sparkle
      float core = exp(-d * d * 20.0);
      float spikeX = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 5.0);
      float spikeY = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 5.0);
      float diag = exp(-abs(uv.x - uv.y) * 26.0) * exp(-abs(uv.x + uv.y) * 11.0) * 0.4 +
                   exp(-abs(uv.x + uv.y) * 26.0) * exp(-abs(uv.x - uv.y) * 11.0) * 0.4;
      float halo = exp(-d * d * 5.0) * 0.20;
      float intensity = (core + (spikeX + spikeY) * 0.65 + diag + halo) * vTwinkle;

      vec3 col = mix(vColor, vec3(1.0), core * 0.28);
      gl_FragColor = vec4(col * intensity, clamp(intensity * 0.90, 0.0, 1.0));
    } else if (vKind > 0.5) {
      // Controlled soft luminous edge aura
      float falloff = exp(-d * d * 5.5) * (1.0 - smoothstep(0.7, 1.0, d));
      float alpha = falloff * 0.14 * vTwinkle;
      gl_FragColor = vec4(vColor, alpha);
    } else {
      // Fine surface bioluminescent dust
      float falloff = exp(-d * d * 12.0) * (1.0 - smoothstep(0.75, 1.0, d));
      float alpha = falloff * 0.38 * vTwinkle;
      gl_FragColor = vec4(vColor * 1.12, alpha);
    }
  }
`;

// ================================================
// DELICATE LUMINOUS EDGE FILAMENTS
// ================================================

function createEdgeFibers(configIndex) {
  const config = PETAL_CONFIGS[configIndex];
  const geometry = new THREE.BufferGeometry();
  const rng = createRng(config.seed * 47 + 19);

  const count = 240;
  const positions = new Float32Array(count * 6);
  const colors = new Float32Array(count * 6);

  const pos = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const t = 0.14 + rng() * 0.83;
    const side = rng() > 0.5 ? 1 : -1;
    const s = side * (0.98 + rng() * 0.02);

    evaluatePetalSurface(t, s, configIndex, pos, normal);

    const outward = 0.004 + rng() * 0.012;
    const len = 0.012 + rng() * 0.028;

    const x1 = pos.x + side * outward;
    const y1 = pos.y + normal.y * 0.006;
    const z1 = pos.z + normal.z * 0.006;

    const x2 = x1 + side * len * 0.72;
    const y2 = y1 + (rng() - 0.5) * 0.02 + normal.y * len * 0.3;
    const z2 = z1 + normal.z * len * 0.35;

    positions[i * 6] = x1;
    positions[i * 6 + 1] = y1;
    positions[i * 6 + 2] = z1;
    positions[i * 6 + 3] = x2;
    positions[i * 6 + 4] = y2;
    positions[i * 6 + 5] = z2;

    const c = sampleBioluminescentColor(t, s, config.hueBias, true, rng);
    colors[i * 6] = c.r;
    colors[i * 6 + 1] = c.g;
    colors[i * 6 + 2] = c.b;
    colors[i * 6 + 3] = c.r * 0.22;
    colors[i * 6 + 4] = c.g * 0.22;
    colors[i * 6 + 5] = c.b * 0.22;
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// ================================================
// PETAL COMPONENT
// ================================================

function Petal({ configIndex }) {
  const config = PETAL_CONFIGS[configIndex];
  const motionRef = useRef(null);
  const petalMatRef = useRef(null);
  const particleMatRef = useRef(null);

  const geometry = useMemo(() => createPetalGeometry(configIndex), [configIndex]);
  const particles = useMemo(() => createPetalParticles(configIndex), [configIndex]);
  const fibers = useMemo(() => createEdgeFibers(configIndex), [configIndex]);

  const petalUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uHueBias: { value: config.hueBias },
      uLayerShade: { value: config.layerShade },
      uSeed: { value: config.seed },
    }),
    [config.hueBias, config.layerShade, config.seed]
  );

  const particleUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSeed: { value: config.seed },
    }),
    [config.seed]
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const dpr = state.gl.getPixelRatio();

    if (petalMatRef.current) {
      petalMatRef.current.uniforms.uTime.value = t;
    }
    if (particleMatRef.current) {
      particleMatRef.current.uniforms.uTime.value = t;
      particleMatRef.current.uniforms.uPixelRatio.value = dpr;
    }
    if (motionRef.current) {
      motionRef.current.rotation.x =
        config.cupPitch + Math.sin(t * 0.58 + config.seed * 0.4) * 0.020;
      motionRef.current.rotation.z =
        config.yawOffset + Math.cos(t * 0.44 + config.seed) * 0.008;
    }
  });

  return (
    <group rotation={[0, 0, config.angle]}>
      <group
        ref={motionRef}
        position={[0, 0, config.zOffset]}
        rotation={[config.cupPitch, config.rollTwist, config.yawOffset]}
        scale={config.scale}
      >
        <mesh geometry={geometry}>
          <shaderMaterial
            ref={petalMatRef}
            vertexShader={petalVertexShader}
            fragmentShader={petalFragmentShader}
            uniforms={petalUniforms}
            side={THREE.DoubleSide}
          />
        </mesh>

        <points geometry={particles}>
          <shaderMaterial
            ref={particleMatRef}
            vertexShader={particleVertexShader}
            fragmentShader={particleFragmentShader}
            uniforms={particleUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>

        <lineSegments geometry={fibers}>
          <lineBasicMaterial
            vertexColors
            transparent
            opacity={0.14}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </lineSegments>
      </group>
    </group>
  );
}

// ================================================
// DEEP VIVID GREEN & TURQUOISE THROAT (FLOWER CENTER)
// ================================================

const throatVertexShader = `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vUv = uv;
    vLocalPos = position;
    float flute = sin(atan(position.y, position.x) * 6.0) * 0.018 * smoothstep(0.0, 0.25, length(position.xy));
    vec3 pos = position + normal * (flute + sin(uTime * 1.3 + position.z * 5.0) * 0.003);
    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const throatFragmentShader = `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(max(1.0 - ndotv, 0.0), 2.2);

    vec3 deepForest  = vec3(0.01, 0.24, 0.14);
    vec3 vividGreen  = vec3(0.06, 0.86, 0.42);
    vec3 turquoise   = vec3(0.00, 0.88, 0.86);
    vec3 limeGold    = vec3(0.45, 0.96, 0.36);

    float radial = clamp(length(vLocalPos.xy) * 3.8, 0.0, 1.0);
    float pulse = 0.86 + 0.14 * sin(uTime * 1.5);

    vec3 col = mix(vividGreen, turquoise, smoothstep(0.15, 0.90, radial));
    col = mix(deepForest, col, 0.32 + 0.68 * ndotv);
    col += limeGold * exp(-radial * 2.8) * 0.32 * pulse;
    col += turquoise * fresnel * 0.42;

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createThroatParticles() {
  const geometry = new THREE.BufferGeometry();
  const rng = createRng(9091);
  const count = 420;

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const aUv = new Float32Array(count * 2);
  const aSize = new Float32Array(count);
  const aPhase = new Float32Array(count);
  const aSpeed = new Float32Array(count);
  const aKind = new Float32Array(count);

  const c1 = new THREE.Color("#0ee882");
  const c2 = new THREE.Color("#00dcf0");
  const c3 = new THREE.Color("#8cf54b");
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const depthT = rng();
    const r = 0.07 + depthT * 0.26;
    const z = 0.08 + depthT * 0.56 + (rng() - 0.5) * 0.06;

    positions[i * 3] = Math.cos(theta) * r;
    positions[i * 3 + 1] = Math.sin(theta) * r;
    positions[i * 3 + 2] = z;

    normals[i * 3] = Math.cos(theta) * 0.3;
    normals[i * 3 + 1] = Math.sin(theta) * 0.3;
    normals[i * 3 + 2] = 0.95;

    aUv[i * 2] = 0.5;
    aUv[i * 2 + 1] = 0.05;

    const pick = rng();
    if (pick < 0.45) {
      mixColor(tmp, c1, c2, rng());
    } else if (pick < 0.85) {
      mixColor(tmp, c2, c3, rng());
    } else {
      tmp.copy(c3);
    }

    const boost = 0.65 + rng() * 0.4;
    colors[i * 3] = tmp.r * boost;
    colors[i * 3 + 1] = tmp.g * boost;
    colors[i * 3 + 2] = tmp.b * boost;

    const isSparkle = i > count * 0.86;
    aKind[i] = isSparkle ? 2 : 0;
    aSize[i] = isSparkle ? 0.28 + rng() * 0.24 : 0.12 + rng() * 0.14;
    aPhase[i] = rng() * Math.PI * 2;
    aSpeed[i] = 1.4 + rng() * 2.0;
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aUv", new THREE.BufferAttribute(aUv, 2));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
  geometry.setAttribute("aSpeed", new THREE.BufferAttribute(aSpeed, 1));
  geometry.setAttribute("aKind", new THREE.BufferAttribute(aKind, 1));

  return geometry;
}

function FlowerCenter() {
  const throatMatRef = useRef(null);
  const particleMatRef = useRef(null);

  const throatParticles = useMemo(() => createThroatParticles(), []);

  const throatUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  const particleUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSeed: { value: 4.2 },
    }),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const dpr = state.gl.getPixelRatio();
    if (throatMatRef.current) throatMatRef.current.uniforms.uTime.value = t;
    if (particleMatRef.current) {
      particleMatRef.current.uniforms.uTime.value = t;
      particleMatRef.current.uniforms.uPixelRatio.value = dpr;
    }
  });

  return (
    <group>
      {/* Deep recessed emerald & turquoise ovary cup centered inside the connected petal bases */}
      <mesh position={[0, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.115, 0.065, 0.22, 24, 4, true]} />
        <shaderMaterial
          ref={throatMatRef}
          vertexShader={throatVertexShader}
          fragmentShader={throatFragmentShader}
          uniforms={throatUniforms}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Deep central nectar dome */}
      <mesh position={[0, 0, 0.05]} scale={[1.0, 1.0, 1.15]}>
        <sphereGeometry args={[0.088, 24, 24]} />
        <meshStandardMaterial
          color="#0ed67c"
          emissive="#00c4a8"
          emissiveIntensity={0.95}
          roughness={0.34}
        />
      </mesh>

      {/* Subtle emerald-turquoise particles inside the deep throat */}
      <points geometry={throatParticles}>
        <shaderMaterial
          ref={particleMatRef}
          vertexShader={particleVertexShader}
          fragmentShader={particleFragmentShader}
          uniforms={particleUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}

// ================================================
// CURVED GOLDEN-ORANGE STAMENS, GLOWING ANTHERS & PISTIL
// ================================================

const filamentVertexShader = `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const filamentFragmentShader = `
  uniform float uTime;
  uniform float uIsPistil;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    float t = vUv.x;
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(max(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 0.0), 2.0);

    vec3 emerald = vec3(0.06, 0.88, 0.50);
    vec3 turquoise = vec3(0.02, 0.86, 0.90);
    vec3 gold = vec3(1.00, 0.76, 0.20);
    vec3 amberOrange = vec3(0.98, 0.44, 0.10);

    vec3 col;
    if (uIsPistil > 0.5) {
      col = mix(emerald, turquoise, smoothstep(0.15, 0.85, t));
      col += vec3(0.45, 0.95, 0.85) * fresnel * 0.45;
    } else {
      col = mix(turquoise, gold, smoothstep(0.08, 0.46, t));
      col = mix(col, amberOrange, smoothstep(0.58, 0.98, t));
      col += vec3(1.0, 0.78, 0.30) * fresnel * 0.48;
    }

    float pulse = 0.88 + 0.12 * sin(uTime * 1.7 - t * 4.0);
    gl_FragColor = vec4(col * (0.88 + 0.22 * pulse), 1.0);
  }
`;

const antherFragmentShader = `
  uniform float uTime;
  uniform float uPhase;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(max(1.0 - ndotv, 0.0), 1.9);

    vec3 deepOrange = vec3(0.92, 0.26, 0.04);
    vec3 warmAmber = vec3(1.00, 0.55, 0.08);
    vec3 brightGold = vec3(1.00, 0.84, 0.32);

    float pulse = 0.85 + 0.15 * sin(uTime * 2.0 + uPhase);
    vec3 col = mix(deepOrange, warmAmber, 0.35 + 0.65 * ndotv);
    col = mix(col, brightGold, fresnel * 0.75 + smoothstep(0.55, 0.95, abs(vUv.y - 0.5) * 2.0) * 0.20);
    col *= 0.96 + 0.24 * pulse;

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createAntherParticles(stamenList) {
  const geometry = new THREE.BufferGeometry();
  const rng = createRng(7741);
  const perAnther = 95;
  const total = stamenList.length * perAnther;

  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const aUv = new Float32Array(total * 2);
  const aSize = new Float32Array(total);
  const aPhase = new Float32Array(total);
  const aSpeed = new Float32Array(total);
  const aKind = new Float32Array(total);

  const gold = new THREE.Color("#ffc93c");
  const orange = new THREE.Color("#ff6a18");
  const coral = new THREE.Color("#ff4d33");
  const tmp = new THREE.Color();

  let idx = 0;
  for (let sIdx = 0; sIdx < stamenList.length; sIdx++) {
    const end = stamenList[sIdx].end;
    for (let j = 0; j < perAnther; j++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const radius = 0.04 + rng() * 0.11;

      positions[idx * 3] = end.x + Math.sin(phi) * Math.cos(theta) * radius * 1.4;
      positions[idx * 3 + 1] = end.y + Math.sin(phi) * Math.sin(theta) * radius;
      positions[idx * 3 + 2] = end.z + Math.cos(phi) * radius * 0.85;

      normals[idx * 3] = 0;
      normals[idx * 3 + 1] = 0;
      normals[idx * 3 + 2] = 1;

      aUv[idx * 2] = 0.5;
      aUv[idx * 2 + 1] = 0.3;

      const roll = rng();
      if (roll < 0.55) {
        mixColor(tmp, gold, orange, rng());
      } else {
        mixColor(tmp, orange, coral, rng());
      }

      const boost = 0.72 + rng() * 0.38;
      colors[idx * 3] = tmp.r * boost;
      colors[idx * 3 + 1] = tmp.g * boost;
      colors[idx * 3 + 2] = tmp.b * boost;

      const isSparkle = j > perAnther * 0.75;
      aKind[idx] = isSparkle ? 2 : 0;
      aSize[idx] = isSparkle ? 0.28 + rng() * 0.26 : 0.12 + rng() * 0.14;
      aPhase[idx] = rng() * Math.PI * 2;
      aSpeed[idx] = 1.8 + rng() * 2.4;
      idx++;
    }
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aUv", new THREE.BufferAttribute(aUv, 2));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
  geometry.setAttribute("aSpeed", new THREE.BufferAttribute(aSpeed, 1));
  geometry.setAttribute("aKind", new THREE.BufferAttribute(aKind, 1));

  return geometry;
}

function Stamens() {
  const groupRef = useRef(null);
  const filamentMatRefs = useRef([]);
  const pistilMatRef = useRef(null);
  const antherMatRefs = useRef([]);
  const pollenMatRef = useRef(null);

  const stamens = useMemo(() => {
    const rng = createRng(512);
    return Array.from({ length: 6 }, (_, i) => {
      const angle = (i / 6) * Math.PI * 2 + 0.65 + (rng() - 0.5) * 0.14;
      const spread = 0.80 + (i % 2) * 0.14 + (rng() - 0.5) * 0.08;
      const length = 1.54 + (i % 3) * 0.12;

      const start = new THREE.Vector3(
        Math.cos(angle) * 0.05,
        Math.sin(angle) * 0.05,
        0.08
      );
      const c1 = new THREE.Vector3(
        Math.cos(angle) * spread * 0.26,
        Math.sin(angle) * spread * 0.26,
        length * 0.48
      );
      const c2 = new THREE.Vector3(
        Math.cos(angle) * spread * 0.72,
        Math.sin(angle) * spread * 0.72,
        length * 0.90
      );
      // Natural outward & upward arch extending over the open petal bowl
      const end = new THREE.Vector3(
        Math.cos(angle) * spread,
        Math.sin(angle) * spread + 0.10,
        length * 1.04
      );

      const curve = new THREE.CatmullRomCurve3([start, c1, c2, end]);

      return {
        curve,
        end,
        antherRotation: [0.38, angle + Math.PI * 0.5, 0.24 + (i % 2) * 0.25],
        phase: i * 1.05,
      };
    });
  }, []);

  const pistilCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0.08),
        new THREE.Vector3(0.02, 0.04, 0.75),
        new THREE.Vector3(0.06, 0.13, 1.42),
        new THREE.Vector3(0.09, 0.24, 1.94),
      ]),
    []
  );

  const antherParticles = useMemo(() => createAntherParticles(stamens), [stamens]);

  const filamentUniforms = useMemo(
    () => ({ uTime: { value: 0 }, uIsPistil: { value: 0 } }),
    []
  );
  const pistilUniforms = useMemo(
    () => ({ uTime: { value: 0 }, uIsPistil: { value: 1 } }),
    []
  );
  const antherUniformsList = useMemo(
    () => stamens.map((s) => ({ uTime: { value: 0 }, uPhase: { value: s.phase } })),
    [stamens]
  );
  const pollenUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSeed: { value: 9.1 },
    }),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const dpr = state.gl.getPixelRatio();

    if (pistilMatRef.current) pistilMatRef.current.uniforms.uTime.value = t;
    if (pollenMatRef.current) {
      pollenMatRef.current.uniforms.uTime.value = t;
      pollenMatRef.current.uniforms.uPixelRatio.value = dpr;
    }
    for (let i = 0; i < filamentMatRefs.current.length; i++) {
      const mat = filamentMatRefs.current[i];
      if (mat) mat.uniforms.uTime.value = t;
    }
    for (let i = 0; i < antherMatRefs.current.length; i++) {
      const mat = antherMatRefs.current[i];
      if (mat) mat.uniforms.uTime.value = t;
    }
    if (groupRef.current) {
      groupRef.current.rotation.z = Math.sin(t * 0.50) * 0.022;
    }
  });

  return (
    <group ref={groupRef}>
      {stamens.map((stamen, index) => (
        <group key={index}>
          <mesh>
            <tubeGeometry args={[stamen.curve, 32, 0.017, 10, false]} />
            <shaderMaterial
              ref={(el) => {
                filamentMatRefs.current[index] = el;
              }}
              vertexShader={filamentVertexShader}
              fragmentShader={filamentFragmentShader}
              uniforms={filamentUniforms}
            />
          </mesh>

          <group position={stamen.end} rotation={stamen.antherRotation}>
            <mesh scale={[1.0, 1.0, 0.72]}>
              <capsuleGeometry args={[0.044, 0.145, 10, 18]} />
              <shaderMaterial
                ref={(el) => {
                  antherMatRefs.current[index] = el;
                }}
                vertexShader={filamentVertexShader}
                fragmentShader={antherFragmentShader}
                uniforms={antherUniformsList[index]}
              />
            </mesh>
          </group>
        </group>
      ))}

      <mesh>
        <tubeGeometry args={[pistilCurve, 36, 0.023, 12, false]} />
        <shaderMaterial
          ref={pistilMatRef}
          vertexShader={filamentVertexShader}
          fragmentShader={filamentFragmentShader}
          uniforms={pistilUniforms}
        />
      </mesh>

      {/* 3-lobed glowing turquoise-lime stigma */}
      <group position={[0.09, 0.24, 1.94]} rotation={[0.3, 0.2, 0.15]}>
        {[0, 2.094, 4.188].map((a, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.025]}
            rotation={[Math.sin(a) * 0.35, -Math.cos(a) * 0.35, 0]}
          >
            <sphereGeometry args={[0.042, 14, 14]} />
            <meshStandardMaterial
              color="#26eb8c"
              emissive="#00e0c4"
              emissiveIntensity={1.0}
              roughness={0.30}
            />
          </mesh>
        ))}
      </group>

      <points geometry={antherParticles}>
        <shaderMaterial
          ref={pollenMatRef}
          vertexShader={particleVertexShader}
          fragmentShader={particleFragmentShader}
          uniforms={pollenUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}

// ================================================
// AMBIENT FLOATING BIOLUMINESCENT PARTICLES
// ================================================

function createAmbientParticles() {
  const geometry = new THREE.BufferGeometry();
  const rng = createRng(314159);
  const count = 950;

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const aSize = new Float32Array(count);
  const aPhase = new Float32Array(count);
  const aSpeed = new Float32Array(count);
  const aDrift = new Float32Array(count * 3);
  const aSparkle = new Float32Array(count);

  const ambientColors = [
    PALETTE.turquoise,
    PALETTE.electricBlue,
    PALETTE.violet,
    PALETTE.lavender,
    PALETTE.magenta,
    PALETTE.coral,
    PALETTE.gold,
    PALETTE.iceCyan,
  ];

  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const r = 2.4 + Math.pow(rng(), 0.72) * 4.5;

    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r * 1.25;
    positions[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * r * 1.05;
    positions[i * 3 + 2] = Math.cos(phi) * r * 0.82 - 0.2;

    const c = ambientColors[Math.floor(rng() * ambientColors.length)];
    const brightness = 0.42 + rng() * 0.50;
    colors[i * 3] = c.r * brightness;
    colors[i * 3 + 1] = c.g * brightness;
    colors[i * 3 + 2] = c.b * brightness;

    const isSparkle = rng() > 0.84 ? 1.0 : 0.0;
    aSparkle[i] = isSparkle;
    aSize[i] = isSparkle ? 0.34 + rng() * 0.38 : 0.14 + rng() * 0.24;
    aPhase[i] = rng() * Math.PI * 2;
    aSpeed[i] = 0.45 + rng() * 1.2;

    aDrift[i * 3] = (rng() - 0.5) * 0.45;
    aDrift[i * 3 + 1] = 0.14 + rng() * 0.32;
    aDrift[i * 3 + 2] = (rng() - 0.5) * 0.35;
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
  geometry.setAttribute("aSpeed", new THREE.BufferAttribute(aSpeed, 1));
  geometry.setAttribute("aDrift", new THREE.BufferAttribute(aDrift, 3));
  geometry.setAttribute("aSparkle", new THREE.BufferAttribute(aSparkle, 1));

  return geometry;
}

const ambientVertexShader = `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aDrift;
  attribute float aSparkle;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vSparkle;

  void main() {
    vColor = aColor;
    vSparkle = aSparkle;

    vec3 pos = position;
    pos.x += sin(uTime * 0.24 + aPhase) * aDrift.x + cos(uTime * 0.14 + pos.y) * 0.14;
    pos.y += sin(uTime * 0.20 + aPhase * 1.3) * aDrift.y;
    pos.z += cos(uTime * 0.22 + aPhase * 0.8) * aDrift.z;

    float wave = max(0.5 + 0.5 * sin(uTime * aSpeed + aPhase), 0.0);
    vTwinkle = aSparkle > 0.5 ? (0.25 + 0.82 * pow(wave, 2.4)) : (0.35 + 0.62 * wave);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(
      aSize * uPixelRatio * (260.0 / max(-mvPosition.z, 1.0)),
      1.0,
      58.0
    );
  }
`;

const ambientFragmentShader = `
  varying vec3 vColor;
  varying float vTwinkle;
  varying float vSparkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    if (vSparkle > 0.5) {
      float core = exp(-d * d * 18.0);
      float spikeX = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 4.5);
      float spikeY = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 4.5);
      float intensity = (core + (spikeX + spikeY) * 0.60) * vTwinkle;
      vec3 col = mix(vColor, vec3(1.0), core * 0.30);
      gl_FragColor = vec4(col * intensity, clamp(intensity * 0.82, 0.0, 1.0));
    } else {
      float glow = exp(-d * d * 5.6) * (1.0 - smoothstep(0.7, 1.0, d));
      gl_FragColor = vec4(vColor, glow * 0.42 * vTwinkle);
    }
  }
`;

function AmbientParticles() {
  const matRef = useRef(null);
  const geometry = useMemo(() => createAmbientParticles(), []);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
    }),
    []
  );

  useFrame((state) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      matRef.current.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
    }
  });

  return (
    <points geometry={geometry}>
      <shaderMaterial
        ref={matRef}
        vertexShader={ambientVertexShader}
        fragmentShader={ambientFragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

// ================================================
// COMPLETE BIOLUMINESCENT STARGAZER LILY
// Elevated 3/4 organic bloom posture
// ================================================

function BioluminescentLily() {
  const flowerRef = useRef(null);
  const coreLightRef = useRef(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    if (flowerRef.current) {
      flowerRef.current.rotation.x =
        0.04 + Math.sin(t * 0.30) * 0.025;

      flowerRef.current.rotation.y =
        -0.35 + Math.cos(t * 0.24) * 0.035;

      flowerRef.current.rotation.z =
        -0.06 + Math.sin(t * 0.26) * 0.020;

      flowerRef.current.position.y =
        -0.08 + Math.sin(t * 0.42) * 0.04;
    }

    if (coreLightRef.current) {
      coreLightRef.current.intensity =
        3.2 + Math.sin(t * 1.5) * 0.45;
    }
  });

  return (
    <group
      ref={flowerRef}
      position={[0, -0.08, -0.25]}
      rotation={[0.04, -0.35, -0.06]}
      scale={1.18}
    >
      {/* Internal throat illumination */}
      <pointLight
        ref={coreLightRef}
        position={[0, 0, 0.55]}
        intensity={3.2}
        distance={5.5}
        color="#14ebc0"
      />

      {PETAL_CONFIGS.map((_, index) => (
        <Petal key={index} configIndex={index} />
      ))}

      <FlowerCenter />
      <Stamens />
    </group>
  );
}

// ================================================
// RESPONSIVE ELEVATED 3/4 CAMERA RIG & SCENE
// ================================================

function ResponsiveCamera() {
  const { camera, size } = useThree();

  useEffect(() => {
    const aspect = size.width / Math.max(size.height, 1);

    const scaleDist =
      aspect < 1
        ? Math.min(13.0, 8.8 / Math.max(aspect, 0.56))
        : 8.2;

    camera.position.set(0.45, 1.45, scaleDist);
    camera.lookAt(0, -0.04, 0.35);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);

  return null;
}

function Scene() {
  return (
    <>
      <color attach="background" args={["#000000"]} />

      <ResponsiveCamera />

      <ambientLight intensity={0.32} color="#7462f5" />

      <directionalLight
        position={[-4, 5.5, 6]}
        intensity={1.9}
        color="#66e0ff"
      />

      <pointLight
        position={[4.8, 2.4, -2.5]}
        intensity={3.0}
        distance={15}
        color="#ff7452"
      />

      <pointLight
        position={[-3.5, -3.5, 3.0]}
        intensity={2.4}
        distance={13}
        color="#9648dc"
      />

      <BioluminescentLily />

      <AmbientParticles />

      {/* Subtle cinematic bloom */}
      <EffectComposer>
        <Bloom
          intensity={0.65}
          luminanceThreshold={0.2}
          luminanceSmoothing={0.9}
          mipmapBlur
        />
      </EffectComposer>

      <OrbitControls
        target={[0, -0.04, 0.35]}
        enablePan={false}
        enableDamping
        dampingFactor={0.05}
        minDistance={4.0}
        maxDistance={13.0}
      />
    </>
  );
}

// ================================================
// PAGE
// ================================================

export default function Home() {
  return (
    <main className="flower-page">
      <Canvas
        camera={{
          position: [0.45, 1.45, 7.8],
          fov: 38,
        }}
        dpr={[1, 1.5]}
        gl={{
          antialias: true,
          alpha: false,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 0.96,
        }}
      >
        <Scene />
      </Canvas>
    </main>
  );
}
