/**
 * The Dailo mark: a "D" whose stem rises into a wave that ends in a check mark. Shared by
 * <LogoMark /> and scripts/generate-icons.mjs, which imports this file directly with Node's
 * type stripping, so it can't import anything. Coordinates are in a 100 × 100 box the mark fills,
 * and the colors were sampled from the original artwork.
 */

export const LOGO_VIEWBOX = "0 0 100 100";

/** Offset, color and an optional opacity. */
type Stop = readonly [offset: number, color: string, opacity?: number];

export type LogoPaint = {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly stops: readonly Stop[];
};

/** The D's centerline in one piece: up the stem, along the top, around the bowl and back to the corner. */
export const FRAME_PATH = "M7.75 58V7.75H50a42.25 42.25 0 0 1 0 84.5H0";
export const FRAME_WIDTH = 15.5;

/**
 * The same centerline in four pieces, each with its own gradient: blue along the top, cyan down
 * the bowl, teal into the bottom and back to blue. Each piece runs half a unit into the next, which
 * paints over it, so no hairline shows between them.
 */
export const FRAME_PIECES: readonly { readonly d: string; readonly paint: LogoPaint }[] = [
  {
    d: "M7.75 58V7.75H50.5",
    paint: { from: [4, 0], to: [52, 0], stops: [[0, "#2241ad"], [0.5, "#244dc1"], [1, "#2759d4"]] },
  },
  {
    d: "M50 7.75a42.25 42.25 0 0 1 42.25 42.25v.5",
    paint: {
      from: [50, 0],
      to: [100, 50],
      stops: [[0, "#2759d4"], [0.3, "#2a5fe0"], [0.44, "#1aaadc"], [0.6, "#13b6d0"], [1, "#15afc6"]],
    },
  },
  {
    d: "M92.25 50a42.25 42.25 0 0 1-42.25 42.25h-.5",
    paint: {
      from: [100, 50],
      to: [50, 100],
      stops: [[0, "#15afc6"], [0.25, "#13a7b4"], [0.5, "#14a0a0"], [0.75, "#149b93"], [1, "#149293"]],
    },
  },
  {
    d: "M50 92.25H0",
    paint: {
      from: [50, 0],
      to: [0, 0],
      stops: [[0, "#159097"], [0.24, "#17819c"], [0.48, "#1a73a4"], [0.6, "#1c6ba6"], [0.69, "#2152ae"]],
    },
  },
];

/** The top bar folding over the bowl: a blue crescent along the bowl's inner edge, inside `clip`. */
export const FOLD = {
  d: "M50 7.75a42.25 42.25 0 0 1 0 84.5",
  paint: { from: [50, 0], to: [60, 0], stops: [[0, "#2a64e8", 0], [1, "#2a64e8"]] } satisfies LogoPaint,
  clip: { cx: 62.6, cy: 39.8, r: 28.8 },
} as const;

export type Point = readonly [number, number];

/** The wave's leg: a cubic from the D's bottom left corner to the top of the hump. */
export const LEG: readonly [Point, Point, Point, Point] = [[7.75, 92.25], [7.75, 60.25], [22.5, 49], [31.5, 49]];

/** The hump turns clockwise on a circle of this radius, from the top of the leg to where the check begins. */
export const HUMP_RADIUS = 14.24;

/** Where the check begins, its corner and its tip. */
export const CHECK: readonly [Point, Point, Point] = [[41.57, 53.17], [48.8, 60.4], [67.6, 41.6]];

/** The wave's centerline: up from the D's corner, over the hump, down into the check and out. */
export const WAVE_PATH = `M${LEG[0]}C${LEG.slice(1).join(" ")}A${HUMP_RADIUS} ${HUMP_RADIUS} 0 0 1 ${CHECK[0].join(" ")}L${CHECK[1].join(" ")} ${CHECK[2].join(" ")}`;
export const WAVE_WIDTH = 13;
export const WAVE_PAINT: LogoPaint = {
  from: [8, 86],
  to: [71.5, 54.3],
  stops: [[0, "#2152ae"], [0.17, "#2250b1"], [0.25, "#2664da"], [0.4, "#2872df"], [0.53, "#247cdc"], [0.68, "#1c94d6"], [1, "#14b2d1"]],
};

