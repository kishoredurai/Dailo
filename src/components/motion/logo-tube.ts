import {
  CHECK,
  FRAME_PIECES,
  FRAME_WIDTH,
  GAP,
  HUMP_RADIUS,
  LEG,
  LEG_TAPER,
  type LogoPaint,
  type Point,
  WAVE_PAINT,
  WAVE_WIDTH,
} from "@/components/logo-art";

type Rgb = readonly [number, number, number];

/** A point on the mark's line: where the line heads from there, how thick it is and its sRGB color. */
export type TubeSample = { point: Point; tangent: Point; radius: number; color: Rgb };

export type LogoTube = {
  /** From the bottom of the stem, up and around the D, into the wave and out to the tip of the check. */
  samples: TubeSample[];
  /** The stem's end is cut along this line, which runs alongside the wave a gap's width away, as in the flat mark. */
  stemCut: readonly [Point, Point];
};

const HALF = FRAME_WIDTH / 2;
const WAVE_RADIUS = WAVE_WIDTH / 2;
/** FRAME_PATH starts the stem here; the cut decides where it really ends. */
const STEM_BOTTOM = 58;
/** Longest distance between samples, in the mark's 100 × 100 units. */
const STEP = 1.5;
/** A corner turns in place, in steps of this angle, the way a round line join does. */
const JOINT_STEP = Math.PI / 24;

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const unit = ([x, y]: Point): Point => [x / Math.hypot(x, y), y / Math.hypot(x, y)];
const direction = (from: Point, to: Point) => unit([to[0] - from[0], to[1] - from[1]]);

/** A weighted sum of the leg's control points: a point on it, or its slope, depending on the weights. */
const weigh = (weights: readonly number[]): Point => [
  LEG.reduce((sum, point, k) => sum + weights[k] * point[0], 0),
  LEG.reduce((sum, point, k) => sum + weights[k] * point[1], 0),
];

function legAt(t: number) {
  const s = 1 - t;
  return weigh([s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]);
}

