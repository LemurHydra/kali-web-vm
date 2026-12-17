import { BookOpen, Settings2, Terminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ThemeId } from '../vm/types';

export function VmMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="1" y="1" width="22" height="22" rx="4.5" fill="currentColor" />
      <path
        d="M6.4 8.2 10.9 12l-4.5 3.8M12.9 15.8h4.7"
        fill="none"
        stroke="var(--mark-ink, #150c0f)"
        strokeWidth="2.1"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

export type AppId = 'terminal' | 'guide' | 'settings';

export interface AppMeta {
  name: string;
  short: string;
  role: string;
  icon: LucideIcon;
}

export const APPS: Record<AppId, AppMeta> = {
  terminal: {
    name: 'Terminal',
    short: 'Terminal',
    role: 'Real Debian bash shell',
    icon: Terminal,
  },
  guide: {
    name: 'VM Guide',
    short: 'Guide',
    role: 'Commands and limits of this VM',
    icon: BookOpen,
  },
  settings: {
    name: 'Settings',
    short: 'Settings',
    role: 'Theme, text size and disk reset',
    icon: Settings2,
  },
};

export const LAUNCHER_ORDER: AppId[] = ['terminal', 'guide', 'settings'];

export const DOCK_ORDER: AppId[] = ['terminal', 'guide', 'settings'];

export function AppTile({
  app,
  size = 'md',
}: {
  app: AppId;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const Icon = APPS[app].icon;
  return (
    <span className={`app-tile app-tile--${app} app-tile--${size}`} aria-hidden="true">
      <Icon strokeWidth={2} />
    </span>
  );
}

export const THEMES: Array<{ id: ThemeId; name: string; note: string }> = [
  { id: 'cobalt', name: 'Debian Rose', note: 'Ink black with vermilion' },
  { id: 'ember', name: 'Copper', note: 'Burnt umber with amber' },
  { id: 'tidal', name: 'Sea Glass', note: 'Deep teal with seafoam' },
];
