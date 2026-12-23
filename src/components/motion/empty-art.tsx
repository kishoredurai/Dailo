import { useId } from "react";

const delay = (seconds: number) => ({ "--delay": `${seconds}s` }) as React.CSSProperties;

/** A four-pointed sparkle centred on (cx, cy). */
const sparkle = (cx: number, cy: number, r: number) =>
  `M${cx} ${cy - r}Q${cx} ${cy} ${cx + r} ${cy}Q${cx} ${cy} ${cx} ${cy + r}Q${cx} ${cy} ${cx - r} ${cy}Q${cx} ${cy} ${cx} ${cy - r}Z`;

/** The shared canvas: the brand gradient, a breathing glow behind the drawing and a few twinkling sparkles. */
function ArtCanvas({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 120 100" aria-hidden className="h-24 w-28 overflow-visible">
      <defs>
        {/* User-space units, because a gradient sized to its shape doesn't paint on a straight line. */}
        <linearGradient id={`${id}-brand`} gradientUnits="userSpaceOnUse" x1="20" y1="10" x2="100" y2="90">
          <stop offset="0" style={{ stopColor: "var(--wordmark-from)" }} />
          <stop offset="0.5" style={{ stopColor: "var(--wordmark-via)" }} />
          <stop offset="1" style={{ stopColor: "var(--wordmark-to)" }} />
        </linearGradient>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" style={{ stopColor: "var(--primary)", stopOpacity: 0.3 }} />
          <stop offset="1" style={{ stopColor: "var(--primary)", stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      <circle
        cx="60"
        cy="52"
        r="50"
        fill={`url(#${id}-glow)`}
        className="origin-center [transform-box:fill-box] motion-safe:animate-logo-glow"
      />
      {children}
      <path d={sparkle(12, 30, 5)} className="animate-twinkle fill-logo-cyan" style={delay(0.9)} />
      <path d={sparkle(108, 20, 4)} className="animate-twinkle fill-primary" style={delay(1.7)} />
      <path d={sparkle(14, 82, 3)} className="animate-twinkle fill-logo-teal" style={delay(2.4)} />
    </svg>
  );
}

/** A page writing itself, with a pencil hovering over it: for a day with nothing logged. */
export function JournalArt() {
  const id = useId();
  const brand = `url(#${id}-brand)`;
  return (
    <ArtCanvas id={id}>
      <rect
        x="28"
        y="14"
        width="60"
        height="74"
        rx="10"
        strokeWidth="1.5"
        className="animate-art-pop fill-card stroke-foreground/15"
      />
      <circle cx="40" cy="29" r="3.5" fill={brand} className="animate-art-pop" style={delay(0.2)} />
      <path
        d="M49 29h22"
        pathLength={1}
        strokeWidth="3"
        strokeLinecap="round"
        className="animate-art-draw stroke-muted-foreground/40"
        style={delay(0.25)}
      />
      {(
        [
          ["M40 46h36", 0.35],
          ["M40 57h30", 0.5],
          ["M40 68h20", 0.65],
        ] as const
      ).map(([d, start]) => (
        <path
          key={d}
          d={d}
          pathLength={1}
          stroke={brand}
          strokeWidth="3.5"
          strokeLinecap="round"
          className="animate-art-draw"
          style={delay(start)}
        />
      ))}
      <g className="animate-art-pop" style={delay(0.95)}>
        <circle cx="86" cy="76" r="11" fill={brand} />
        <path
          d="m81 76 3.5 3.5 6.5-7"
          pathLength={1}
          fill="none"
          stroke="white"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-art-draw"
          style={delay(1.15)}
        />
      </g>
      <g className="motion-safe:animate-float">
        <g transform="translate(98 28) rotate(40)">
          <rect x="-4" y="-18" width="8" height="22" rx="1.5" fill={brand} />
          <rect x="-4" y="-22" width="8" height="5" rx="1.5" className="fill-muted-foreground/60" />
          <path d="M-4 4 0 11l4-7Z" className="fill-foreground/70" />
        </g>
      </g>
    </ArtCanvas>
  );
}

const BARS = [
  { x: 30, height: 18 },
  { x: 43, height: 30 },
  { x: 56, height: 22 },
  { x: 69, height: 40 },
  { x: 82, height: 30 },
];

/** A chart that grows its bars and draws its trend: for a week with nothing logged. */
export function ChartArt() {
  const id = useId();
  const brand = `url(#${id}-brand)`;
  return (
    <ArtCanvas id={id}>
      <rect
        x="18"
        y="16"
        width="84"
        height="70"
        rx="10"
        strokeWidth="1.5"
        className="animate-art-pop fill-card stroke-foreground/15"
      />
      <path d="M28 76h64" strokeWidth="1.5" strokeLinecap="round" className="stroke-foreground/15" />
      {BARS.map((bar, index) => (
        <rect
          key={bar.x}
          x={bar.x}
          y={76 - bar.height}
          width="8"
          height={bar.height}
          rx="2.5"
          fill={brand}
          className="animate-art-grow"
          style={delay(0.15 + index * 0.08)}
        />
      ))}
      <path
        d="M34 50 47 38l13 8 13-18 13 10"
        pathLength={1}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="animate-art-draw stroke-foreground/70"
        style={delay(0.7)}
      />
      <circle cx="73" cy="28" r="4" strokeWidth="2" className="animate-art-pop fill-card stroke-primary" style={delay(1.2)} />
    </ArtCanvas>
  );
}

/** Folders with a page rising out and a plus floating beside them: for someone without projects. */
export function FoldersArt() {
  const id = useId();
  const brand = `url(#${id}-brand)`;
  return (
    <ArtCanvas id={id}>
      <g transform="translate(30 20)">
        <path
          d="M4 0h14l5 6h33a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4Z"
          strokeWidth="1.5"
          className="animate-art-pop fill-muted stroke-foreground/15"
        />
      </g>
      <g className="animate-art-grow" style={delay(0.25)}>
        <rect x="40" y="28" width="40" height="30" rx="3" strokeWidth="1.5" className="fill-card stroke-foreground/15" />
        <path d="M47 37h24M47 45h15" strokeWidth="2.5" strokeLinecap="round" className="stroke-muted-foreground/40" />
      </g>
      <rect x="26" y="44" width="68" height="40" rx="6" fill={brand} className="animate-art-pop" style={delay(0.4)} />
      <path
        d="M36 56h18"
        pathLength={1}
        strokeWidth="3"
        strokeLinecap="round"
        className="animate-art-draw stroke-white/70"
        style={delay(0.75)}
      />
      <g className="motion-safe:animate-float">
        <g className="animate-art-pop" style={delay(0.9)}>
          <circle cx="96" cy="80" r="11" strokeWidth="2" stroke={brand} className="fill-card" />
          <path d="M96 75v10m-5-5h10" strokeWidth="2.5" strokeLinecap="round" stroke={brand} />
        </g>
      </g>
    </ArtCanvas>
  );
}
