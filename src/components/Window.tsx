import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import { Maximize2, Minimize2, Minus, X } from 'lucide-react';
import { AppTile } from './ui';
import type { AppId } from './ui';

export interface WinBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WindowState extends WinBounds {
  id: string;
  app: AppId;
  title: string;
  z: number;
  minimized: boolean;
  maximized: boolean;
  payload?: { path?: string };
}

interface WindowProps {
  win: WindowState;
  active: boolean;
  compact: boolean;
  desktopRef: RefObject<HTMLDivElement | null>;
  onFocus: (id: string) => void;
  onClose: (id: string) => void;
  onMinimize: (id: string) => void;
  onMaximize: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Window({
  win,
  active,
  compact,
  desktopRef,
  onFocus,
  onClose,
  onMinimize,
  onMaximize,
  onMove,
  children,
  footer,
}: WindowProps) {
  const dragRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (compact || win.maximized || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const desk = desktopRef.current;
    if (!desk) return;
    dragRef.current = { px: e.clientX, py: e.clientY, ox: win.x, oy: win.y };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    onFocus(win.id);
  };

  const moveDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const desk = desktopRef.current;
    if (!desk) return;
    const dw = desk.clientWidth;
    const dh = desk.clientHeight;
    const maxX = Math.max(0, dw - win.w);
    const maxY = Math.max(0, dh - 70);
    const nx = Math.min(maxX, Math.max(0, drag.ox + e.clientX - drag.px));
    const ny = Math.min(maxY, Math.max(0, drag.oy + e.clientY - drag.py));
    onMove(win.id, Math.round(nx), Math.round(ny));
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const style = compact || win.maximized
    ? undefined
    : { left: win.x, top: win.y, width: win.w, height: win.h, zIndex: win.z };

  return (
    <section
      className={[
        'win',
        active ? 'is-active' : 'is-inactive',
        win.maximized || compact ? 'is-maximized' : '',
        compact ? 'is-compact' : '',
        win.minimized ? 'is-minimized' : '',
        dragging ? 'is-dragging' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={style}
      onPointerDown={() => onFocus(win.id)}
      aria-label={win.title}
      role="group"
    >
      <header
        className="win-bar"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => {
          if (!compact) onMaximize(win.id);
        }}
      >
        <div className="win-id">
          <AppTile app={win.app} size="xs" />
          <span className="win-title">{win.title}</span>
        </div>
        <div className="win-actions">
          <button
            type="button"
            className="win-btn"
            aria-label="Minimize window"
            title="Minimize"
            onClick={() => onMinimize(win.id)}
          >
            <Minus size={14} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            className="win-btn"
            aria-label={win.maximized ? 'Restore window' : 'Maximize window'}
            title={win.maximized ? 'Restore' : 'Maximize'}
            onClick={() => onMaximize(win.id)}
            disabled={compact}
          >
            {win.maximized ? (
              <Minimize2 size={13} strokeWidth={2.1} />
            ) : (
              <Maximize2 size={13} strokeWidth={2.1} />
            )}
          </button>
          <button
            type="button"
            className="win-btn win-btn--close"
            aria-label="Close window"
            title="Close"
            onClick={() => onClose(win.id)}
          >
            <X size={15} strokeWidth={2.2} />
          </button>
        </div>
      </header>
      <div className="win-body">{children}</div>
      {footer}
    </section>
  );
}
