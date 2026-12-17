import { useEffect, useRef } from 'react';
import { STORY_TRACKS, clamp01, smoothstep } from '../lib/keyframes';

export interface StoryVisualState {
  scrollS: number;
  tau: number;
  introSec: number;
}

interface EnergyFibresCanvasProps {
  storyRef: React.MutableRefObject<StoryVisualState>;
  onSupportChange?: (supported: boolean) => void;
}

const SEGMENTS = 96;
const VERTS_PER_STRAND = (SEGMENTS + 1) * 2;
const HERO_STRANDS = 300;
const BRUSH_STRANDS = 460;
const BEAM_STRANDS = 250;
const IRIS_STRANDS = 720;
const WALL_BEADS = 300;
const BOKEH_COUNT = 30;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createRibbonVertices(): Float32Array {
  const data = new Float32Array(VERTS_PER_STRAND * 2);
  for (let i = 0; i <= SEGMENTS; i++) {
    const u = i / SEGMENTS;
    data[i * 4 + 0] = u;
    data[i * 4 + 1] = -1;
    data[i * 4 + 2] = u;
    data[i * 4 + 3] = 1;
  }
  return data;
}

function createFullscreenQuadVertices(): Float32Array {
  return new Float32Array([
    -1, -1, 0, 0,
    1, -1, 1, 0,
    -1, 1, 0, 1,
    1, 1, 1, 1,
  ]);
}

function createStrandSeeds(count: number, seedBase: number, orderedSnap = 0): {
  s1: Float32Array;
  s2: Float32Array;
} {
  const rand = mulberry32(seedBase);
  const s1 = new Float32Array(count * 4);
  const s2 = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    let angleSeed = rand();
    if (orderedSnap > 0 && i < orderedSnap) {
      angleSeed = (i + 0.5) / orderedSnap;
    } else if (rand() < 0.55) {
      const band = Math.floor(rand() * 7);
      const bandCenter = band / 6;
      angleSeed = clamp01(bandCenter + (rand() - 0.5) * 0.08);
    }

    s1[i * 4 + 0] = angleSeed;
    s1[i * 4 + 1] = rand();
    s1[i * 4 + 2] = rand();
    s1[i * 4 + 3] = rand();

    s2[i * 4 + 0] = rand();
    s2[i * 4 + 1] = rand();
    s2[i * 4 + 2] = rand();
    s2[i * 4 + 3] = rand();
  }
  return { s1, s2 };
}

function createBeadData(
  count: number,
  seedBase: number,
  strandSeeds: { s1: Float32Array; s2: Float32Array },
  strandCount: number,
): {
  b1: Float32Array;
  b2: Float32Array;
  ps1: Float32Array;
  ps2: Float32Array;
} {
  const rand = mulberry32(seedBase);
  const b1 = new Float32Array(count * 4);
  const b2 = new Float32Array(count * 4);
  const ps1 = new Float32Array(count * 4);
  const ps2 = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const idx = Math.floor(rand() * strandCount);
    const isWallDot = rand() < 0.62 ? 1 : 0;
    const isSoftDisc = isWallDot > 0.5 && rand() < 0.07 ? 1 : 0;

    b1[i * 4 + 0] = isWallDot;
    b1[i * 4 + 1] = isSoftDisc;
    b1[i * 4 + 2] = rand();
    b1[i * 4 + 3] = 0.7 + rand() * 1.2;

    b2[i * 4 + 0] = (rand() - 0.5) * 0.032;
    b2[i * 4 + 1] = rand();
    b2[i * 4 + 2] = rand();
    b2[i * 4 + 3] = rand();

    for (let k = 0; k < 4; k++) {
      ps1[i * 4 + k] = strandSeeds.s1[idx * 4 + k];
      ps2[i * 4 + k] = strandSeeds.s2[idx * 4 + k];
    }
  }

  return { b1, b2, ps1, ps2 };
}

const QUAD_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const BLUR_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uStep;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.2270270270;
  vec2 off1 = uStep * 1.3846153846;
  vec2 off2 = uStep * 3.2307692308;
  sum += (texture(uTex, vUv + off1).rgb + texture(uTex, vUv - off1).rgb) * 0.3162162162;
  sum += (texture(uTex, vUv + off2).rgb + texture(uTex, vUv - off2).rgb) * 0.0702702703;
  fragColor = vec4(sum, 1.0);
}
`;

const COMPOSITE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSharp;
uniform sampler2D uBlurQuarter;
uniform sampler2D uBlurEighth;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec3 sharp = texture(uSharp, vUv).rgb;
  vec3 bQ = texture(uBlurQuarter, vUv).rgb;
  vec3 bE = texture(uBlurEighth, vUv).rgb;

  vec3 hdr = sharp + bQ * 0.32 + bE * 0.42;
  vec3 toned = 1.0 - exp(-hdr * 1.05);

  vec3 stage = vec3(0.0549, 0.0353, 0.0157);
  stage *= stage;

  vec3 col = stage + toned * (1.0 - stage);
  fragColor = vec4(sqrt(clamp(col, 0.0, 1.0)), 1.0);
}
`;

const STRAND_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aVert; // x = uFrac (0..1), y = side (-1 or +1)
layout(location = 1) in vec4 aS1;
layout(location = 2) in vec4 aS2;

uniform float uTime;
uniform vec2 uRes;
uniform float uDpr;
uniform float uCamZ;
uniform float uCamYaw;
uniform float uHalfW;
uniform float uHalfH;

uniform int uMode;
uniform float uTotalCount;

uniform vec2 uOriginScreen;
uniform float uLength;
uniform float uSpread;
uniform float uDroop;
uniform float uWaveAmp;
uniform float uCurl;
uniform float uReveal;
uniform float uDensityFrac;
uniform float uAlpha;
uniform float uBaseWidth;
uniform float uDofStrength;
uniform float uFocusZ;
uniform float uStemLock;

uniform float uWallActive;
uniform float uWallX;
uniform float uWallLeftDim;

uniform float uHornRadius;
uniform float uBeamRoll;
uniform float uHourglassMorph;
uniform float uHourglassTwist;
uniform float uHourglassSnap;
uniform float uHourglassRadius;
uniform float uHourglassWidthMul;
uniform float uTubeMorph;
uniform float uTubeScale;
uniform float uTubeZ;
uniform float uTubeShiftX;
uniform float uTubeTiltX;

uniform float uIrisInner;
uniform float uIrisOuter;
uniform float uIrisTiltX;
uniform float uIrisCenterY;

out float vSide;
out float vAlong;
out float vDofFade;
out float vSeed;
out float vWallDim;
out float vRadialBright;
out float vTipFade;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;

