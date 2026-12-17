import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryFull,
  Check,
  ChevronDown,
  Info,
  Lock,
  Power,
  RotateCcw,
  User,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { LabGuide } from './components/apps/LabGuide';
import { SettingsApp } from './components/apps/Settings';
import { Terminal } from './components/apps/Terminal';
import { LauncherMenu } from './components/LauncherMenu';
import { BootScreen, LockScreen, PowerOffScreen } from './components/screens';
import { APPS, AppTile, THEMES, VmMark } from './components/ui';
import type { AppId } from './components/ui';
import { Wallpaper } from './components/Wallpaper';
import { Window } from './components/Window';
import type { WinBounds, WindowState } from './components/Window';
import { resetVM } from './vm/realvm';
import type { Settings, ThemeId } from './vm/types';

type Phase = 'boot' | 'desktop' | 'locked' | 'off';

const STORAGE_KEY = 'linux-web-vm-settings-v1';
const TOPBAR_HEIGHT = 38;
const COMPACT_QUERY = '(max-width: 820px)';
const DEFAULT_SETTINGS: Settings = { theme: 'cobalt', terminalSize: 'md' };

const APP_SIZES: Record<AppId, { w: number; h: number }> = {
  terminal: { w: 900, h: 610 },
  guide: { w: 760, h: 650 },
  settings: { w: 670, h: 570 },
};

function defaultSettings(): Settings {
  return { ...DEFAULT_SETTINGS };
}

function loadSettings(): Settings {
  if (typeof window === 'undefined') return defaultSettings();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSettings();
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const rawTheme = parsed.theme;
    const rawSize = parsed.terminalSize;
    return {
      theme: THEMES.some((theme) => theme.id === rawTheme)
        ? (rawTheme as ThemeId)
        : DEFAULT_SETTINGS.theme,
      terminalSize: rawSize === 'sm' || rawSize === 'lg' ? rawSize : 'md',
    };
  } catch {
    return defaultSettings();
  }
}

function titleFor(app: AppId): string {
  switch (app) {
    case 'terminal':
      return 'user@debian: ~';
    case 'guide':
      return 'VM Guide — Debian 12';
    case 'settings':
      return 'Settings';
  }
}

function makeBounds(app: AppId, openCount: number): WinBounds {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const dh = vh - TOPBAR_HEIGHT;
  const compact = window.matchMedia(COMPACT_QUERY).matches;
  const base = APP_SIZES[app];
  const w = Math.round(Math.min(base.w, Math.max(340, vw * 0.72)));
  const h = Math.round(Math.min(base.h, Math.max(320, dh - 130)));
  if (compact) {
    return { x: 8, y: 8, w: Math.max(280, vw - 16), h: Math.max(260, dh - 90) };
  }
  const dx = vw * 0.035;
  let x: number;
  let y: number;
  if (app === 'terminal') {
    x = (vw - w) / 2 - dx;
    y = (dh - h) / 2 - 22;
  } else {
    const step = (openCount % 5) * 28;
    x = (vw - w) / 2 + step - 28;
    y = (dh - h) / 2 + (openCount % 3) * 20 - 12;
  }
  const maxX = Math.max(12, vw - w - 12);
  const maxY = Math.max(10, dh - h - 88);
  return {
    x: Math.round(Math.min(maxX, Math.max(12, x))),
    y: Math.round(Math.min(maxY, Math.max(10, y))),
    w,
    h,
  };
}

