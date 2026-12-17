import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import type { IDisposable } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import {
  attachTerminal,
  ensureVM,
  getVMState,
  sendInput,
  subscribeVM,
} from '../../vm/realvm';
import type { TerminalSize } from '../../vm/types';

interface TerminalProps {
  active: boolean;
  size: TerminalSize;
}

const FONT_SIZE: Record<TerminalSize, number> = { sm: 12, md: 13.5, lg: 15.5 };

function cssAccent(el: HTMLElement | null): string {
  if (!el) return '#5b93ff';
  const value = getComputedStyle(el).getPropertyValue('--accent').trim();
  return value || '#5b93ff';
}

export function Terminal({ active, size }: TerminalProps) {
  const [vm, setVm] = useState(getVMState);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  useEffect(() => subscribeVM(() => setVm(getVMState())), []);

  useEffect(() => {
    if (vm.status === 'idle') {
      void ensureVM().catch(() => {
        // The error state is shown in the window and can be retried.
      });
    }
  }, [vm.status]);

  // Create xterm.js and connect it to the real VM once the VM is ready.
  useEffect(() => {
    if (vm.status !== 'ready') return;
    const host = hostRef.current;
    if (!host) return;

    const term = new XTerm({
      cursorBlink: true,
      convertEol: true,
      fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: FONT_SIZE[sizeRef.current],
      fontWeight: 400,
      fontWeightBold: 600,
      lineHeight: 1.3,
      scrollback: 6000,
      theme: {
        background: '#070c15',
        foreground: '#dbe4f2',
        cursor: cssAccent(host),
        cursorAccent: '#070c15',
        selectionBackground: 'rgba(120, 160, 255, 0.32)',
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    try {
      fit.fit();
    } catch {
      // The window can be hidden while minimized.
    }
    termRef.current = term;
    fitRef.current = fit;

    const detach = attachTerminal({
      write: (data) => term.write(data),
      cols: term.cols,
      rows: term.rows,
    });

    const dataSub: IDisposable = term.onData((data) => {
      sendInput(data.replace(/\r?\n/g, '\r'));
    });

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown' || !event.ctrlKey || !event.shiftKey) return true;
      const key = event.key.toLowerCase();
      if (key === 'c') {
        const selection = term.getSelection();
        if (selection && navigator.clipboard) {
          void navigator.clipboard.writeText(selection).catch(() => {});
        }
        return false;
      }
      if (key === 'v') {
        if (navigator.clipboard?.readText) {
          void navigator.clipboard
            .readText()
            .then((text) => {
              if (text) sendInput(text.replace(/\r?\n/g, '\r'));
            })
            .catch(() => {});
        }
        return false;
      }
      return true;
    });

    const ro = new ResizeObserver(() => {
      window.requestAnimationFrame(() => {
        if (!host.isConnected || host.clientWidth === 0 || host.clientHeight === 0) return;
        try {
          fit.fit();
        } catch {
          // Ignore a resize during hide/show.
        }
      });
    });
    ro.observe(host);

    if (active) term.focus();

    return () => {
      ro.disconnect();
      dataSub.dispose();
      detach();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
    // The terminal is created once per ready VM. Size and active changes are
    // handled by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vm.status]);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.fontSize = FONT_SIZE[size];
    try {
      fitRef.current?.fit();
    } catch {
      // Ignore while hidden.
    }
  }, [size]);

  useEffect(() => {
    if (active && vm.status === 'ready') termRef.current?.focus();
  }, [active, vm.status]);

  return (
    <div
      className={`terminal realterm term--${size}`}
      onClick={() => termRef.current?.focus()}
      role="application"
      aria-label="Terminal — real Debian Linux"
    >
      <div className="realterm-host" ref={hostRef} />
      {vm.status !== 'ready' ? (
        <div className="realterm-overlay">
          {vm.status === 'error' ? (
            <div className="realterm-boot realterm-boot--error">
              <AlertTriangle size={22} strokeWidth={2} />
              <h3>The VM could not start</h3>
              <p>{vm.detail || 'The disk image or engine did not load.'}</p>
              <p className="realterm-hint">
                Check that this page has internet access, then try again. The engine loads
                from leaningtech.com and the Debian disk from webvm.io.
              </p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={(e) => {
                  e.stopPropagation();
                  void ensureVM().catch(() => {});
                }}
              >
                <RotateCcw size={14} strokeWidth={2} />
                <span>Try again</span>
              </button>
            </div>
          ) : (
            <div className="realterm-boot">
              <Loader2 className="realterm-spin" size={22} strokeWidth={2} />
              <h3>Starting Debian GNU/Linux 12</h3>
              <p>{vm.detail || 'Booting the real Linux VM'}</p>
              <p className="realterm-hint">
                The first boot downloads a few disk blocks. Later boots use the local cache.
              </p>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