function legTangent(t: number) {
  const s = 1 - t;
  return unit(weigh([-3 * s * s, 3 * s * s - 6 * s * t, 6 * s * t - 3 * t * t, 3 * t * t]));
}

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** The color a linear gradient paints at `point`, the way SVG pads it past its ends. */
function paintAt({ from, to, stops }: LogoPaint, point: Point): Rgb {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const offset = ((point[0] - from[0]) * dx + (point[1] - from[1]) * dy) / (dx * dx + dy * dy);
  const after = stops.findIndex(([stop]) => stop >= offset);
  if (after <= 0) return hexToRgb(stops[after === 0 ? 0 : stops.length - 1][1]);
  const [[o0, c0], [o1, c1]] = [stops[after - 1], stops[after]];
  const k = (offset - o0) / (o1 - o0);
  const [a, b] = [hexToRgb(c0), hexToRgb(c1)];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** Going down the stem's edge at `x`, where the cut begins: the first point within the wave's half width and a gap of the leg. */
function stemCutAt(x: number): number {
  const leg = Array.from({ length: 201 }, (_, i) => legAt(i / 200));
  const isCut = (y: number) => leg.some(([lx, ly]) => Math.hypot(lx - x, ly - y) < WAVE_RADIUS + GAP);
  if (!isCut(STEM_BOTTOM)) return STEM_BOTTOM;
  let [clear, cut] = [HALF, STEM_BOTTOM];
  for (let i = 0; i < 30; i++) {
    const middle = (clear + cut) / 2;
    if (isCut(middle)) cut = middle;
    else clear = middle;
  }
  return clear;
}

export function logoTube(): LogoTube {
  const stemCut: LogoTube["stemCut"] = [
    [FRAME_WIDTH, stemCutAt(FRAME_WIDTH)],
    [0, stemCutAt(0)],
  ];
  const samples: TubeSample[] = [];
  const add = (point: Point, tangent: Point, radius: number, paint: LogoPaint) =>
    samples.push({ point, tangent, radius, color: paintAt(paint, point) });

  // Each piece starts where the last one ended, so it skips its own first point.
  const line = (from: Point, to: Point, radius: number, paint: LogoPaint) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP));
    for (let i = 1; i <= steps; i++) add(lerp(from, to, i / steps), direction(from, to), radius, paint);
  };
  const arc = (center: Point, r: number, from: number, to: number, radius: number, paint: LogoPaint) => {
    const steps = Math.max(1, Math.ceil((Math.abs(to - from) * r) / STEP));
    const turn = Math.sign(to - from);
    for (let i = 1; i <= steps; i++) {
      const angle = from + ((to - from) * i) / steps;
      const point: Point = [center[0] + r * Math.cos(angle), center[1] + r * Math.sin(angle)];
      add(point, [-Math.sin(angle) * turn, Math.cos(angle) * turn], radius, paint);
    }
  };
  const corner = (at: Point, from: Point, to: Point, radius: number, paint: LogoPaint) => {
    const start = Math.atan2(from[1], from[0]);
    const turn = Math.atan2(from[0] * to[1] - from[1] * to[0], from[0] * to[0] + from[1] * to[1]);
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / JOINT_STEP));
    for (let i = 1; i <= steps; i++) {
      const angle = start + (turn * i) / steps;
      add(at, [Math.cos(angle), Math.sin(angle)], radius, paint);
    }
  };

  const [topBar, upperBowl, lowerBowl, bottomBar] = FRAME_PIECES.map((piece) => piece.paint);
  const stemTop: Point = [HALF, Math.min(stemCut[0][1], stemCut[1][1])];
  const topLeft: Point = [HALF, HALF];
  const bottomLeft: Point = [HALF, 100 - HALF];
  const up: Point = [0, -1];

  add(stemTop, up, HALF, topBar);
  line(stemTop, topLeft, HALF, topBar);
  corner(topLeft, up, [1, 0], HALF, topBar);
  line(topLeft, [50, HALF], HALF, topBar);
  arc([50, 50], 50 - HALF, -Math.PI / 2, 0, HALF, upperBowl);
  arc([50, 50], 50 - HALF, 0, Math.PI / 2, HALF, lowerBowl);
  line([50, 100 - HALF], bottomLeft, HALF, bottomBar);
  corner(bottomLeft, [-1, 0], up, HALF, bottomBar);

  // A cubic never moves faster than three times its longest control edge per unit of t.
  const longestEdge = Math.max(...LEG.slice(1).map((point, i) => Math.hypot(point[0] - LEG[i][0], point[1] - LEG[i][1])));
  const legSteps = Math.ceil((3 * longestEdge) / STEP);
  for (let i = 1; i <= legSteps; i++) {
    const t = i / legSteps;
    const progress = Math.min(t / LEG_TAPER, 1);
    const narrowed = progress * progress * (3 - 2 * progress);
    add(legAt(t), legTangent(t), HALF - (HALF - WAVE_RADIUS) * narrowed, WAVE_PAINT);
  }

  const humpCenter: Point = [LEG[3][0], LEG[3][1] + HUMP_RADIUS];
  const humpEnd = Math.atan2(CHECK[0][1] - humpCenter[1], CHECK[0][0] - humpCenter[0]);
  arc(humpCenter, HUMP_RADIUS, -Math.PI / 2, humpEnd, WAVE_RADIUS, WAVE_PAINT);
  line(CHECK[0], CHECK[1], WAVE_RADIUS, WAVE_PAINT);
  corner(CHECK[1], direction(CHECK[0], CHECK[1]), direction(CHECK[1], CHECK[2]), WAVE_RADIUS, WAVE_PAINT);
  line(CHECK[1], CHECK[2], WAVE_RADIUS, WAVE_PAINT);

  return { samples, stemCut };
}
