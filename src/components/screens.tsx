import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Lock, Power } from 'lucide-react';
import { VmMark } from './ui';

const BOOT_MS = 2900;

function bootLogs(networkEnabled: boolean): Array<{ at: number; ok?: boolean; text: string }> {
  return [
    { at: 100, ok: true, text: 'Loaded CheerpX 1.5.4 x86 WebAssembly engine.' },
    { at: 420, text: ':: Connecting to the Debian 12 root disk ...' },
    { at: 780, ok: true, text: 'Mounted ext2 root with browser disk overlay.' },
    { at: 1120, text: 'Starting Debian GNU/Linux 12 (bookworm) ...' },
    { at: 1540, ok: true, text: 'Mounted /proc, /sys, /dev and /dev/pts.' },
    { at: 1940, ok: true, text: 'Opened shell as root in /home/user (uid 0).' },
    {
      at: 2340,
      ok: true,
      text: networkEnabled
        ? 'Guest is ready. Tailscale network is enabled.'
        : 'Guest is ready. Network is off: outbound traffic is refused at once.',
    },
  ];
}

export function BootScreen({
  onDone,
  networkEnabled,
}: {
  onDone: () => void;
  networkEnabled: boolean;
}) {
  const [elapsed, setElapsed] = useState(0);
  const logs = bootLogs(networkEnabled);

  useEffect(() => {
    const start = performance.now();
    let finished = false;
    const id = window.setInterval(() => {
      const ms = performance.now() - start;
      setElapsed(ms);
      if (ms >= BOOT_MS + 180) {
        if (finished) return;
        finished = true;
        window.clearInterval(id);
        onDone();
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [onDone]);

  const progress = Math.min(100, (elapsed / BOOT_MS) * 100);
  const visible = logs.filter((entry) => elapsed >= entry.at);
  const ready = progress >= 100;

  return (
    <div className="boot" role="dialog" aria-label="Linux Web VM boot screen">
      <div className="boot-grid" aria-hidden="true" />
      <header className="boot-top">
        <div className="brand">
          <VmMark size={25} className="brand-mark" />
          <span className="brand-name">Debian Linux</span>
          <span className="brand-sep" aria-hidden="true" />
          <span className="brand-sub">Web VM</span>
        </div>
        <span className="boot-chip">
          {networkEnabled ? 'Real x86 Linux · Tailscale on' : 'Real x86 Linux · network off'}
        </span>
      </header>

      <main className="boot-main">
        <section className="boot-hero">
          <p className="boot-eyebrow">Debian GNU/Linux 12 (bookworm) · i386 · CheerpX</p>
          <h1>
            <span>A real Linux VM,</span>
            <span className="boot-h1-accent">in your browser.</span>
          </h1>
          <p className="boot-lead">
            Real Debian userland with real bash, coreutils, Python 3, gcc, git and vim.
            Everything runs inside this tab on an emulated x86 kernel. Your disk is saved in
            your browser. Network is off by default: curl and apt fail at once. Turn on
            Tailscale in Settings when you need them.
          </p>
          <dl className="boot-specs">
            <div>
              <dt>Guest</dt>
              <dd>Debian 12</dd>
            </div>
            <div>
              <dt>Arch</dt>
              <dd>i386</dd>
            </div>
            <div>
              <dt>Kernel</dt>
              <dd>4.15-cheerpx</dd>
            </div>
            <div>
              <dt>Disk</dt>
              <dd>Persistent</dd>
            </div>
          </dl>
        </section>

        <section className="boot-console" aria-label="Boot log">
          <div className="boot-console-top">
            <span className="console-id">
              <span className="console-dot" aria-hidden="true" />
              ttyS0 · boot log
            </span>
            <span>debian</span>
          </div>
          <div className="boot-log" aria-live="polite">
            {visible.map((entry) => (
              <div className="boot-log-line" key={entry.at}>
                {entry.ok ? (
                  <span className="boot-ok">[&nbsp;&nbsp;OK&nbsp;&nbsp;]</span>
                ) : (
                  <span className="boot-indent" aria-hidden="true">
                    &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                  </span>
                )}
                <span className={entry.ok ? 'boot-log-text' : 'boot-log-dim'}>{entry.text}</span>
              </div>
            ))}
            <span className="boot-cursor" aria-hidden="true" />
          </div>
          <div className="boot-progress">
            <div className="boot-progress-label">
              <span>{ready ? 'Guest is ready' : 'Starting guest'}</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div
              className="boot-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>
        </section>
      </main>

      <footer className="boot-foot">
        <span className="boot-foot-note">Debian GNU/Linux 12 · CheerpX engine</span>
        <button type="button" className="boot-skip" onClick={onDone}>
          <span>Skip boot</span>
          <ArrowRight size={15} strokeWidth={2.2} />
        </button>
      </footer>
    </div>
  );
}

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [now, setNow] = useState(() => new Date());
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [shake, setShake] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 20000);
    return () => window.clearInterval(id);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (password === 'debian') {
      onUnlock();
      return;
    }
    setError(true);
    setShake((n) => n + 1);
    setPassword('');
  };

  const time = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  const date = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });

  return (
    <div className="lock" role="dialog" aria-modal="true" aria-label="Lock screen">
      <div className="lock-clock">
        <div className="lock-time">{time}</div>
        <div className="lock-date">{date}</div>
      </div>
      <form className={`lock-card ${shake ? 'is-shaking' : ''}`} key={shake} onSubmit={submit}>
        <div className="lock-avatar">
          <VmMark size={30} />
        </div>
        <div className="lock-name">user</div>
        <div className={`lock-sub ${error ? 'is-error' : ''}`}>
          {error ? 'Wrong password. Try again.' : 'Session locked'}
        </div>
        <label className="lock-field">
          <Lock size={15} strokeWidth={2} />
          <span className="sr-only">Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError(false);
            }}
            placeholder="Password"
            autoFocus
            autoComplete="off"
          />
          <button type="submit" aria-label="Unlock session">
            <ArrowRight size={16} strokeWidth={2.2} />
          </button>
        </label>
        <p className="lock-hint">
          Unlock password: <code>debian</code>
        </p>
      </form>
    </div>
  );
}

export function PowerOffScreen({ onPowerOn }: { onPowerOn: () => void }) {
  return (
    <div className="off" role="dialog" aria-label="Virtual machine powered off">
      <div className="off-glow" aria-hidden="true" />
      <header className="brand off-brand">
        <VmMark size={22} />
        <span className="brand-name">Debian Linux</span>
        <span className="brand-sep" aria-hidden="true" />
        <span className="brand-sub">Web VM</span>
      </header>
      <div className="off-center">
        <div className="off-icon">
          <Power size={30} strokeWidth={1.8} />
        </div>
        <h1>The VM is powered off.</h1>
        <p>
          Your Debian disk stays in this browser. Power on to boot back into the desktop and
          reconnect to the VM.
        </p>
        <button type="button" className="btn btn--primary btn--lg" onClick={onPowerOn}>
          <Power size={16} strokeWidth={2.2} />
          <span>Power on</span>
        </button>
      </div>
      <footer className="off-foot">Debian GNU/Linux 12 (bookworm) · CheerpX engine</footer>
    </div>
  );
}
