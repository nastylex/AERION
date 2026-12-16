export type KeyframePair = readonly [number, number];

export interface MonotoneTrack {
  eval: (t: number) => number;
}

/**
 * Piecewise-linear mapping between normalized scroll units s (0..18)
 * and story time tau (3.2..22.6).
 */
const SCROLL_S_KNOTS = [0, 2.5, 3.0, 10.5, 11.1, 18.0];
const STORY_TAU_KNOTS = [3.2, 5.7, 7.0, 14.5, 15.7, 22.6];

export function scrollToTau(s: number): number {
  const clamped = Math.max(0, Math.min(18, s));
  for (let i = 0; i < SCROLL_S_KNOTS.length - 1; i++) {
    const s0 = SCROLL_S_KNOTS[i];
    const s1 = SCROLL_S_KNOTS[i + 1];
    if (clamped <= s1 || i === SCROLL_S_KNOTS.length - 2) {
      const t = (clamped - s0) / Math.max(1e-6, s1 - s0);
      return STORY_TAU_KNOTS[i] + t * (STORY_TAU_KNOTS[i + 1] - STORY_TAU_KNOTS[i]);
    }
  }
  return STORY_TAU_KNOTS[STORY_TAU_KNOTS.length - 1];
}

export function tauToScroll(tau: number): number {
  const clamped = Math.max(
    STORY_TAU_KNOTS[0],
    Math.min(STORY_TAU_KNOTS[STORY_TAU_KNOTS.length - 1], tau),
  );
  for (let i = 0; i < STORY_TAU_KNOTS.length - 1; i++) {
    const t0 = STORY_TAU_KNOTS[i];
    const t1 = STORY_TAU_KNOTS[i + 1];
    if (clamped <= t1 || i === STORY_TAU_KNOTS.length - 2) {
      const f = (clamped - t0) / Math.max(1e-6, t1 - t0);
      return SCROLL_S_KNOTS[i] + f * (SCROLL_S_KNOTS[i + 1] - SCROLL_S_KNOTS[i]);
    }
  }
  return 18;
}

/**
 * Monotone cubic Hermite spline (Fritsch-Carlson) with flat tangents at ends.
 * Never overshoots; soft arrival and departure on every keyframe.
 */
export function createTrack(knots: readonly KeyframePair[]): MonotoneTrack {
  const n = knots.length;
  if (n === 0) return { eval: () => 0 };
  if (n === 1) return { eval: () => knots[0][1] };

  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = knots[i][0];
    ys[i] = knots[i][1];
  }

  const deltas = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = Math.max(1e-6, xs[i + 1] - xs[i]);
    deltas[i] = (ys[i + 1] - ys[i]) / dx;
  }

  const m = new Float64Array(n);
  m[0] = 0;
  m[n - 1] = 0;

  for (let i = 1; i < n - 1; i++) {
    const d0 = deltas[i - 1];
    const d1 = deltas[i];
    if (d0 * d1 <= 0) {
      m[i] = 0;
    } else {
      m[i] = (d0 + d1) * 0.5;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const d = deltas[i];
    if (Math.abs(d) < 1e-8) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / d;
      const b = m[i + 1] / d;
      const sq = a * a + b * b;
      if (sq > 9) {
        const s = 3 / Math.sqrt(sq);
        m[i] = s * a * d;
        m[i + 1] = s * b * d;
      }
    }
  }

  return {
    eval(t: number): number {
      if (t <= xs[0]) return ys[0];
      if (t >= xs[n - 1]) return ys[n - 1];

      let lo = 0;
      let hi = n - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (xs[mid] <= t) lo = mid;
        else hi = mid;
      }

      const h = Math.max(1e-6, xs[lo + 1] - xs[lo]);
      const u = (t - xs[lo]) / h;
      const u2 = u * u;
      const u3 = u2 * u;

      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;

      return h00 * ys[lo] + h10 * h * m[lo] + h01 * ys[lo + 1] + h11 * h * m[lo + 1];
    },
  };
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Story tracks indexed by introTime (seconds) and story time tau (3.2..22.6)
 */
