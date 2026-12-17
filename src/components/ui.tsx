import { BookOpen, Cpu, Settings2, Terminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ThemeId } from '../vm/types';

export function VmMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <Cpu
      className={className}
      width={size}
      height={size}
      strokeWidth={1.9}
      aria-hidden="true"
      focusable="false"
    />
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
      <Icon strokeWidth={1.9} />
    </span>
  );
}

export const THEMES: Array<{ id: ThemeId; name: string; note: string }> = [
  { id: 'cobalt', name: 'Cobalt Dusk', note: 'Deep navy with a cobalt glow' },
  { id: 'ember', name: 'Ember Ridge', note: 'Warm amber on basalt' },
  { id: 'tidal', name: 'Tidal Glass', note: 'Quiet teal and seafoam' },
];