vec3 sampleCatmullPoint(int idx) {
  if (idx <= 0) return vec3(-1.35, -0.58, -0.35);
  if (idx == 1) return vec3(-0.98, -0.45, -0.25);
  if (idx == 2) return vec3(-0.62, -0.22, -0.10);
  if (idx == 3) return vec3(-0.28, 0.14, 0.12);
  if (idx == 4) return vec3(-0.08, 0.44, 0.25);
  if (idx == 5) return vec3(0.16, 0.56, 0.15);
  if (idx == 6) return vec3(0.36, 0.42, -0.12);
  if (idx == 7) return vec3(0.42, 0.12, -0.34);
  if (idx == 8) return vec3(0.24, -0.18, -0.28);
  if (idx == 9) return vec3(-0.06, -0.28, 0.06);
  if (idx == 10) return vec3(-0.24, -0.08, 0.34);
  if (idx == 11) return vec3(-0.12, 0.22, 0.42);
  if (idx == 12) return vec3(0.24, 0.28, 0.26);
  if (idx == 13) return vec3(0.62, 0.04, 0.05);
  if (idx == 14) return vec3(1.02, -0.24, -0.15);
  return vec3(1.42, -0.42, -0.28);
}

vec3 evalTubeSpline(float t) {
  float scaled = clamp(t, 0.0, 1.0) * 12.0 + 1.0;
  int i = int(floor(scaled));
  float f = fract(scaled);
  vec3 p0 = sampleCatmullPoint(i - 1);
  vec3 p1 = sampleCatmullPoint(i);
  vec3 p2 = sampleCatmullPoint(i + 1);
  vec3 p3 = sampleCatmullPoint(i + 2);
  float f2 = f * f;
  float f3 = f2 * f;
  return 0.5 * (
    (2.0 * p1) +
    (-p0 + p2) * f +
    (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2 +
    (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * f3
  );
}

vec3 screenToWorld(vec2 s, float zVal) {
  return vec3((s.x - 0.5) * 2.0 * uHalfW, (0.5 - s.y) * 2.0 * uHalfH, zVal);
}

vec3 evalFanCurve(float uFrac, vec4 s1, vec4 s2, out float screenXOut) {
  float sMax = uLength * (0.76 + s2.z * 0.34) * uReveal;
  float thetaBase = (s1.x - 0.5) * uSpread;
  float earlyGate = clamp(uStemLock, 0.0, 0.45);
  float s0 = 0.24 + s1.y * 0.35;

  float stepLen = sMax / 20.0;
  vec2 pos = screenToWorld(uOriginScreen, 0.0).xy;
  float az = (s1.z - 0.5) * 1.4;
  float graze = step(0.965, s2.w);
  float zPos = graze * 2.4 + (s1.z - 0.5) * 0.4;

  float targetSteps = clamp(uFrac, 0.0, 1.0) * 20.0;
  int fullSteps = int(floor(targetSteps));
  float rem = fract(targetSteps);

  for (int i = 0; i < 20; i++) {
    if (i > fullSteps) break;
    float frac = (float(i) + 0.5) / 20.0;
    float effFrac = smoothstep(earlyGate, 1.0, frac);

    float ratio = max(0.0, effFrac / s0);
    float trumpet = 1.0 - exp(-ratio);
    float lateBend = 1.0 - exp(-ratio * ratio);
    float bend = mix(trumpet, lateBend, s1.w);

    float waveFreq = 1.6 + s2.x * 2.0;
    float wavePhase = s1.w * TWO_PI;
    float waveSpeed = 0.7 + s2.y * 0.9;
    float waveFade = smoothstep(0.0, 0.35, frac);
    float wave = sin(frac * uLength * waveFreq + wavePhase - uTime * waveSpeed * 1.4)
      * uWaveAmp * waveFade;

    float extraCurl = s1.w * (1.0 - s2.z) * thetaBase * 0.55 * uCurl * effFrac;
    float droopTerm = -uDroop * effFrac * effFrac;
    float angle = max(-1.62, thetaBase * bend + wave + extraCurl + droopTerm);

    vec2 dir = vec2(-cos(angle), sin(angle));
    float dt = (i == fullSteps) ? rem * stepLen : stepLen;
    pos += dir * dt;
    zPos += sin(az) * dt * 0.48 * effFrac;
  }

  screenXOut = pos.x / (2.0 * uHalfW) + 0.5;
  return vec3(pos, zPos);
}

vec3 evalBeamCurve(float uFrac, vec4 s1, vec4 s2, int instId, out float rimBright) {
  float idxOrdered = floor(s1.x * 72.0 + 0.5) / 72.0;
  float angleSeed = mix(s1.x, idxOrdered, uHourglassSnap);
  float phi = angleSeed * TWO_PI + float(instId % 3) * 0.004;

  float arc = clamp(uFrac, 0.0, 1.0) * uReveal;
  float hornX = screenToWorld(uOriginScreen, 0.0).x - arc * uLength;
  float rProf = mix(0.02, uHornRadius, pow(max(0.0001, arc), 0.85));
  float wave = sin(arc * 3.8 + s1.w * TWO_PI - uTime * 1.3) * 0.06 * (1.0 - uHourglassMorph);

  vec3 hornLocal = vec3(
    hornX + wave * 0.4,
    cos(phi) * rProf + wave,
    sin(phi) * rProf
  );

  float sr = sin(uBeamRoll);
  float cr = cos(uBeamRoll);
  vec3 rolled = vec3(
    hornLocal.x * cr - hornLocal.y * sr,
    hornLocal.x * sr + hornLocal.y * cr,
    hornLocal.z
  );

  float halfSpan = 1.65;
  float hgR = uHourglassRadius * (0.94 + s1.y * 0.12);
  float phiA = phi;
  float phiB = phi + uHourglassTwist;
  vec3 ringA = vec3(-halfSpan, cos(phiA) * hgR, sin(phiA) * hgR);
  vec3 ringB = vec3(halfSpan, cos(phiB) * hgR, sin(phiB) * hgR);
  vec3 hourglassPos = mix(ringA, ringB, uFrac);
  float hTilt = -0.72;
  hourglassPos = vec3(
    hourglassPos.x * cos(hTilt) - hourglassPos.y * sin(hTilt),
    hourglassPos.x * sin(hTilt) + hourglassPos.y * cos(hTilt),
    hourglassPos.z
  );

  vec3 midPos = mix(rolled, hourglassPos, uHourglassMorph);

  vec3 spine = evalTubeSpline(uFrac) * uTubeScale;
  vec3 spineAhead = evalTubeSpline(min(1.0, uFrac + 0.01)) * uTubeScale;
  vec3 tangent = normalize(spineAhead - spine + vec3(0.0001));
  vec3 sideA = normalize(cross(tangent, vec3(0.0, 0.0, 1.0)) + vec3(0.001, 0.0, 0.0));
  vec3 sideB = cross(tangent, sideA);

  float tubeRad = mix(0.045, 0.052, s1.y) * (0.65 + 0.35 * sin(uFrac * PI));
  float braidPhi = phi + uFrac * 6.0;
  vec3 tubePos = spine + (sideA * cos(braidPhi) + sideB * sin(braidPhi)) * tubeRad;

  float st = sin(uTubeTiltX);
  float ct = cos(uTubeTiltX);
  tubePos = vec3(
    tubePos.x + uTubeShiftX,
    tubePos.y * ct - tubePos.z * st,
    tubePos.y * st + tubePos.z * ct + uTubeZ
  );

  float cBraid = abs(cos(braidPhi));
  float rim = cBraid * cBraid;
  rimBright = mix(1.0, mix(0.12, 1.5, rim), uTubeMorph);

  return mix(midPos, tubePos, uTubeMorph);
}

vec3 evalIrisCurve(float uFrac, vec4 s1, vec4 s2, out float irisRadialBright) {
  float theta = (s1.x * TWO_PI) + s2.w * 0.08;
  float rVar = 0.86 + s1.y * 0.24;
  float innerR = uIrisInner * rVar;
  float outerR = uIrisOuter * rVar;
  float r = mix(innerR, outerR, uFrac);
  float swirl = sin(uTime * (0.4 + s2.y * 0.5) + theta * 2.0) * 0.015 * uFrac;

  float tilt = theta + swirl;
  vec3 localPos = vec3(cos(tilt) * r, sin(tilt) * r, -uFrac * 0.42);
  float st = sin(uIrisTiltX);
  float ct = cos(uIrisTiltX);
  vec3 rotPos = vec3(
    localPos.x,
    localPos.y * ct - localPos.z * st + (0.5 - uIrisCenterY) * 2.0 * uHalfH,
    localPos.y * st + localPos.z * ct
  );

  irisRadialBright = mix(1.1, 0.7, uFrac);
  return rotPos;
}

vec3 evalWorldPoint(float uFrac, vec4 s1, vec4 s2, int instId, out float screenXOut, out float brightMul) {
  screenXOut = 0.5;
  brightMul = 1.0;
  if (uMode == 0) {
    return evalFanCurve(uFrac, s1, s2, screenXOut);
  }
  if (uMode == 1) {
    return evalBeamCurve(uFrac, s1, s2, instId, brightMul);
  }
  return evalIrisCurve(uFrac, s1, s2, brightMul);
}

vec4 worldToClip(vec3 p, out float viewDepth) {
  vec3 rel = p - vec3(0.0, 0.0, 6.0 - uCamZ);
  float cy = cos(-uCamYaw);
  float sy = sin(-uCamYaw);
  vec3 camSpace = vec3(
    rel.x * cy - rel.z * sy,
    rel.y,
    rel.x * sy + rel.z * cy
  );
  viewDepth = max(0.25, -camSpace.z);

  float fovScaleY = 1.0 / tan(radians(15.0));
  float aspect = uRes.x / max(1.0, uRes.y);
  float fovScaleX = fovScaleY / aspect;

  return vec4(
    camSpace.x * fovScaleX,
    camSpace.y * fovScaleY,
    (-camSpace.z - 0.1) / 40.0,
    viewDepth
  );
}

void main() {
  float uFrac = aVert.x;
  float side = aVert.y;
  vSide = side;
  vAlong = uFrac;
  vSeed = aS1.z;

  float instFrac = float(gl_InstanceID) / max(1.0, uTotalCount);
  if (instFrac > uDensityFrac || uAlpha <= 0.002 || uReveal <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float sxCenter = 0.5;
  float brightMul = 1.0;
  vec3 pCenter = evalWorldPoint(uFrac, aS1, aS2, gl_InstanceID, sxCenter, brightMul);

  float du = 1.0 / 96.0;
  float sxDummy = 0.5;
  float bmDummy = 1.0;
  vec3 pPrev = evalWorldPoint(max(0.0, uFrac - du), aS1, aS2, gl_InstanceID, sxDummy, bmDummy);
  vec3 pNext = evalWorldPoint(min(1.0, uFrac + du), aS1, aS2, gl_InstanceID, sxDummy, bmDummy);

  float wCenter = 6.0;
  float wPrev = 6.0;
  float wNext = 6.0;
  vec4 cCenter = worldToClip(pCenter, wCenter);
  vec4 cPrev = worldToClip(pPrev, wPrev);
  vec4 cNext = worldToClip(pNext, wNext);

  vec2 ndcCenter = cCenter.xy / cCenter.w;
  vec2 ndcPrev = cPrev.xy / cPrev.w;
  vec2 ndcNext = cNext.xy / cNext.w;

  vec2 pxDiff = (ndcNext - ndcPrev) * uRes * 0.5;
  float lenPx = length(pxDiff);
  vec2 tangentPx = lenPx > 0.0001 ? pxDiff / lenPx : vec2(1.0, 0.0);
  vec2 normalPx = vec2(-tangentPx.y, tangentPx.x);

  float coreWidth = uBaseWidth * uDpr * (6.0 / wCenter) * (0.55 + 0.9 * aS1.y);
  if (uMode == 1) {
    coreWidth *= mix(1.0, uHourglassWidthMul, uHourglassMorph);
  }
  float dofPad = abs(wCenter - uFocusZ) * uDofStrength * uDpr;
  float totalWidthPx = max(1.2, coreWidth + dofPad);
  vDofFade = coreWidth / totalWidthPx;

  float strandWallX = uWallX + (aS1.z - 0.5) * 0.035;
  float wallSoft = smoothstep(strandWallX - 0.025, strandWallX + 0.025, sxCenter);
  vWallDim = mix(1.0, mix(uWallLeftDim, 1.0, wallSoft), uWallActive);

  vRadialBright = brightMul;
  vTipFade = (1.0 - smoothstep(0.94, 1.0, uFrac)) * smoothstep(0.0, 0.025, uFrac);

  vec2 offsetNdc = (normalPx * side * totalWidthPx) / (uRes * 0.5);
  gl_Position = vec4(ndcCenter + offsetNdc, 0.0, 1.0);
}
`;

const STRAND_FRAG = `#version 300 es
precision highp float;

in float vSide;
in float vAlong;
in float vDofFade;
in float vSeed;
in float vWallDim;
in float vRadialBright;
in float vTipFade;

uniform float uAlpha;
uniform int uMode;

out vec4 fragColor;

void main() {
  float x = vSide;
  float body = exp(-x * x * 2.4);
  float hotCore = exp(-x * x * 14.0);

  vec3 cHighlight = vec3(0.9382, 0.8136, 0.5907);
  vec3 cGold = vec3(0.8206, 0.5494, 0.1538);
  vec3 cDeep = vec3(0.4187, 0.1861, 0.0448);

  vec3 baseCol = mix(cGold, cDeep, smoothstep(0.18, 0.95, vAlong));
  if (uMode == 2) {
    baseCol = mix(cHighlight, baseCol, smoothstep(0.05, 0.65, vAlong));
  }

  vec3 col = baseCol * body + cHighlight * hotCore * 0.95;
  float energy = uAlpha * vDofFade * vWallDim * vRadialBright * vTipFade * (0.68 + 0.72 * vSeed);
  fragColor = vec4(col * energy, 1.0);
}
`;

const SPRITE_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec4 aB1;
layout(location = 1) in vec4 aB2;
layout(location = 2) in vec4 aPS1;
layout(location = 3) in vec4 aPS2;

uniform float uTime;
uniform vec2 uRes;
uniform float uDpr;
uniform float uCamZ;
uniform float uCamYaw;
uniform float uHalfW;
uniform float uHalfH;

uniform int uSpriteMode;
uniform vec2 uOriginScreen;
uniform float uLength;
uniform float uSpread;
uniform float uDroop;
uniform float uWaveAmp;
uniform float uCurl;
uniform float uReveal;
uniform float uStemLock;
uniform float uWallX;
uniform float uGlowAlpha;
uniform float uScrollParallax;

out float vBright;
out float vSoft;

const float TWO_PI = 6.28318530718;

vec2 screenToWorldXY(vec2 s) {
  return vec2((s.x - 0.5) * 2.0 * uHalfW, (0.5 - s.y) * 2.0 * uHalfH);
}

vec3 evalFanStep28(vec4 s1, vec4 s2, float wallCutX, bool findWall, float fallbackT, out float screenXOut) {
  float sMax = uLength * (0.76 + s2.z * 0.34) * uReveal;
  float thetaBase = (s1.x - 0.5) * uSpread;
  float earlyGate = clamp(uStemLock, 0.0, 0.45);
  float s0 = 0.24 + s1.y * 0.35;

  float stepLen = sMax / 28.0;
  vec2 pos = screenToWorldXY(uOriginScreen);
  float az = (s1.z - 0.5) * 1.4;
  float zPos = (s1.z - 0.5) * 0.4;

  vec3 bestPos = vec3(pos, zPos);
  float bestDiff = 999.0;
  screenXOut = pos.x / (2.0 * uHalfW) + 0.5;

  for (int i = 0; i < 28; i++) {
    float frac = (float(i) + 0.5) / 28.0;
    float effFrac = smoothstep(earlyGate, 1.0, frac);
    float ratio = max(0.0, effFrac / s0);
    float trumpet = 1.0 - exp(-ratio);
    float lateBend = 1.0 - exp(-ratio * ratio);
    float bend = mix(trumpet, lateBend, s1.w);

    float waveFreq = 1.6 + s2.x * 2.0;
    float wavePhase = s1.w * TWO_PI;
    float waveSpeed = 0.7 + s2.y * 0.9;
    float waveFade = smoothstep(0.0, 0.35, frac);
    float wave = sin(frac * uLength * waveFreq + wavePhase - uTime * waveSpeed * 1.4)
      * uWaveAmp * waveFade;

    float extraCurl = s1.w * (1.0 - s2.z) * thetaBase * 0.55 * uCurl * effFrac;
    float droopTerm = -uDroop * effFrac * effFrac;
    float angle = max(-1.62, thetaBase * bend + wave + extraCurl + droopTerm);

    vec2 dir = vec2(-cos(angle), sin(angle));
    pos += dir * stepLen;
    zPos += sin(az) * stepLen * 0.48 * effFrac;

    float sx = pos.x / (2.0 * uHalfW) + 0.5;
    if (findWall) {
      float diff = abs(sx - wallCutX);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestPos = vec3(pos, zPos);
        screenXOut = sx;
      }
    } else if (frac <= fallbackT) {
      bestPos = vec3(pos, zPos);
      screenXOut = sx;
    }
  }
  return bestPos;
}

void main() {
  if (uGlowAlpha <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }

  vec3 worldPos = vec3(0.0);
  float sizePx = 8.0;
  vBright = uGlowAlpha;
  vSoft = 0.0;

  if (uSpriteMode == 0) {
    bool isWall = aB1.x > 0.5;
    float strandWallX = uWallX + (aPS1.z - 0.5) * 0.035 - 0.008;
    float sx = 0.5;
    worldPos = evalFanStep28(aPS1, aPS2, strandWallX, isWall, 0.35 + aB2.y * 0.45, sx);
    worldPos.x += aB2.x;

    float basePt = (3.0 + aB1.z * aB1.z * 10.0);
    float narrowScale = clamp(uRes.x / 1000.0, 0.65, 1.0);
    float wDepth = max(0.5, 6.0 - uCamZ - worldPos.z);
    sizePx = min(13.0, basePt * (6.0 / wDepth) * narrowScale);

    if (aB1.y > 0.5) {
      sizePx = min(110.0, sizePx * 7.0);
      vBright *= 0.22;
      vSoft = 1.0;
    } else {
      float twinkle = isWall ? 1.0 : (0.45 + 0.55 * sin(uTime * (2.0 + aB2.z * 2.0) + aB2.y * 10.0));
      vBright *= aB1.w * twinkle;
    }
  } else if (uSpriteMode == 1) {
    worldPos = vec3(screenToWorldXY(uOriginScreen), 0.15);
    sizePx = 120.0;
    vBright = uGlowAlpha * 1.1;
    vSoft = 1.0;
  } else {
    float px = fract(aB1.z - uTime * (0.006 + aB2.z * 0.008) - uScrollParallax * (0.06 + aB1.z * 0.08));
    float py = fract(aB2.y + sin(uTime * 0.28 + aB2.w * 10.0) * 0.045);
    worldPos = vec3(screenToWorldXY(vec2(px, py)), -0.6);
    sizePx = 10.0 + aB1.z * aB1.z * 150.0;
    vBright = uGlowAlpha * 0.45;
    vSoft = 1.0;
  }

  vec3 rel = worldPos - vec3(0.0, 0.0, 6.0 - uCamZ);
  float cy = cos(-uCamYaw);
  float sy = sin(-uCamYaw);
  vec3 camSpace = vec3(rel.x * cy - rel.z * sy, rel.y, rel.x * sy + rel.z * cy);
  float viewW = max(0.25, -camSpace.z);

  float fovScaleY = 1.0 / tan(radians(15.0));
  float aspect = uRes.x / max(1.0, uRes.y);
  float fovScaleX = fovScaleY / aspect;

  gl_Position = vec4(camSpace.x * fovScaleX, camSpace.y * fovScaleY, 0.0, viewW);
  gl_PointSize = sizePx * uDpr;
}
`;

const SPRITE_FRAG = `#version 300 es
precision highp float;

in float vBright;
in float vSoft;

out vec4 fragColor;

void main() {
  float dist = length(gl_PointCoord - 0.5) * 2.0;
  if (dist >= 1.0) discard;

  float falloff = vSoft > 0.5
    ? (1.0 - smoothstep(0.05, 1.0, dist)) * (0.38 + 0.62 * exp(-dist * dist * 2.6))
    : exp(-dist * dist * 6.0);

  vec3 cHighlight = vec3(0.9382, 0.8136, 0.5907);
  vec3 cGold = vec3(0.8206, 0.5494, 0.1538);
  vec3 col = mix(cHighlight, cGold, smoothstep(0.0, 0.75, dist));
  fragColor = vec4(col * falloff * vBright, 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('WebGL2 shader compile failed:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram | null {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.linkProgram(prog);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('WebGL2 program link failed:', gl.getProgramInfoLog(prog));
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

interface RenderTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

function createRenderTarget(
  gl: WebGL2RenderingContext,
  w: number,
  h: number,
  tryFloat: boolean,
): RenderTarget | null {
  const attempts = tryFloat ? [true, false] : [false];
  for (const useFloat of attempts) {
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) {
      if (tex) gl.deleteTexture(tex);
      if (fbo) gl.deleteFramebuffer(fbo);
      continue;
    }

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const internalFmt = useFloat ? gl.RGBA16F : gl.RGBA8;
    const srcType = useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, srcType, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (complete) {
      return { fbo, tex, w, h };
    }
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
  }
  return null;
}

/**
 * Fallback 2D energy-fibres drawer used ONLY if WebGL2 context or shader linking fails.
 */
function startFallback2D(
  canvas: HTMLCanvasElement,
  storyRef: React.MutableRefObject<StoryVisualState>,
): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const rand = mulberry32(4242);
  const rays = Array.from({ length: 120 }, () => ({
    angle: (rand() - 0.5) * 1.9,
    speed: 0.7 + rand() * 0.8,
    phase: rand() * Math.PI * 2,
    amp: 14 + rand() * 34,
    alpha: 0.08 + rand() * 0.16,
  }));

  let rafId = 0;
  let disposed = false;

  const draw = (now: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(draw);
    if (document.hidden) return;

    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    ctx.fillStyle = '#0e0904';
    ctx.fillRect(0, 0, w, h);

    const { tau, introSec } = storyRef.current;
    const t = now * 0.001;
    const reveal = STORY_TRACKS.introLength.eval(introSec);
    const irisAlpha = STORY_TRACKS.irisAlpha.eval(tau);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (irisAlpha > 0.05) {
      const cy = h * 0.42;
      const cx = w * 0.5;
      const rIn = Math.min(w, h) * STORY_TRACKS.irisInner.eval(tau) * 0.45;
      const rOut = Math.min(w, h) * STORY_TRACKS.irisOuter.eval(tau) * 0.55;
      for (let i = 0; i < 160; i++) {
        const a = (i / 160) * Math.PI * 2;
        ctx.strokeStyle = `rgba(231, 189, 100, ${(0.22 * irisAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        ctx.stroke();
      }
    } else {
      const originX = w;
      const originY = h * 0.54;
      const len = w * 0.88 * reveal;
      for (const ray of rays) {
        const endX = originX - Math.cos(ray.angle) * len;
        const endY =
          originY - Math.sin(ray.angle) * len * 0.65 + Math.sin(t * ray.speed + ray.phase) * ray.amp;
        const grad = ctx.createLinearGradient(originX, originY, endX, endY);
        grad.addColorStop(0, `rgba(247, 230, 196, ${ray.alpha * 1.4})`);
        grad.addColorStop(0.55, `rgba(231, 189, 100, ${ray.alpha})`);
        grad.addColorStop(1, 'rgba(165, 110, 54, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.quadraticCurveTo(
          originX - len * 0.45,
          originY + Math.cos(t + ray.phase) * ray.amp * 1.5,
          endX,
          endY,
        );
        ctx.stroke();
      }
    }

    ctx.restore();
  };

  rafId = requestAnimationFrame(draw);
  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
  };
}

export function EnergyFibresCanvas({
  storyRef,
  onSupportChange,
}: EnergyFibresCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onSupportRef = useRef(onSupportChange);

  useEffect(() => {
    onSupportRef.current = onSupportChange;
  }, [onSupportChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      onSupportRef.current?.(false);
      return startFallback2D(canvas, storyRef);
    }

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
      : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererName,
    );

    const hasColorFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));

    const strandProg = createProgram(gl, STRAND_VERT, STRAND_FRAG);
    const spriteProg = createProgram(gl, SPRITE_VERT, SPRITE_FRAG);
    const blurProg = createProgram(gl, QUAD_VERT, BLUR_FRAG);
    const compositeProg = createProgram(gl, QUAD_VERT, COMPOSITE_FRAG);

    if (!strandProg || !spriteProg || !blurProg || !compositeProg) {
      onSupportRef.current?.(false);
      return startFallback2D(canvas, storyRef);
    }

    onSupportRef.current?.(true);

    const ribbonVerts = createRibbonVertices();
    const quadVerts = createFullscreenQuadVertices();

    const ribbonBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuf);
    gl.bufferData(gl.ARRAY_BUFFER, ribbonVerts, gl.STATIC_DRAW);

    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

    const quadVao = gl.createVertexArray();
    gl.bindVertexArray(quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    const heroSeeds = createStrandSeeds(HERO_STRANDS, 1001, 0);
    const lineSeeds = createStrandSeeds(1, 2022, 0);
    lineSeeds.s1[0] = 0.5;
    lineSeeds.s1[1] = 0.72;
    lineSeeds.s1[2] = 0.95;
    lineSeeds.s1[3] = 0.0;
    lineSeeds.s2[2] = 0.85;

    const brushSeeds = createStrandSeeds(BRUSH_STRANDS, 3033, 0);
    const beamSeeds = createStrandSeeds(BEAM_STRANDS, 4044, 72);
    const irisSeeds = createStrandSeeds(IRIS_STRANDS, 5055, 0);

    const w1Beads = createBeadData(WALL_BEADS, 6066, heroSeeds, HERO_STRANDS);
    const w2Beads = createBeadData(WALL_BEADS, 7077, brushSeeds, BRUSH_STRANDS);
    const nodeSpriteData = createBeadData(1, 8088, lineSeeds, 1);
    const bokehSpriteData = createBeadData(BOKEH_COUNT, 9099, heroSeeds, HERO_STRANDS);

    const buildStrandVAO = (seeds: { s1: Float32Array; s2: Float32Array }) => {
      const vao = gl.createVertexArray();
      const b1 = gl.createBuffer();
      const b2 = gl.createBuffer();
      gl.bindVertexArray(vao);

      // Location 0: per-vertex ribbon coordinate (divisor 0)
      gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(0, 0);

      // Location 1 & 2: per-instance seeds (divisor 1)
      gl.bindBuffer(gl.ARRAY_BUFFER, b1);
      gl.bufferData(gl.ARRAY_BUFFER, seeds.s1, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(1, 1);

      gl.bindBuffer(gl.ARRAY_BUFFER, b2);
      gl.bufferData(gl.ARRAY_BUFFER, seeds.s2, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(2, 1);

      gl.bindVertexArray(null);
      return { vao, buffers: [b1, b2] };
    };

    const buildSpriteVAO = (data: ReturnType<typeof createBeadData>) => {
      const vao = gl.createVertexArray();
      const bufs = [
        gl.createBuffer(),
        gl.createBuffer(),
        gl.createBuffer(),
        gl.createBuffer(),
      ];
      const arrays = [data.b1, data.b2, data.ps1, data.ps2];
      gl.bindVertexArray(vao);
      for (let i = 0; i < 4; i++) {
        gl.bindBuffer(gl.ARRAY_BUFFER, bufs[i]);
        gl.bufferData(gl.ARRAY_BUFFER, arrays[i], gl.STATIC_DRAW);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0);
      }
      gl.bindVertexArray(null);
      return { vao, buffers: bufs };
    };

    const vaos = {
      hero: buildStrandVAO(heroSeeds),
      line: buildStrandVAO(lineSeeds),
      brush: buildStrandVAO(brushSeeds),
      beam: buildStrandVAO(beamSeeds),
      iris: buildStrandVAO(irisSeeds),
      w1Beads: buildSpriteVAO(w1Beads),
      w2Beads: buildSpriteVAO(w2Beads),
      node: buildSpriteVAO(nodeSpriteData),
      bokeh: buildSpriteVAO(bokehSpriteData),
    };

    let targets: {
      scene: RenderTarget | null;
      q1: RenderTarget | null;
      q2: RenderTarget | null;
      e1: RenderTarget | null;
      e2: RenderTarget | null;
    } = { scene: null, q1: null, q2: null, e1: null, e2: null };

    const disposeTargets = () => {
      Object.values(targets).forEach((t) => {
        if (!t) return;
        gl.deleteFramebuffer(t.fbo);
        gl.deleteTexture(t.tex);
      });
      targets = { scene: null, q1: null, q2: null, e1: null, e2: null };
    };

    let widthPx = 1;
    let heightPx = 1;
    let dpr = 1;

    const rebuildTargets = () => {
      disposeTargets();
      dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.6);
      const cssW = Math.max(1, window.innerWidth);
      const cssH = Math.max(1, window.innerHeight);
      widthPx = Math.max(1, Math.floor(cssW * dpr));
      heightPx = Math.max(1, Math.floor(cssH * dpr));
      canvas.width = widthPx;
      canvas.height = heightPx;

      const qw = Math.max(1, Math.floor(widthPx / 4));
      const qh = Math.max(1, Math.floor(heightPx / 4));
      const ew = Math.max(1, Math.floor(widthPx / 8));
      const eh = Math.max(1, Math.floor(heightPx / 8));

      targets.scene = createRenderTarget(gl, widthPx, heightPx, hasColorFloat);
      targets.q1 = createRenderTarget(gl, qw, qh, hasColorFloat);
      targets.q2 = createRenderTarget(gl, qw, qh, hasColorFloat);
      targets.e1 = createRenderTarget(gl, ew, eh, hasColorFloat);
      targets.e2 = createRenderTarget(gl, ew, eh, hasColorFloat);
    };

    rebuildTargets();
    window.addEventListener('resize', rebuildTargets);

    const su = (name: string) => gl.getUniformLocation(strandProg, name);
    const spu = (name: string) => gl.getUniformLocation(spriteProg, name);
    const bu = (name: string) => gl.getUniformLocation(blurProg, name);
    const cu = (name: string) => gl.getUniformLocation(compositeProg, name);

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    const t0 = performance.now();

    const drawFrame = (now: number) => {
      if (disposed) return;
      if (document.hidden || storyRef.current.scrollS === 0) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      const elapsed = (now - t0) * 0.001;
      const { scrollS, tau, introSec } = storyRef.current;

      const isPortrait =
        window.innerWidth <= 820 || window.innerWidth < window.innerHeight ? 1 : 0;
      const portraitFanLen = isPortrait ? 1.5 : 1.0;
      const portraitFanSpread = isPortrait ? 0.85 : 1.0;
      const portraitScale = isPortrait ? 0.68 : 1.0;

      const fovRad = (30 * Math.PI) / 180;
      const aspect = widthPx / Math.max(1, heightPx);
      const halfH = Math.tan(fovRad * 0.5) * 6.0;
      const halfW = halfH * aspect;

      const camZ = STORY_TRACKS.camZ.eval(tau);
      const camYaw = STORY_TRACKS.camYaw.eval(tau);

      const useBloomFbo = Boolean(
        targets.scene && targets.q1 && targets.q2 && targets.e1 && targets.e2,
      );

      gl.bindFramebuffer(gl.FRAMEBUFFER, useBloomFbo ? targets.scene!.fbo : null);
      gl.viewport(0, 0, widthPx, heightPx);
      if (useBloomFbo) {
        gl.clearColor(0, 0, 0, 0);
      } else {
        gl.clearColor(0.0549, 0.0353, 0.0157, 1.0);
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      // 1) STRAND PASSES
      gl.useProgram(strandProg);
      gl.uniform1f(su('uTime'), elapsed);
      gl.uniform2f(su('uRes'), widthPx, heightPx);
      gl.uniform1f(su('uDpr'), dpr);
      gl.uniform1f(su('uCamZ'), camZ);
      gl.uniform1f(su('uCamYaw'), camYaw);
      gl.uniform1f(su('uHalfW'), halfW);
      gl.uniform1f(su('uHalfH'), halfH);

      const heroBaseY = isPortrait ? 0.36 : 0.55;
      const heroOriginY = heroBaseY + STORY_TRACKS.heroOriginDrop.eval(tau);
      const heroOriginX = 1.0 + STORY_TRACKS.heroShiftRight.eval(tau);
      const heroLength = 2.1 * halfW * portraitFanLen;
      const heroSpread = 2.05 * portraitFanSpread * STORY_TRACKS.heroSpreadMul.eval(tau);
      const heroReveal = STORY_TRACKS.introLength.eval(introSec);
      const heroWave = STORY_TRACKS.heroWaveAmp.eval(tau);
      const heroCurl = STORY_TRACKS.heroCurl.eval(tau);
      const wall1X = STORY_TRACKS.wall1X.eval(tau);
      const wall1Active = STORY_TRACKS.introWallSettle.eval(introSec);
      const heroAlpha = STORY_TRACKS.heroAlphaMul.eval(tau);
      const heroFocus = 6.0 - camZ * 0.9;

      // (a) Hero Fan
      if (heroAlpha > 0.005 && heroReveal > 0.005) {
        gl.bindVertexArray(vaos.hero.vao);
        gl.uniform1i(su('uMode'), 0);
        gl.uniform1f(su('uTotalCount'), HERO_STRANDS);
        gl.uniform2f(su('uOriginScreen'), heroOriginX, heroOriginY);
        gl.uniform1f(su('uLength'), heroLength);
        gl.uniform1f(su('uSpread'), heroSpread);
        gl.uniform1f(su('uDroop'), 0.25);
        gl.uniform1f(su('uWaveAmp'), heroWave);
        gl.uniform1f(su('uCurl'), heroCurl);
        gl.uniform1f(su('uReveal'), heroReveal);
        gl.uniform1f(
          su('uDensityFrac'),
          STORY_TRACKS.introStrandsFill.eval(introSec) *
            STORY_TRACKS.heroDensityMul.eval(tau),
        );
        gl.uniform1f(su('uAlpha'), 0.22 * heroAlpha);
        gl.uniform1f(su('uBaseWidth'), 2.5);
        gl.uniform1f(su('uDofStrength'), 0.85);
        gl.uniform1f(su('uFocusZ'), heroFocus);
        gl.uniform1f(su('uStemLock'), 0.0);
        gl.uniform1f(su('uWallActive'), wall1Active);
        gl.uniform1f(su('uWallX'), wall1X);
        gl.uniform1f(su('uWallLeftDim'), 0.3);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, VERTS_PER_STRAND, HERO_STRANDS);
      }

      // (b) Bright Line into the Wall
      const lineReveal = STORY_TRACKS.lineReveal.eval(tau);
      if (lineReveal > 0.005) {
        gl.bindVertexArray(vaos.line.vao);
        gl.uniform1i(su('uMode'), 0);
        gl.uniform1f(su('uTotalCount'), 1);
        gl.uniform2f(su('uOriginScreen'), 1.0, 0.5);
        gl.uniform1f(su('uLength'), 0.92 * halfW);
        gl.uniform1f(su('uSpread'), 0.0);
        gl.uniform1f(su('uDroop'), 0.0);
        gl.uniform1f(su('uWaveAmp'), 0.015);
        gl.uniform1f(su('uCurl'), 0.0);
        gl.uniform1f(su('uReveal'), lineReveal);
        gl.uniform1f(su('uDensityFrac'), 1.0);
        gl.uniform1f(su('uAlpha'), 0.52 * lineReveal);
        gl.uniform1f(su('uBaseWidth'), 3.4);
        gl.uniform1f(su('uDofStrength'), 0.4);
        gl.uniform1f(su('uFocusZ'), 6.0 - camZ);
        gl.uniform1f(su('uStemLock'), 0.0);
        gl.uniform1f(su('uWallActive'), 0.0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, VERTS_PER_STRAND, 1);
      }

      // (c) Brush + Second Wall W2
      const brushReveal = STORY_TRACKS.brushReveal.eval(tau);
      const brushAlpha = STORY_TRACKS.brushAlpha.eval(tau);
      const brushOriginX = STORY_TRACKS.brushOriginX.eval(tau);
      const brushOriginY = STORY_TRACKS.brushOriginY.eval(tau);
      const brushLength = 1.3 * halfW * portraitFanLen;
      const brushSpread = STORY_TRACKS.brushSpread.eval(tau) * portraitFanSpread;
      const brushDroop = STORY_TRACKS.brushDroop.eval(tau);
      const w2Active = STORY_TRACKS.w2EdgeActive.eval(tau);
      const w2EdgeX = STORY_TRACKS.w2EdgeX.eval(tau);

      if (brushReveal > 0.005 && brushAlpha > 0.005) {
        gl.bindVertexArray(vaos.brush.vao);
        gl.uniform1i(su('uMode'), 0);
        gl.uniform1f(su('uTotalCount'), BRUSH_STRANDS);
        gl.uniform2f(su('uOriginScreen'), brushOriginX, brushOriginY);
        gl.uniform1f(su('uLength'), brushLength);
        gl.uniform1f(su('uSpread'), brushSpread);
        gl.uniform1f(su('uDroop'), brushDroop);
        gl.uniform1f(su('uWaveAmp'), 0.09);
        gl.uniform1f(su('uCurl'), 0.18);
        gl.uniform1f(su('uReveal'), brushReveal);
        gl.uniform1f(su('uDensityFrac'), 1.0);
        gl.uniform1f(su('uAlpha'), 0.18 * brushAlpha);
        gl.uniform1f(su('uBaseWidth'), STORY_TRACKS.brushDofWidth.eval(tau));
        gl.uniform1f(su('uDofStrength'), 1.15);
        gl.uniform1f(su('uFocusZ'), 6.0 + 2.8 * (1.0 - smoothstep(7.0, 8.2, tau)));
        gl.uniform1f(su('uStemLock'), 0.16);
        gl.uniform1f(su('uWallActive'), w2Active);
        gl.uniform1f(su('uWallX'), w2EdgeX);
        gl.uniform1f(su('uWallLeftDim'), 0.3);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, VERTS_PER_STRAND, BRUSH_STRANDS);
      }

      // (d) Beam -> Horn -> Hourglass -> Braided Catmull-Rom Tube
      const beamReveal = STORY_TRACKS.beamReveal.eval(tau);
      const beamTubeAlpha = STORY_TRACKS.beamTubeAlpha.eval(tau);
      if (beamReveal > 0.005 && beamTubeAlpha > 0.005) {
        gl.bindVertexArray(vaos.beam.vao);
        gl.uniform1i(su('uMode'), 1);
        gl.uniform1f(su('uTotalCount'), BEAM_STRANDS);
        gl.uniform2f(su('uOriginScreen'), STORY_TRACKS.beamAnchorX.eval(tau), 0.5);
        gl.uniform1f(su('uLength'), 2.35 * portraitScale);
        gl.uniform1f(su('uReveal'), beamReveal);
        gl.uniform1f(su('uDensityFrac'), 1.0);
        gl.uniform1f(su('uAlpha'), 0.22 * beamTubeAlpha);
        gl.uniform1f(su('uBaseWidth'), STORY_TRACKS.beamDofWidth.eval(tau));
        gl.uniform1f(su('uDofStrength'), 1.35);
        gl.uniform1f(su('uFocusZ'), STORY_TRACKS.beamDofFocus.eval(tau));
        gl.uniform1f(su('uWallActive'), 0.0);

        gl.uniform1f(
          su('uHornRadius'),
          STORY_TRACKS.beamHornRadius.eval(tau) * portraitScale,
        );
        gl.uniform1f(su('uBeamRoll'), STORY_TRACKS.beamRoll.eval(tau));
        gl.uniform1f(su('uHourglassMorph'), STORY_TRACKS.hourglassMorph.eval(tau));
        gl.uniform1f(su('uHourglassTwist'), STORY_TRACKS.hourglassTwist.eval(tau));
        gl.uniform1f(su('uHourglassSnap'), smoothstep(13.6, 14.2, tau));
        gl.uniform1f(
          su('uHourglassRadius'),
          STORY_TRACKS.hourglassRadius.eval(tau) * portraitScale,
        );
        gl.uniform1f(
          su('uHourglassWidthMul'),
          STORY_TRACKS.hourglassWidthMul.eval(tau) * 0.8,
        );

        gl.uniform1f(su('uTubeMorph'), STORY_TRACKS.tubeMorph.eval(tau));
        gl.uniform1f(su('uTubeScale'), STORY_TRACKS.tubeScale.eval(tau) * portraitScale);
        gl.uniform1f(su('uTubeZ'), STORY_TRACKS.tubeZ.eval(tau));
        gl.uniform1f(su('uTubeShiftX'), STORY_TRACKS.tubeShiftX.eval(tau));
        gl.uniform1f(su('uTubeTiltX'), STORY_TRACKS.tubeTiltX.eval(tau));
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, VERTS_PER_STRAND, BEAM_STRANDS);
      }

      // (e) Radial Iris (720 Fibres)
      const irisAlpha = STORY_TRACKS.irisAlpha.eval(tau);
      if (irisAlpha > 0.005) {
        gl.bindVertexArray(vaos.iris.vao);
        gl.uniform1i(su('uMode'), 2);
        gl.uniform1f(su('uTotalCount'), IRIS_STRANDS);
        gl.uniform1f(su('uReveal'), 1.0);
        gl.uniform1f(su('uDensityFrac'), 1.0);
        gl.uniform1f(su('uAlpha'), 0.2 * irisAlpha);
        gl.uniform1f(su('uBaseWidth'), 2.1);
        gl.uniform1f(su('uDofStrength'), 0.45);
        gl.uniform1f(su('uFocusZ'), 6.0);
        gl.uniform1f(su('uWallActive'), 0.0);

        gl.uniform1f(su('uIrisInner'), STORY_TRACKS.irisInner.eval(tau) * portraitScale);
        gl.uniform1f(su('uIrisOuter'), STORY_TRACKS.irisOuter.eval(tau) * portraitScale);
        gl.uniform1f(su('uIrisTiltX'), STORY_TRACKS.irisTiltX.eval(tau));
        gl.uniform1f(
          su('uIrisCenterY'),
          isPortrait ? 0.34 : STORY_TRACKS.irisCenterY.eval(tau),
        );
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, VERTS_PER_STRAND, IRIS_STRANDS);
      }

      // 2) SPRITE PASSES
      gl.useProgram(spriteProg);
      gl.uniform1f(spu('uTime'), elapsed);
      gl.uniform2f(spu('uRes'), widthPx, heightPx);
      gl.uniform1f(spu('uDpr'), dpr);
      gl.uniform1f(spu('uCamZ'), camZ);
      gl.uniform1f(spu('uCamYaw'), camYaw);
      gl.uniform1f(spu('uHalfW'), halfW);
      gl.uniform1f(spu('uHalfH'), halfH);
      gl.uniform1f(spu('uScrollParallax'), scrollS);

      const w1BeadsGlow = STORY_TRACKS.wall1BeadsGlow.eval(tau);
      if (w1BeadsGlow > 0.005 && heroAlpha > 0.005) {
        gl.bindVertexArray(vaos.w1Beads.vao);
        gl.uniform1i(spu('uSpriteMode'), 0);
        gl.uniform2f(spu('uOriginScreen'), heroOriginX, heroOriginY);
        gl.uniform1f(spu('uLength'), heroLength);
        gl.uniform1f(spu('uSpread'), heroSpread);
        gl.uniform1f(spu('uDroop'), 0.25);
        gl.uniform1f(spu('uWaveAmp'), heroWave);
        gl.uniform1f(spu('uCurl'), heroCurl);
        gl.uniform1f(spu('uReveal'), heroReveal);
        gl.uniform1f(spu('uStemLock'), 0.0);
        gl.uniform1f(spu('uWallX'), wall1X);
        gl.uniform1f(spu('uGlowAlpha'), w1BeadsGlow * heroAlpha * 0.78);
        gl.drawArrays(gl.POINTS, 0, WALL_BEADS);
      }

      const w2Glow = STORY_TRACKS.w2BeadsGlow.eval(tau);
      if (w2Glow > 0.005 && brushAlpha > 0.005) {
        gl.bindVertexArray(vaos.w2Beads.vao);
        gl.uniform1i(spu('uSpriteMode'), 0);
        gl.uniform2f(spu('uOriginScreen'), brushOriginX, brushOriginY);
        gl.uniform1f(spu('uLength'), brushLength);
        gl.uniform1f(spu('uSpread'), brushSpread);
        gl.uniform1f(spu('uDroop'), brushDroop);
        gl.uniform1f(spu('uWaveAmp'), 0.09);
        gl.uniform1f(spu('uCurl'), 0.18);
        gl.uniform1f(spu('uReveal'), brushReveal);
        gl.uniform1f(spu('uStemLock'), 0.16);
        gl.uniform1f(spu('uWallX'), w2EdgeX);
        gl.uniform1f(spu('uGlowAlpha'), w2Glow * brushAlpha * 0.78);
        gl.drawArrays(gl.POINTS, 0, WALL_BEADS);
      }

      const nodeGlow = STORY_TRACKS.nodeGlow.eval(tau);
      if (nodeGlow > 0.005) {
        gl.bindVertexArray(vaos.node.vao);
        gl.uniform1i(spu('uSpriteMode'), 1);
        gl.uniform2f(spu('uOriginScreen'), 0.605, 0.5);
        gl.uniform1f(spu('uGlowAlpha'), nodeGlow);
        gl.drawArrays(gl.POINTS, 0, 1);
      }

      const bokehAlpha =
        STORY_TRACKS.introBokehAlpha.eval(introSec) *
        STORY_TRACKS.bokehScrollFade.eval(tau);
      if (bokehAlpha > 0.005) {
        gl.bindVertexArray(vaos.bokeh.vao);
        gl.uniform1i(spu('uSpriteMode'), 2);
        gl.uniform1f(spu('uGlowAlpha'), bokehAlpha);
        gl.drawArrays(gl.POINTS, 0, BOKEH_COUNT);
      }

      // 3) TWO-LEVEL SEPARABLE 9-TAP GAUSSIAN BLOOM + TONE CURVE COMPOSITE
      if (useBloomFbo) {
        gl.disable(gl.BLEND);
        gl.useProgram(blurProg);
        gl.bindVertexArray(quadVao);

        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.q1!.fbo);
        gl.viewport(0, 0, targets.q1!.w, targets.q1!.h);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, targets.scene!.tex);
        gl.uniform1i(bu('uTex'), 0);
        gl.uniform2f(bu('uStep'), 1.0 / targets.q1!.w, 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.q2!.fbo);
        gl.viewport(0, 0, targets.q2!.w, targets.q2!.h);
        gl.bindTexture(gl.TEXTURE_2D, targets.q1!.tex);
        gl.uniform2f(bu('uStep'), 0.0, 1.0 / targets.q2!.h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.e1!.fbo);
        gl.viewport(0, 0, targets.e1!.w, targets.e1!.h);
        gl.bindTexture(gl.TEXTURE_2D, targets.q2!.tex);
        gl.uniform2f(bu('uStep'), 1.0 / targets.e1!.w, 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.e2!.fbo);
        gl.viewport(0, 0, targets.e2!.w, targets.e2!.h);
        gl.bindTexture(gl.TEXTURE_2D, targets.e1!.tex);
        gl.uniform2f(bu('uStep'), 0.0, 1.0 / targets.e2!.h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, widthPx, heightPx);
        gl.useProgram(compositeProg);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, targets.scene!.tex);
        gl.uniform1i(cu('uSharp'), 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, targets.q2!.tex);
        gl.uniform1i(cu('uBlurQuarter'), 1);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, targets.e2!.tex);
        gl.uniform1i(cu('uBlurEighth'), 2);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      if (isSoftwareGl) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(drawFrame);
        }, 40);
      } else {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener('resize', rebuildTargets);
      disposeTargets();
      gl.deleteBuffer(ribbonBuf);
      gl.deleteBuffer(quadBuf);
      gl.deleteVertexArray(quadVao);
      Object.values(vaos).forEach((entry) => {
        gl.deleteVertexArray(entry.vao);
        entry.buffers.forEach((b) => gl.deleteBuffer(b));
      });
      gl.deleteProgram(strandProg);
      gl.deleteProgram(spriteProg);
      gl.deleteProgram(blurProg);
      gl.deleteProgram(compositeProg);
    };
  }, [storyRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