export const STORY_TRACKS = {
  // Time-based intro (plays 0..3.0s)
  introLength: createTrack([
    [0.0, 0.12],
    [0.35, 0.3],
    [0.6, 0.48],
    [1.0, 0.74],
    [1.5, 0.92],
    [2.1, 1.0],
  ]),
  introStrandsFill: createTrack([
    [0.3, 0.3],
    [2.0, 1.0],
  ]),
  introWallSettle: createTrack([
    [1.9, 0.0],
    [3.0, 1.0],
  ]),
  introBokehAlpha: createTrack([
    [0.9, 0.0],
    [1.8, 1.0],
  ]),

  // Camera dolly & yaw (tau)
  camZ: createTrack([
    [3.2, 0.0],
    [3.6, 0.5],
    [4.0, 2.4],
    [4.4, 3.2],
    [5.4, 3.5],
    [7.2, 2.2],
    [9.4, 0.3],
    [11.0, 0.0],
  ]),
  camYaw: createTrack([
    [3.2, 0.0],
    [4.3, 0.18],
    [6.8, 0.12],
    [9.4, 0.0],
  ]),

  // Hero fan evolution on scroll (tau)
  heroOriginDrop: createTrack([
    [3.2, 0.0],
    [4.6, 0.25],
    [7.0, 0.25],
    [9.0, 0.12],
  ]),
  heroWaveAmp: createTrack([
    [3.2, 0.012],
    [4.5, 0.23],
    [7.0, 0.18],
    [8.8, 0.06],
  ]),
  heroCurl: createTrack([
    [3.2, 0.0],
    [4.5, 0.35],
    [7.4, 0.15],
  ]),
  wall1X: createTrack([
    [3.2, 0.47],
    [3.6, 0.48],
    [4.6, 0.53],
    [7.0, 0.55],
    [9.2, 0.55],
    [11.4, 1.05],
  ]),
  wall1BeadsGlow: createTrack([
    [3.2, 0.0],
    [3.4, 1.0],
    [7.2, 1.0],
    [8.2, 0.0],
  ]),
  heroSpreadMul: createTrack([
    [7.0, 1.0],
    [8.4, 0.38],
  ]),
  heroDensityMul: createTrack([
    [7.0, 1.0],
    [8.4, 0.3],
  ]),
  heroAlphaMul: createTrack([
    [7.0, 1.0],
    [8.4, 0.75],
    [9.2, 0.75],
    [11.6, 0.0],
  ]),
  heroShiftRight: createTrack([
    [9.2, 0.0],
    [11.6, 0.55],
  ]),

  // Bokeh fade out on scroll
  bokehScrollFade: createTrack([
    [3.3, 1.0],
    [4.6, 0.0],
  ]),

  // Beat 2: Bright line & glowing node at wall
  lineReveal: createTrack([
    [4.15, 0.0],
    [4.6, 1.0],
    [5.8, 1.0],
    [7.0, 0.0],
  ]),
  nodeGlow: createTrack([
    [4.42, 0.0],
    [4.65, 1.0],
    [7.4, 1.0],
    [8.6, 0.0],
  ]),

  // Beat 3 & 5: Node Brush (460 strands) + Second Wall (W2)
  brushReveal: createTrack([
    [4.6, 0.0],
    [4.7, 0.2],
    [4.85, 0.38],
    [5.0, 0.52],
    [5.2, 0.68],
    [5.5, 0.86],
    [5.9, 1.0],
  ]),
  brushDofWidth: createTrack([
    [4.6, 2.8],
    [7.0, 2.8],
    [8.2, 1.9],
  ]),
  brushDroop: createTrack([
    [4.6, 2.2],
    [7.0, 2.0],
    [7.6, 0.9],
    [8.2, 0.2],
    [9.2, 0.1],
  ]),
  brushSpread: createTrack([
    [4.6, 1.0],
    [7.0, 1.1],
    [8.2, 1.8],
    [9.4, 2.2],
  ]),
  brushOriginX: createTrack([
    [4.6, 0.605],
    [7.0, 0.605],
    [8.6, 0.96],
    [9.5, 1.08],
  ]),
  brushOriginY: createTrack([
    [4.6, 0.5],
    [7.0, 0.5],
    [8.6, 0.26],
    [9.5, 0.18],
  ]),
  brushAlpha: createTrack([
    [4.6, 1.0],
    [9.6, 1.0],
    [11.2, 0.0],
  ]),
  w2EdgeActive: createTrack([
    [8.5, 0.0],
    [9.05, 1.0],
  ]),
  w2EdgeX: createTrack([
    [8.5, 0.38],
    [9.1, 0.49],
    [9.25, 0.52],
    [9.8, 0.58],
    [10.5, 0.62],
    [11.5, 0.7],
  ]),
  w2BeadsGlow: createTrack([
    [8.55, 0.0],
    [9.0, 1.0],
    [10.4, 1.0],
    [11.2, 0.0],
  ]),

  // Beat 6–10: Beam -> Horn -> Twist & Hourglass -> Collapse -> Braided Tube
  beamReveal: createTrack([
    [9.0, 0.0],
    [9.3, 0.2],
    [9.6, 0.45],
    [10.0, 0.8],
    [10.4, 1.0],
  ]),
  beamAnchorX: createTrack([
    [9.0, 0.52],
    [9.6, 0.58],
    [10.2, 0.62],
    [11.0, 0.66],
    [12.0, 0.5],
  ]),
  beamHornRadius: createTrack([
    [9.0, 0.04],
    [10.4, 0.4],
    [11.8, 0.09],
    [13.4, 0.62],
    [14.0, 0.25],
  ]),
  beamRoll: createTrack([
    [10.2, 0.0],
    [12.0, -0.35],
    [12.4, -0.52],
    [12.8, -0.7],
    [13.1, -1.15],
    [13.4, -1.8],
    [13.7, -2.62],
    [14.0, -3.1],
    [14.5, -Math.PI],
  ]),
  beamDofWidth: createTrack([
    [9.0, 1.4],
    [12.6, 1.6],
    [13.4, 6.2],
    [14.2, 1.8],
  ]),
  beamDofFocus: createTrack([
    [9.0, 6.0],
    [13.1, 6.0],
    [13.4, 15.0],
    [14.2, 6.0],
  ]),
  hourglassMorph: createTrack([
    [13.5, 0.0],
    [14.2, 1.0],
    [15.65, 1.0],
    [16.35, 0.0],
  ]),
  hourglassTwist: createTrack([
    [13.5, 0.6],
    [14.5, 2.75],
    [15.7, 2.75],
    [16.3, 0.9],
  ]),
  hourglassRadius: createTrack([
    [13.6, 1.0],
    [14.5, 1.35],
    [15.6, 1.35],
    [16.35, 0.03],
  ]),
  hourglassWidthMul: createTrack([
    [13.6, 1.0],
    [14.3, 2.8],
    [15.7, 2.8],
    [16.35, 1.35],
  ]),
  tubeMorph: createTrack([
    [15.7, 0.0],
    [16.35, 1.0],
  ]),
  tubeScale: createTrack([
    [16.0, 0.7],
    [16.4, 0.82],
    [16.8, 0.98],
    [17.2, 1.08],
    [17.6, 1.22],
    [18.0, 1.5],
    [18.4, 1.9],
  ]),
  tubeZ: createTrack([
    [16.0, 0.0],
    [16.4, 0.6],
    [16.8, 0.9],
    [17.2, 1.4],
    [17.8, 3.0],
    [18.4, 4.4],
  ]),
  tubeShiftX: createTrack([
    [16.0, 0.0],
    [18.4, -0.7],
  ]),
  tubeTiltX: createTrack([
    [16.0, 0.0],
    [18.4, 0.9],
  ]),
  beamTubeAlpha: createTrack([
    [9.0, 1.0],
    [18.2, 1.0],
    [18.6, 0.0],
  ]),

  // Beat 11: Radial Iris (720 fibres)
  irisAlpha: createTrack([
    [18.55, 0.0],
    [18.85, 1.0],
    [22.6, 1.0],
  ]),
  irisInner: createTrack([
    [18.6, 0.03],
    [18.8, 0.04],
    [19.2, 0.09],
    [19.6, 0.16],
    [20.2, 0.32],
  ]),
  irisOuter: createTrack([
    [18.6, 0.05],
    [18.8, 0.09],
    [19.2, 0.19],
    [19.6, 0.45],
    [20.2, 0.95],
  ]),
  irisTiltX: createTrack([
    [18.6, 0.8],
    [20.2, 0.5],
  ]),
  irisCenterY: createTrack([
    [18.6, 0.5],
    [20.2, 0.4],
  ]),

  // DOM Text & Dashboard beats (tau)
  heroExit: createTrack([
    [3.6, 0.0],
    [3.95, 1.0],
  ]),
  secBEnter: createTrack([
    [4.78, 0.0],
    [5.2, 1.0],
  ]),
  secBExit: createTrack([
    [7.0, 0.0],
    [7.9, 1.0],
  ]),
  secCEnter: createTrack([
    [13.95, 0.0],
    [14.35, 1.0],
  ]),
  secCExit: createTrack([
    [15.75, 0.0],
    [16.45, 1.0],
  ]),
  dashRise: createTrack([
    [19.3, 0.0],
    [20.2, 0.45],
    [21.4, 0.85],
    [22.6, 1.0],
  ]),
};