/** How far up the leg, as a fraction of the cubic, it narrows from the D's width to the wave's. */
export const LEG_TAPER = 0.45;

/**
 * The outline of the leg's bottom, which is as wide as the D and narrows to the wave's width on
 * the way up. Filled under the wave's stroke, it adds the extra width.
 */
export const LEG_BASE_PATH = (() => {
  const steps = 16;
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (LEG_TAPER * i) / steps;
    const s = 1 - t;
    const weights = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    const slopes = [-3 * s * s, 3 * s * s - 6 * s * t, 6 * s * t - 3 * t * t, 3 * t * t];
    const [x, y] = [0, 1].map((axis) => LEG.reduce((sum, point, k) => sum + weights[k] * point[axis], 0));
    const [dx, dy] = [0, 1].map((axis) => LEG.reduce((sum, point, k) => sum + slopes[k] * point[axis], 0));
    const progress = i / steps;
    const narrowed = progress * progress * (3 - 2 * progress);
    const half = (FRAME_WIDTH - (FRAME_WIDTH - WAVE_WIDTH) * narrowed) / 2;
    const [nx, ny] = [-dy / Math.hypot(dx, dy), dx / Math.hypot(dx, dy)];
    left.push(`${(x - nx * half).toFixed(2)} ${(y - ny * half).toFixed(2)}`);
    right.unshift(`${(x + nx * half).toFixed(2)} ${(y + ny * half).toFixed(2)}`);
  }
  return `M${left.join("L")}L${right.join("L")}Z`;
})();

/**
 * The leg from where it passes the stem, a quarter of the way up, to the top of the hump. Stroked
 * GAP wider than the wave on each side, it cuts the bottom of the stem away from the wave.
 */
export const WAVE_CUT_PATH = "M10.2 72C14.77 55.33 24.75 49 31.5 49";
export const GAP = 7.5;

const gradient = (id: string, { from, to, stops }: LogoPaint) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}">${stops
    .map(
      ([offset, color, opacity]) =>
        `<stop offset="${offset}" stop-color="${color}"${opacity === undefined ? "" : ` stop-opacity="${opacity}"`}/>`,
    )
    .join("")}</linearGradient>`;

/**
 * The mark as SVG markup for files, with its ids prefixed by `id`. `flat` paints everything in one
 * color, for silhouettes such as the notification badge.
 */
export function logoSvgContent({ id = "dailo", flat }: { id?: string; flat?: string } = {}) {
  const defs = flat
    ? ""
    : [
        ...FRAME_PIECES.map((piece, i) => gradient(`${id}-frame-${i}`, piece.paint)),
        gradient(`${id}-fold`, FOLD.paint),
        `<clipPath id="${id}-fold-clip"><circle cx="${FOLD.clip.cx}" cy="${FOLD.clip.cy}" r="${FOLD.clip.r}"/></clipPath>`,
        gradient(`${id}-wave`, WAVE_PAINT),
      ].join("");
  const frame = flat
    ? `<path d="${FRAME_PATH}" stroke="${flat}"/>`
    : [
        ...FRAME_PIECES.map((piece, i) => `<path d="${piece.d}" stroke="url(#${id}-frame-${i})"/>`),
        `<path d="${FOLD.d}" stroke="url(#${id}-fold)" clip-path="url(#${id}-fold-clip)"/>`,
      ].join("");
  const wave = flat ?? `url(#${id}-wave)`;
  return `<defs>${defs}<mask id="${id}-cut" maskUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="120"><rect x="-10" y="-10" width="120" height="120" fill="#fff"/><path d="${WAVE_CUT_PATH}" fill="none" stroke="#000" stroke-width="${WAVE_WIDTH + 2 * GAP}"/></mask></defs><g mask="url(#${id}-cut)" fill="none" stroke-width="${FRAME_WIDTH}">${frame}</g><path d="${LEG_BASE_PATH}" fill="${wave}"/><path d="${WAVE_PATH}" fill="none" stroke="${wave}" stroke-width="${WAVE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
