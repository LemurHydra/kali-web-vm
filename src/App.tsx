import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryFull,
  Check,
  ChevronDown,
  FileText,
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
import { FileManager } from './components/apps/FileManager';
import { NetworkMonitor } from './components/apps/NetworkMonitor';
import { SettingsApp } from './components/apps/Settings';
import { Terminal } from './components/apps/Terminal';
import { TextEditor } from './components/apps/TextEditor';
import { LauncherMenu } from './components/LauncherMenu';
import { BootScreen, LockScreen, PowerOffScreen } from './components/screens';
import {
  APPS,
  AppTile,
  KaliMark,
  THEMES,
} from './components/ui';
import type { AppId } from './components/ui';
import { Wallpaper } from './components/Wallpaper';
import { Window } from './components/Window';
import type { WinBounds, WindowState } from './components/Window';
import {
  buildInitialFs,
  pathBase,
  saveFile,
} from './vm/filesystem';
import { MISSION_IDS, missionById } from './vm/lab';
import { initialPackets } from './vm/network';
import type {
  FsNode,
  MissionId,
  Packet,
  PacketSeed,
  Settings,
  ThemeId,
} from './vm/types';

type Phase = 'boot' | 'desktop' | 'locked' | 'off';

interface Persisted {
  fs: FsNode;
  cracked: boolean;
  missions: MissionId[];
  settings: Settings;
}

const STORAGE_KEY = 'kali-web-vm-v1';
const TOPBAR_HEIGHT = 38;
const COMPACT_QUERY = '(max-width: 820px)';
const DEFAULT_EDITOR_PATH = '/home/kali/notes.md';
const DEFAULT_SETTINGS: Settings = { theme: 'cobalt', terminalSize: 'md' };

const APP_SIZES: Record<AppId, { w: number; h: number }> = {
  terminal: { w: 860, h: 590 },
  files: { w: 800, h: 530 },
  guide: { w: 750, h: 650 },
  monitor: { w: 930, h: 560 },
  editor: { w: 760, h: 580 },
  settings: { w: 670, h: 570 },
};

