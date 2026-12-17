import type { ThemeId } from '../vm/types';

const PALETTES: Record<
  ThemeId,
  { base: string; mid: string; accent: string; accent2: string; paper: string }
> = {
  cobalt: {
    base: '#120b0d',
    mid: '#32101b',
    accent: '#ef3b5c',
    accent2: '#ff9a7f',
    paper: '#f4ebdd',
  },
  ember: {
    base: '#130d08',
    mid: '#321a0d',
    accent: '#f2a04b',
    accent2: '#ffd28a',
    paper: '#f7eddd',
  },
  tidal: {
    base: '#071211',
    mid: '#0d2d28',
    accent: '#5bd8b8',
    accent2: '#b6f4dc',
    paper: '#eef6ee',
  },
};

interface SpiralSegment {
  d: string;
  opacity: number;
  width: number;
}

// A logarithmic spiral, built from short segments so the stroke can taper
// and fade from the dense core to the thin outer sweep.
function buildSpiral(): SpiralSegment[] {
  const turns = 4.1;
  const steps = 132;
  const growth = 0.132;
  const start = 18;
  const maxTheta = turns * Math.PI * 2;
  const segments: SpiralSegment[] = [];
  let prev = { x: start, y: 0 };
  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) * maxTheta;
    const r = start * Math.exp(growth * t);
    const point = { x: Math.cos(t) * r, y: Math.sin(t) * r };
    const k = i / steps;
    segments.push({
      d: `M ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} L ${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
      opacity: Number((0.94 - 0.76 * k).toFixed(3)),
      width: Number((11.5 * Math.pow(1 - k, 1.35) + 1.3).toFixed(2)),
    });
    prev = point;
  }
  return segments;
}

const SPIRAL = buildSpiral();

/** Decorative Debian-style shell spiral used behind the boot and power-off screens. */
export function ShellArt({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="-620 -620 1240 1240"
      aria-hidden="true"
      focusable="false"
    >
      <g transform="rotate(-24)" fill="none" stroke="currentColor" strokeLinecap="round">
        {SPIRAL.map((segment, index) => (
          <path
            key={index}
            d={segment.d}
            strokeWidth={segment.width}
            opacity={segment.opacity}
          />
        ))}
      </g>
    </svg>
  );
}

export function Wallpaper({ theme }: { theme: ThemeId }) {
  const p = PALETTES[theme];
  return (
    <div className={`wallpaper wallpaper--${theme}`} aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="wp-base" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p.base} />
            <stop offset="58%" stopColor={p.mid} />
            <stop offset="100%" stopColor={p.base} />
          </linearGradient>
          <radialGradient id="wp-glow" cx="82%" cy="14%" r="66%">
            <stop offset="0%" stopColor={p.accent} stopOpacity="0.34" />
            <stop offset="45%" stopColor={p.accent} stopOpacity="0.08" />
            <stop offset="100%" stopColor={p.accent} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="wp-glow-low" cx="6%" cy="100%" r="55%">
            <stop offset="0%" stopColor={p.accent2} stopOpacity="0.14" />
            <stop offset="100%" stopColor={p.accent2} stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1600" height="900" fill="url(#wp-base)" />
        <rect width="1600" height="900" fill="url(#wp-glow)" />
        <rect width="1600" height="900" fill="url(#wp-glow-low)" />

        <g
          transform="translate(1236 318) rotate(-24)"
          fill="none"
          stroke={p.accent}
          strokeLinecap="round"
        >
          {SPIRAL.map((segment, index) => (
            <path
              key={index}
              d={segment.d}
              strokeWidth={segment.width}
              opacity={segment.opacity}
            />
          ))}
        </g>
        <g
          transform="translate(1236 318) rotate(-24) scale(1.17)"
          fill="none"
          stroke={p.accent2}
          strokeLinecap="round"
          opacity="0.3"
        >
          {SPIRAL.map((segment, index) => (
            <path
              key={index}
              d={segment.d}
              strokeWidth={segment.width * 0.42}
              opacity={segment.opacity}
            />
          ))}
        </g>

        <text
          x="104"
          y="194"
          fontFamily="'Archivo Variable', Archivo, sans-serif"
          fontWeight="800"
          fontSize="158"
          letterSpacing="-7"
          fill="none"
          stroke={p.paper}
          strokeOpacity="0.16"
          strokeWidth="1.5"
          style={{ fontStretch: '112%' }}
        >
          12
        </text>
      </svg>
      <div className="wallpaper-vignette" />
    </div>
  );
}
