import { useState } from 'react';
import { Info, Search } from 'lucide-react';
import { APPS, AppTile, LAUNCHER_ORDER } from './ui';
import type { AppId } from './ui';

interface LauncherMenuProps {
  onLaunch: (app: AppId) => void;
  onAbout: () => void;
}

export function LauncherMenu({ onLaunch, onAbout }: LauncherMenuProps) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const apps = LAUNCHER_ORDER.filter((id) =>
    `${APPS[id].name} ${APPS[id].role}`.toLowerCase().includes(q),
  );

  return (
    <div className="menu-panel launcher" role="menu" aria-label="Applications">
      <label className="launcher-search">
        <Search size={15} strokeWidth={2} />
        <span className="sr-only">Search applications</span>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search applications"
          autoFocus
          spellCheck={false}
          autoComplete="off"
        />
      </label>

      <div className="launcher-grid">
        {apps.map((id) => {
          const meta = APPS[id];
          return (
            <button
              key={id}
              type="button"
              role="menuitem"
              className="launcher-item"
              onClick={() => onLaunch(id)}
            >
              <AppTile app={id} size="sm" />
              <span className="launcher-text">
                <span className="launcher-name">{meta.name}</span>
                <span className="launcher-role">{meta.role}</span>
              </span>
            </button>
          );
        })}
        {apps.length === 0 ? (
          <p className="launcher-empty">No applications match “{query}”.</p>
        ) : null}
      </div>

      <div className="launcher-foot">
        <span>Real Debian Linux runs locally in this tab.</span>
        <button type="button" role="menuitem" className="launcher-about" onClick={onAbout}>
          <Info size={14} strokeWidth={2} />
          <span>About this VM</span>
        </button>
      </div>
    </div>
  );
}