function defaultPersisted(): Persisted {
  return {
    fs: buildInitialFs(),
    cracked: false,
    missions: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

function loadPersisted(): Persisted {
  if (typeof window === 'undefined') return defaultPersisted();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPersisted();
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    const fs =
      parsed.fs && typeof parsed.fs === 'object' && (parsed.fs as FsNode).type === 'dir'
        ? (parsed.fs as FsNode)
        : buildInitialFs();
    const cracked = Boolean(parsed.cracked);
    const missions = Array.isArray(parsed.missions)
      ? parsed.missions.filter((id): id is MissionId =>
          MISSION_IDS.includes(id as MissionId),
        )
      : [];
    const rawTheme = parsed.settings?.theme;
    const rawSize = parsed.settings?.terminalSize;
    const settings: Settings = {
      theme: THEMES.some((theme) => theme.id === rawTheme)
        ? (rawTheme as ThemeId)
        : DEFAULT_SETTINGS.theme,
      terminalSize: rawSize === 'sm' || rawSize === 'lg' ? rawSize : 'md',
    };
    return { fs, cracked, missions, settings };
  } catch {
    return defaultPersisted();
  }
}

function titleFor(app: AppId, payload?: { path?: string }): string {
  switch (app) {
    case 'terminal':
      return 'kali@kali: ~';
    case 'files':
      return 'Files — ~';
    case 'guide':
      return 'Lab Guide — LAB-07';
    case 'monitor':
      return 'Network Monitor — eth0';
    case 'editor':
      return `${pathBase(payload?.path ?? DEFAULT_EDITOR_PATH)} — Text Editor`;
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
  const initialRef = useRef<Persisted | null>(null);
  if (initialRef.current === null) initialRef.current = loadPersisted();
  const initial = initialRef.current;

  const [fs, setFs] = useState<FsNode>(initial.fs);
  const [cracked, setCracked] = useState(initial.cracked);
  const [missions, setMissions] = useState<MissionId[]>(initial.missions);
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [phase, setPhase] = useState<Phase>('boot');
  const [windows, setWindows] = useState<WindowState[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [packets, setPackets] = useState<Packet[]>(() => initialPackets());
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
  const missionsRef = useRef<MissionId[]>(initial.missions);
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

  // Persist the virtual disk and lab progress in this browser.
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ fs, cracked, missions, settings } satisfies Persisted),
      );
    } catch {
      // Private mode or a full disk: the VM still works for this session.
    }
  }, [fs, cracked, missions, settings]);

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

  const showToast = useCallback((text: string, kind: 'success' | 'info' = 'success') => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, text, kind });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  const handleToast = useCallback(
    (text: string, kind: 'success' | 'info' = 'info') => showToast(text, kind),
    [showToast],
  );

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
      if (ok) showToast('Copied to clipboard', 'info');
      else showToast('Could not copy. Select the text and copy it manually.', 'info');
    },
    [showToast],
  );

  const completeMissions = useCallback(
    (ids: MissionId[]) => {
      const fresh = ids.filter((id) => !missionsRef.current.includes(id));
      if (!fresh.length) return;
      missionsRef.current = [...missionsRef.current, ...fresh];
      setMissions(missionsRef.current);
      fresh.forEach((id) => showToast(`Objective complete — ${missionById(id).title}`));
    },
    [showToast],
  );

  const handleFsChange = useCallback((next: FsNode) => setFs(next), []);
  const handleCracked = useCallback(() => setCracked(true), []);
  const handleSaveFile = useCallback((path: string, content: string) => {
    setFs((prev) => saveFile(prev, path, content));
  }, []);
  const handleSettingsChange = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const addPackets = useCallback((seeds: PacketSeed[]) => {
    if (!seeds.length) return;
    setPackets((prev) => {
      const last = prev[prev.length - 1];
      const startNo = last?.no ?? 0;
      const startTime = last ? last.time + 0.018 : 0.2;
      const added = seeds.map((seed, index) => ({
        ...seed,
        no: startNo + index + 1,
        time: Number((startTime + index * 0.016).toFixed(3)),
      }));
      return [...prev, ...added].slice(-260);
    });
  }, []);

  const clearPackets = useCallback(() => setPackets([]), []);

  const updateTitle = useCallback((app: AppId, title: string) => {
    setWindows((prev) => {
      let changed = false;
      const next = prev.map((w) => {
        if (w.app !== app || w.title === title) return w;
        changed = true;
        return { ...w, title };
      });
      return changed ? next : prev;
    });
  }, []);
  const onTerminalTitle = useCallback((title: string) => updateTitle('terminal', title), [updateTitle]);
  const onFilesTitle = useCallback((title: string) => updateTitle('files', title), [updateTitle]);
  const onEditorTitle = useCallback((title: string) => updateTitle('editor', title), [updateTitle]);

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

  const openApp = useCallback((app: AppId, payload?: { path?: string }) => {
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
      const nextPayload =
        app === 'editor' && payload?.path ? { path: payload.path } : existing.payload;
      next = prev.map((w) =>
        w.id === existing.id
          ? {
              ...w,
              z,
              minimized: false,
              payload: nextPayload,
              title:
                app === 'editor' && payload?.path ? titleFor(app, nextPayload) : w.title,
            }
          : w,
      );
    } else {
      const bounds = makeBounds(app, prev.length);
      targetId = `${app}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const resolvedPayload =
        app === 'editor' ? { path: payload?.path ?? DEFAULT_EDITOR_PATH } : payload;
      const win: WindowState = {
        id: targetId,
        app,
        title: titleFor(app, resolvedPayload),
        ...bounds,
        z,
        minimized: false,
        maximized: false,
        payload: resolvedPayload,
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
      title: 'kali@kali: ~',
      ...bounds,
      z,
      minimized: false,
      maximized: false,
    };
    windowsRef.current = [win];
    activeIdRef.current = win.id;
    setWindows([win]);
    setActiveId(win.id);
    setPackets(initialPackets());
    setPhase('desktop');
  }, []);

  const handleRestore = useCallback(() => {
    const fresh = defaultPersisted();
    missionsRef.current = [];
    windowsRef.current = [];
    activeIdRef.current = null;
    setFs(fresh.fs);
    setCracked(false);
    setMissions([]);
    setSettings(fresh.settings);
    setWindows([]);
    setActiveId(null);
    setPackets(initialPackets());
    setAppMenuOpen(false);
    setUserMenuOpen(false);
    setAboutOpen(false);
    setToast(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    zRef.current = 10;
    setPhase('boot');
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
    const list: AppId[] = ['terminal', 'files', 'guide', 'monitor'];
    if (windows.some((w) => w.app === 'editor')) list.push('editor');
    list.push('settings');
    return list;
  }, [windows]);

  const renderApp = (win: WindowState) => {
    switch (win.app) {
      case 'terminal':
        return (
          <Terminal
            fs={fs}
            cracked={cracked}
            completed={missions}
            active={phase === 'desktop' && activeWin?.id === win.id}
            size={settings.terminalSize}
            onFsChange={handleFsChange}
            onCracked={handleCracked}
            onCompleteMissions={completeMissions}
            onNetwork={addPackets}
            onTitle={onTerminalTitle}
          />
        );
      case 'files':
        return (
          <FileManager
            fs={fs}
            onOpenFile={(path) => openApp('editor', { path })}
            onTitle={onFilesTitle}
          />
        );
      case 'guide':
        return <LabGuide completed={missions} cracked={cracked} onCopy={copyText} />;
      case 'monitor':
        return (
          <NetworkMonitor packets={packets} onAddPackets={addPackets} onClear={clearPackets} />
        );
      case 'settings':
        return (
          <SettingsApp
            settings={settings}
            onChange={handleSettingsChange}
            onRestore={handleRestore}
          />
        );
      case 'editor':
        return (
          <TextEditor
            fs={fs}
            path={win.payload?.path ?? DEFAULT_EDITOR_PATH}
            onSave={handleSaveFile}
            onToast={handleToast}
            onTitle={onEditorTitle}
          />
        );
    }
  };

  const desktopIcons = (
    <div className="desk-icons" aria-label="Desktop shortcuts">
      <button
        type="button"
        className="desk-icon"
        onClick={() => openApp('editor', { path: '/home/kali/notes.md' })}
        title="Open notes.md"
      >
        <span className="desk-glyph desk-glyph--md" aria-hidden="true">
          <FileText size={22} strokeWidth={1.8} />
          <span>MD</span>
        </span>
        <span className="desk-label">notes.md</span>
      </button>
      <button
        type="button"
        className="desk-icon"
        onClick={() => openApp('editor', { path: '/home/kali/hashes.txt' })}
        title="Open hashes.txt"
      >
        <span className="desk-glyph desk-glyph--txt" aria-hidden="true">
          <FileText size={22} strokeWidth={1.8} />
          <span>TXT</span>
        </span>
        <span className="desk-label">hashes.txt</span>
      </button>
      <button
        type="button"
        className="desk-icon"
        onClick={() => openApp('guide')}
        title="Open Lab Guide"
      >
        <AppTile app="guide" size="md" />
        <span className="desk-label">Lab Guide</span>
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
              <KaliMark size={17} className="tb-mark" />
              <span>Applications</span>
            </button>
            <div className="tb-quick" aria-label="Quick launch">
              {(['terminal', 'files', 'guide'] as AppId[]).map((app) => (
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
                    <strong>kali</strong>
                    <span>simulated guest</span>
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
              <KaliMark size={13} />
              <span>LAB-07 · lab.target · 10.10.14.23</span>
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
                  <h2>Kali Web VM</h2>
                  <p>Version 1.0 · LAB-07 edition</p>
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
                  <dd>Kali GNU/Linux Rolling 2026.4 · Xfce (simulated)</dd>
                </div>
                <div>
                  <dt>Kernel</dt>
                  <dd>6.12.9-amd64 (simulated)</dd>
                </div>
                <div>
                  <dt>Machine</dt>
                  <dd>WebVM · 2 vCPU · 4 GB RAM · 40 GB disk</dd>
                </div>
                <div>
                  <dt>Network</dt>
                  <dd>eth0 10.0.2.15/24 · gateway 10.0.2.1</dd>
                </div>
                <div>
                  <dt>Target</dt>
                  <dd>lab.target · 10.10.14.23 (simulated)</dd>
                </div>
                <div>
                  <dt>Snapshot</dt>
                  <dd>Disk and lab progress are saved in this browser</dd>
                </div>
              </dl>
              <p className="about-note">
                <strong>This is a simulation.</strong> No real Kali kernel runs here, no
                traffic leaves this tab and no real host is reachable. Commands such as{' '}
                <code>nmap</code>, <code>gobuster</code>, <code>curl</code>,{' '}
                <code>john</code> and <code>ssh</code> are teaching mocks that act on a
                private virtual file system.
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