export function App() {
  const initialRef = useRef<Settings | null>(null);
  if (initialRef.current === null) initialRef.current = loadSettings();

  const [settings, setSettings] = useState<Settings>(initialRef.current);
  const [phase, setPhase] = useState<Phase>('boot');
  const [windows, setWindows] = useState<WindowState[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [appMenuOpen, setAppMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    kind: 'success' | 'info';
  } | null>(null);
  const [isCompact, setIsCompact] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(COMPACT_QUERY).matches,
  );
  const [clock, setClock] = useState(() => new Date());

  const desktopRef = useRef<HTMLDivElement | null>(null);
  const zRef = useRef(10);
  const activeIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);

  const visibleWindows = windows.filter((w) => !w.minimized);
  const activeWin =
    visibleWindows.find((w) => w.id === activeId) ??
    [...visibleWindows].sort((a, b) => b.z - a.z)[0] ??
    null;
  const activeWinRef = useRef<WindowState | null>(null);
  activeWinRef.current = activeWin;
  const windowsRef = useRef<WindowState[]>(windows);
  windowsRef.current = windows;
  activeIdRef.current = activeId ?? activeWin?.id ?? null;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Private mode or a full disk: the desktop still works for this session.
    }
  }, [settings]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia(COMPACT_QUERY);
    const onChange = () => setIsCompact(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!appMenuOpen && !userMenuOpen && !aboutOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAppMenuOpen(false);
        setUserMenuOpen(false);
        setAboutOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [appMenuOpen, userMenuOpen, aboutOpen]);

  const showToast = useCallback((text: string, kind: 'success' | 'info' = 'info') => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, text, kind });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const copyText = useCallback(
    async (text: string) => {
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        ok = false;
      }
      if (!ok) {
        try {
          const area = document.createElement('textarea');
          area.value = text;
          area.style.position = 'fixed';
          area.style.opacity = '0';
          document.body.appendChild(area);
          area.select();
          ok = document.execCommand('copy');
          document.body.removeChild(area);
        } catch {
          ok = false;
        }
      }
      if (ok) showToast('Copied to clipboard', 'success');
      else showToast('Could not copy. Select the text and copy it manually.', 'info');
    },
    [showToast],
  );

  const handleSettingsChange = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const focusWindow = useCallback((id: string) => {
    setActiveId(id);
    if (activeIdRef.current === id) return;
    activeIdRef.current = id;
    setWindows((prev) => {
      const target = prev.find((w) => w.id === id);
      if (!target) return prev;
      const topZ = Math.max(...prev.map((w) => w.z));
      if (target.z >= topZ) return prev;
      const z = ++zRef.current;
      return prev.map((w) => (w.id === id ? { ...w, z } : w));
    });
  }, []);

  const closeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.filter((w) => w.id !== id));
    if (activeIdRef.current === id) {
      activeIdRef.current = null;
      setActiveId(null);
    }
  }, []);

  const minimizeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, minimized: true } : w)));
    if (activeIdRef.current === id) {
      activeIdRef.current = null;
      setActiveId(null);
    }
  }, []);

  const toggleMaximize = useCallback((id: string) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, maximized: !w.maximized } : w)),
    );
  }, []);

  const moveWindow = useCallback((id: string, x: number, y: number) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, x, y } : w)));
  }, []);

  const closeMenus = useCallback(() => {
    setAppMenuOpen(false);
    setUserMenuOpen(false);
  }, []);

  const openApp = useCallback((app: AppId) => {
    setAppMenuOpen(false);
    setUserMenuOpen(false);
    setAboutOpen(false);
    const prev = windowsRef.current;
    const existing = prev.find((w) => w.app === app);
    const z = ++zRef.current;
    let targetId: string;
    let next: WindowState[];
    if (existing) {
      targetId = existing.id;
      next = prev.map((w) =>
        w.id === existing.id ? { ...w, z, minimized: false } : w,
      );
    } else {
      const bounds = makeBounds(app, prev.length);
      targetId = `${app}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const win: WindowState = {
        id: targetId,
        app,
        title: titleFor(app),
        ...bounds,
        z,
        minimized: false,
        maximized: false,
      };
      next = [...prev, win];
    }
    windowsRef.current = next;
    activeIdRef.current = targetId;
    setWindows(next);
    setActiveId(targetId);
  }, []);

  const handleDockClick = useCallback(
    (app: AppId) => {
      const win = windowsRef.current.find((w) => w.app === app);
      if (win && activeWinRef.current?.id === win.id) minimizeWindow(win.id);
      else openApp(app);
    },
    [minimizeWindow, openApp],
  );

  const handleBootDone = useCallback(() => {
    const z = ++zRef.current;
    const bounds = makeBounds('terminal', 0);
    const win: WindowState = {
      id: `terminal-${Date.now()}`,
      app: 'terminal',
      title: titleFor('terminal'),
      ...bounds,
      z,
      minimized: false,
      maximized: false,
    };
    windowsRef.current = [win];
    activeIdRef.current = win.id;
    setWindows([win]);
    setActiveId(win.id);
    setPhase('desktop');
  }, []);

  const handleRestore = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    void resetVM().catch(() => {
      // The VM module reloads the page; if reset fails, retry from Settings.
      setSettings(defaultSettings());
    });
  }, []);

  const resetDesktopForReboot = useCallback(() => {
    setAppMenuOpen(false);
    setUserMenuOpen(false);
    setAboutOpen(false);
    setToast(null);
    windowsRef.current = [];
    activeIdRef.current = null;
    setWindows([]);
    setActiveId(null);
  }, []);

  const handleRestart = useCallback(() => {
    resetDesktopForReboot();
    setPhase('boot');
  }, [resetDesktopForReboot]);

  const handlePowerOff = useCallback(() => {
    resetDesktopForReboot();
    setPhase('off');
  }, [resetDesktopForReboot]);

  const handleLock = useCallback(() => {
    setAppMenuOpen(false);
    setUserMenuOpen(false);
    setAboutOpen(false);
    setPhase('locked');
  }, []);

  const handleUnlock = useCallback(() => setPhase('desktop'), []);

  const timeStr = clock.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  const dateStr = clock.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

  const dockApps = useMemo(() => {
    const list: AppId[] = ['terminal', 'guide'];
    list.push('settings');
    return list;
  }, []);

  const renderApp = (win: WindowState) => {
    switch (win.app) {
      case 'terminal':
        return <Terminal active={phase === 'desktop' && activeWin?.id === win.id} size={settings.terminalSize} />;
      case 'guide':
        return <LabGuide onCopy={copyText} />;
      case 'settings':
        return (
          <SettingsApp
            settings={settings}
            onChange={handleSettingsChange}
            onRestore={handleRestore}
          />
        );
    }
  };

  const desktopIcons = (
    <div className="desk-icons" aria-label="Desktop shortcuts">
      <button
        type="button"
        className="desk-icon"
        onClick={() => openApp('guide')}
        title="Open VM Guide"
      >
        <AppTile app="guide" size="md" />
        <span className="desk-label">VM Guide</span>
      </button>
    </div>
  );

  const body =
    phase === 'boot' ? (
      <BootScreen onDone={handleBootDone} />
    ) : phase === 'off' ? (
      <PowerOffScreen onPowerOn={() => setPhase('boot')} />
    ) : (
      <div className="shell">
        <Wallpaper theme={settings.theme} />

        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className={`tb-apps ${appMenuOpen ? 'is-open' : ''}`}
              onClick={() => {
                setAppMenuOpen((v) => !v);
                setUserMenuOpen(false);
              }}
              aria-haspopup="menu"
              aria-expanded={appMenuOpen}
            >
              <VmMark size={17} className="tb-mark" />
              <span>Applications</span>
            </button>
            <div className="tb-quick" aria-label="Quick launch">
              {(['terminal', 'guide'] as AppId[]).map((app) => (
                <button
                  key={app}
                  type="button"
                  className="tb-quick-btn"
                  onClick={() => openApp(app)}
                  aria-label={`Open ${APPS[app].name}`}
                  title={APPS[app].name}
                >
                  <AppTile app={app} size="xs" />
                </button>
              ))}
            </div>
          </div>

          <div className="tb-tasks" role="group" aria-label="Open windows">
            {windows.map((win) => {
              const isActive = phase === 'desktop' && activeWin?.id === win.id;
              return (
                <button
                  key={win.id}
                  type="button"
                  className={`tb-task ${isActive ? 'is-active' : ''} ${
                    win.minimized ? 'is-min' : ''
                  }`}
                  onClick={() => {
                    if (win.minimized) openApp(win.app);
                    else if (isActive) minimizeWindow(win.id);
                    else focusWindow(win.id);
                  }}
                  title={win.title}
                >
                  <AppTile app={win.app} size="xs" />
                  <span>{win.title}</span>
                </button>
              );
            })}
          </div>

          <div className="topbar-right">
            <div className="tb-status" aria-hidden="true">
              <Wifi size={15} strokeWidth={2} />
              <Volume2 size={15} strokeWidth={2} />
              <BatteryFull size={16} strokeWidth={2} />
            </div>
            <div className="tb-clock" aria-label={`${timeStr}, ${dateStr}`}>
              <span className="tb-time">{timeStr}</span>
              <span className="tb-date">{dateStr}</span>
            </div>
            <button
              type="button"
              className={`tb-user ${userMenuOpen ? 'is-open' : ''}`}
              onClick={() => {
                setUserMenuOpen((v) => !v);
                setAppMenuOpen(false);
              }}
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              aria-label="Session menu"
              title="Session menu"
            >
              <span className="tb-avatar" aria-hidden="true">
                <User size={13} strokeWidth={2.3} />
              </span>
              <ChevronDown size={13} strokeWidth={2.2} />
            </button>
          </div>
        </header>

        {appMenuOpen && phase === 'desktop' ? (
          <>
            <div className="menu-scrim" onPointerDown={closeMenus} />
            <div className="menu-wrap menu-wrap--left">
              <LauncherMenu
                onLaunch={(app) => openApp(app)}
                onAbout={() => {
                  setAppMenuOpen(false);
                  setAboutOpen(true);
                }}
              />
            </div>
          </>
        ) : null}

        {userMenuOpen && phase === 'desktop' ? (
          <>
            <div className="menu-scrim" onPointerDown={closeMenus} />
            <div className="menu-wrap menu-wrap--right">
              <div className="menu-panel user-menu" role="menu" aria-label="Session">
                <div className="user-menu-head">
                  <span className="tb-avatar tb-avatar--lg" aria-hidden="true">
                    <User size={15} strokeWidth={2.3} />
                  </span>
                  <div>
                    <strong>user</strong>
                    <span>Debian 12 guest</span>
                  </div>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setAboutOpen(true);
                  }}
                >
                  <Info size={15} strokeWidth={2} />
                  <span>About this VM</span>
                </button>
                <button type="button" role="menuitem" onClick={handleLock}>
                  <Lock size={15} strokeWidth={2} />
                  <span>Lock session</span>
                </button>
                <button type="button" role="menuitem" onClick={handleRestart}>
                  <RotateCcw size={15} strokeWidth={2} />
                  <span>Restart VM</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={handlePowerOff}
                >
                  <Power size={15} strokeWidth={2} />
                  <span>Shut down</span>
                </button>
              </div>
            </div>
          </>
        ) : null}

        <div className="desktop" ref={desktopRef}>
          {phase === 'desktop' ? desktopIcons : null}

          {windows.map((win) => (
            <Window
              key={win.id}
              win={win}
              active={phase === 'desktop' && activeWin?.id === win.id}
              compact={isCompact}
              desktopRef={desktopRef}
              onFocus={focusWindow}
              onClose={closeWindow}
              onMinimize={minimizeWindow}
              onMaximize={toggleMaximize}
              onMove={moveWindow}
            >
              {renderApp(win)}
            </Window>
          ))}

          {phase === 'desktop' ? (
            <div className="desk-badge" aria-hidden="true">
              <VmMark size={13} />
              <span>Debian 12 · i386 · offline sandbox</span>
            </div>
          ) : null}
        </div>

        {phase === 'desktop' ? (
          <nav className="dock" aria-label="Dock">
            {dockApps.map((app) => {
              const win = windows.find((w) => w.app === app);
              const isActive = !!win && !win.minimized && activeWin?.id === win.id;
              return (
                <button
                  key={app}
                  type="button"
                  className={`dock-item ${isActive ? 'is-active' : ''} ${
                    win ? 'is-open' : ''
                  } ${win?.minimized ? 'is-minimized' : ''}`}
                  onClick={() => handleDockClick(app)}
                  aria-label={`${isActive ? 'Minimize' : 'Open'} ${APPS[app].name}`}
                  aria-pressed={isActive}
                  title={APPS[app].name}
                >
                  <AppTile app={app} size="md" />
                  <span className="dock-tip">{APPS[app].name}</span>
                  <span className="dock-dot" aria-hidden="true" />
                </button>
              );
            })}
          </nav>
        ) : null}

        {phase === 'desktop' && toast ? (
          <div className={`toast toast--${toast.kind}`} role="status" key={toast.id}>
            <span className="toast-icon" aria-hidden="true">
              {toast.kind === 'success' ? (
                <Check size={14} strokeWidth={2.8} />
              ) : (
                <Info size={14} strokeWidth={2.4} />
              )}
            </span>
            <span>{toast.text}</span>
          </div>
        ) : null}

        {phase === 'locked' ? <LockScreen onUnlock={handleUnlock} /> : null}

        {aboutOpen && phase === 'desktop' ? (
          <div
            className="modal-layer"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setAboutOpen(false);
            }}
          >
            <div className="about" role="dialog" aria-modal="true" aria-label="About this VM">
              <div className="about-head">
                <AppTile app="terminal" size="md" />
                <div className="about-title">
                  <h2>Linux Web VM</h2>
                  <p>Version 2.0 · real Debian guest</p>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setAboutOpen(false)}
                  aria-label="Close about window"
                >
                  <X size={16} strokeWidth={2.2} />
                </button>
              </div>
              <dl className="about-specs">
                <div>
                  <dt>Guest OS</dt>
                  <dd>Debian GNU/Linux 12 (bookworm) · i386 userland</dd>
                </div>
                <div>
                  <dt>Engine</dt>
                  <dd>CheerpX 1.5.4 · x86 to WebAssembly in this tab</dd>
                </div>
                <div>
                  <dt>Kernel</dt>
                  <dd>4.15.0-54-cheerpx (emulated Linux kernel)</dd>
                </div>
                <div>
                  <dt>Disk</dt>
                  <dd>Overlay saved in browser storage (IndexedDB)</dd>
                </div>
                <div>
                  <dt>Network</dt>
                  <dd>None attached · offline sandbox</dd>
                </div>
              </dl>
              <p className="about-note">
                <strong>This is a real Linux machine, not Kali.</strong> Real bash,
                coreutils, Python 3, gcc, git and vim run here on an emulated 32-bit x86
                Linux kernel. It uses Debian, the distribution Kali is based on. There is no
                network card, so internet installs and scans of other hosts do not work.
              </p>
              <div className="about-actions">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => setAboutOpen(false)}
                  autoFocus
                >
                  Back to desktop
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );

  return (
    <div className="vm" data-theme={settings.theme}>
      {body}
    </div>
  );
}
