import type { ThemeId } from '../vm/types';

const PALETTES: Record<
  ThemeId,
  { a: string; b: string; c: string; d: string; ridge: string; ghost: string; ink: string }
> = {
  cobalt: {
    a: '#040914',
    b: '#0a1a38',
    c: '#3f7cff',
    d: '#71dcff',
    ridge: '#6f9bff',
    ghost: '#a9c6ff',
    ink: '#e6efff',
  },
  ember: {
    a: '#0c0705',
    b: '#28130a',
    c: '#ff8a4c',
    d: '#ffd18a',
    ridge: '#ff9d63',
    ghost: '#ffcba4',
    ink: '#fff0e2',
  },
  tidal: {
    a: '#02100f',
    b: '#062a27',
    c: '#3dd9b5',
    d: '#9af7e3',
    ridge: '#5fe0c5',
    ghost: '#a9f5e7',
    ink: '#e2fbf5',
  },
};

const DOTS: Array<[number, number]> = [];
for (let row = 0; row < 19; row++) {
  for (let col = 0; col < 33; col++) {
    if ((row * 3 + col * 5) % 4 !== 0) DOTS.push([26 + col * 48, 26 + row * 48]);
  }
}

const RIDGES = Array.from({ length: 14 }, (_, index) => {
  const k = index - 5;
  return {
    key: index,
    d: `M -100 ${650 + k * 25} C 210 ${565 + k * 24}, 430 ${700 + k * 22}, 720 ${598 + k * 24} S 1170 ${525 + k * 25}, 1450 ${616 + k * 23} S 1700 ${570 + k * 22}, 1820 ${626 + k * 24}`,
    opacity: index === 5 ? 0.92 : Math.max(0.08, 0.46 - Math.abs(k) * 0.055),
    width: index === 5 ? 1.5 : 1,
  };
});

export function Wallpaper({ theme }: { theme: ThemeId }) {
  const p = PALETTES[theme];
  return (
    <div className={`wallpaper wallpaper--${theme}`} aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="wp-base" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p.a} />
            <stop offset="52%" stopColor={p.b} />
            <stop offset="100%" stopColor={p.a} />
          </linearGradient>
          <radialGradient id="wp-glow-a" cx="79%" cy="8%" r="72%">
            <stop offset="0%" stopColor={p.c} stopOpacity="0.46" />
            <stop offset="52%" stopColor={p.c} stopOpacity="0.1" />
            <stop offset="100%" stopColor={p.c} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="wp-glow-b" cx="4%" cy="100%" r="62%">
            <stop offset="0%" stopColor={p.d} stopOpacity="0.2" />
            <stop offset="100%" stopColor={p.d} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wp-ridge" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={p.ridge} stopOpacity="0.05" />
            <stop offset="38%" stopColor={p.ridge} stopOpacity="0.62" />
            <stop offset="100%" stopColor={p.ridge} stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="wp-dragon" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p.ghost} stopOpacity="0.34" />
            <stop offset="60%" stopColor={p.ghost} stopOpacity="0.1" />
            <stop offset="100%" stopColor={p.ghost} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        <rect width="1600" height="900" fill="url(#wp-base)" />
        <rect width="1600" height="900" fill="url(#wp-glow-a)" />
        <rect width="1600" height="900" fill="url(#wp-glow-b)" />

        <g fill={p.ink} opacity="0.2">
          {DOTS.map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="1.15" />
          ))}
        </g>

        <g
          transform="translate(1190 170)"
          fill="none"
          stroke="url(#wp-dragon)"
          strokeWidth="16"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="0" y="0" width="370" height="250" rx="26" />
          <path d="M58 78 L120 125 L58 172" />
          <path d="M152 172 H240" />
        </g>

        <g fill="none" stroke="url(#wp-ridge)">
          {RIDGES.map((ridge) => (
            <path
              key={ridge.key}
              d={ridge.d}
              strokeWidth={ridge.width}
              opacity={ridge.opacity}
            />
          ))}
        </g>

        <text
          x="34"
          y="874"
          fontFamily="'Space Grotesk', sans-serif"
          fontWeight="600"
          fontSize="196"
          letterSpacing="-10"
          fill="none"
          stroke={p.ghost}
          strokeOpacity="0.1"
          strokeWidth="1.4"
        >
          DEBIAN
        </text>
      </svg>
      <div className="wallpaper-vignette" />
    </div>
  );
}
