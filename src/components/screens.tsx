import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Lock, Power } from 'lucide-react';
import { KaliMark } from './ui';

const BOOT_MS = 2900;

const BOOT_LOGS: Array<{ at: number; ok?: boolean; text: string }> = [
  { at: 100, ok: true, text: 'Started Load Kernel Modules.' },
  { at: 360, text: ':: Mounting /home/kali from the virtual disk ...' },
  { at: 640, ok: true, text: 'Mounted Virtual File System.' },
  { at: 960, text: 'Loading Linux 6.12.9-amd64 ...' },
  { at: 1260, ok: true, text: 'Started Network Manager.' },
  { at: 1600, ok: true, text: 'Started OpenSSH server.' },
  { at: 1960, ok: true, text: 'Finished lab.target simulation target.' },
  { at: 2320, ok: true, text: 'Started Xfce desktop session.' },
];

export function BootScreen({ onDone }: { onDone: () => void }) {
  const [elapsed, setElapsed] = useState(0);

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
  const visible = BOOT_LOGS.filter((entry) => elapsed >= entry.at);
  const ready = progress >= 100;

  return (
    <div className="boot" role="dialog" aria-label="Kali Web VM boot screen">
      <div className="boot-grid" aria-hidden="true" />
      <header className="boot-top">
        <div className="brand">
          <KaliMark size={25} className="brand-mark" />
          <span className="brand-name">Kali Linux</span>
          <span className="brand-sep" aria-hidden="true" />
          <span className="brand-sub">Web VM</span>
        </div>
        <span className="boot-chip">Simulated guest · no real network</span>
      </header>

      <main className="boot-main">
        <section className="boot-hero">
          <p className="boot-eyebrow">Kali GNU/Linux · Rolling 2026.4 · x86_64</p>
          <h1>
            <span>Kali Linux,</span>
            <span className="boot-h1-accent">in your browser.</span>
          </h1>
          <p className="boot-lead">
            A complete practice desktop in one tab. Real shell commands, a virtual disk, a
            packet monitor and one very small target range. Nothing here can touch a real
            network.
          </p>
          <dl className="boot-specs">
            <div>
              <dt>CPU</dt>
              <dd>2 vCPU</dd>
            </div>
            <div>
              <dt>Memory</dt>
              <dd>4 GB</dd>
            </div>
            <div>
              <dt>Disk</dt>
              <dd>40 GB</dd>
            </div>
            <div>
              <dt>Target</dt>
              <dd>LAB-07</dd>
            </div>
          </dl>
        </section>

        <section className="boot-console" aria-label="Boot log">
          <div className="boot-console-top">
            <span className="console-id">
              <span className="console-dot" aria-hidden="true" />
              ttyS0 · boot log
            </span>
            <span>lab-07</span>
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
              <span>{ready ? 'Guest is ready' : 'Starting services'}</span>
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
        <span className="boot-foot-note">Kali Web VM · LAB-07 range included</span>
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
    if (password === 'kali') {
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
          <KaliMark size={30} />
        </div>
        <div className="lock-name">kali</div>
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
          Lab password: <code>kali</code>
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
        <KaliMark size={22} />
        <span className="brand-name">Kali Linux</span>
        <span className="brand-sep" aria-hidden="true" />
        <span className="brand-sub">Web VM</span>
      </header>
      <div className="off-center">
        <div className="off-icon">
          <Power size={30} strokeWidth={1.8} />
        </div>
        <h1>The VM is powered off.</h1>
        <p>
          Your disk snapshot and lab progress are saved in this browser. Power on to boot
          back into the desktop.
        </p>
        <button type="button" className="btn btn--primary btn--lg" onClick={onPowerOn}>
          <Power size={16} strokeWidth={2.2} />
          <span>Power on</span>
        </button>
      </div>
      <footer className="off-foot">Kali GNU/Linux Rolling 2026.4 · simulated guest</footer>
    </div>
  );
}
