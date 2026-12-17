import { useState } from 'react';
import { Check, Info, RotateCcw } from 'lucide-react';
import type { Settings, TerminalSize, ThemeId } from '../../vm/types';
import { THEMES } from '../ui';

interface SettingsAppProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onRestore: () => void;
}

const SIZES: Array<{ id: TerminalSize; label: string }> = [
  { id: 'sm', label: 'Small' },
  { id: 'md', label: 'Medium' },
  { id: 'lg', label: 'Large' },
];

export function SettingsApp({ settings, onChange, onRestore }: SettingsAppProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="settings">
      <section className="settings-section">
        <div className="settings-section-head">
          <h3>Wallpaper and accent</h3>
          <p>Pick the light you want to work under.</p>
        </div>
        <div className="theme-grid" role="group" aria-label="Theme">
          {THEMES.map((theme) => {
            const selected = settings.theme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                className={`theme-card ${selected ? 'is-selected' : ''}`}
                onClick={() => onChange({ theme: theme.id as ThemeId })}
                aria-pressed={selected}
              >
                <span className={`theme-swatch theme-swatch--${theme.id}`} aria-hidden="true">
                  <span className="theme-swatch-ridge" />
                  {selected ? (
                    <span className="theme-swatch-check">
                      <Check size={13} strokeWidth={2.8} />
                    </span>
                  ) : null}
                </span>
                <span className="theme-name">{theme.name}</span>
                <span className="theme-note">{theme.note}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-head">
          <h3>Terminal text size</h3>
          <p>Make the shell easier to read.</p>
        </div>
        <div className="segmented" role="group" aria-label="Terminal text size">
          {SIZES.map((size) => (
            <button
              key={size.id}
              type="button"
              className={settings.terminalSize === size.id ? 'is-selected' : ''}
              onClick={() => onChange({ terminalSize: size.id })}
              aria-pressed={settings.terminalSize === size.id}
            >
              {size.label}
            </button>
          ))}
        </div>
        <div className={`settings-premium term-preview term-preview--${settings.terminalSize}`}>
          <span className="term-preview-prompt">user@debian:~$</span> uname -a
        </div>
      </section>

      <section className="settings-section settings-section--danger">
        <div className="settings-section-head">
          <h3>Restore snapshot</h3>
          <p>
            Erases the Debian disk stored in this browser and restarts the page with a clean
            guest. Files you created in the VM are deleted.
          </p>
        </div>
        {confirming ? (
          <div className="settings-confirm">
            <span>Erase the VM disk, then reload a clean Debian guest?</span>
            <div className="settings-confirm-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn--danger" onClick={onRestore}>
                Erase and restart
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn--danger-outline"
            onClick={() => setConfirming(true)}
          >
            <RotateCcw size={14} strokeWidth={2} />
            <span>Restore snapshot</span>
          </button>
        )}
      </section>

      <footer className="settings-foot">
        <Info size={14} strokeWidth={2} />
        <span>
          Linux Web VM 2.0 · Debian GNU/Linux 12 (bookworm) · i386 · CheerpX 1.5.4 · disk in
          browser storage
        </span>
      </footer>
    </div>
  );
}
