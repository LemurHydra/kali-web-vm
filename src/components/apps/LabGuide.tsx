import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  Flag,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import {
  FLAG,
  MISSIONS,
  SERVICE_PASSWORD,
  TARGET_HOST,
  TARGET_IP,
} from '../../vm/lab';
import type { MissionId } from '../../vm/types';

interface LabGuideProps {
  completed: MissionId[];
  cracked: boolean;
  onCopy: (text: string) => void;
}

function CommandChip({
  command,
  label,
  onCopy,
}: {
  command: string;
  label?: string;
  onCopy: (text: string) => void;
}) {
  return (
    <div className="cmd-chip">
      {label ? <span className="cmd-chip-label">{label}</span> : null}
      <code>{command}</code>
      <button
        type="button"
        className="icon-btn"
        onClick={() => onCopy(command)}
        aria-label={`Copy: ${command}`}
        title="Copy"
      >
        <Copy size={14} strokeWidth={2} />
      </button>
    </div>
  );
}

export function LabGuide({ completed, cracked, onCopy }: LabGuideProps) {
  const firstOpen = MISSIONS.find((m) => !completed.includes(m.id))?.id ?? null;
  const [openId, setOpenId] = useState<MissionId | null>(firstOpen);
  const prevCompletedRef = useRef<MissionId[]>(completed);
  const doneCount = MISSIONS.filter((m) => completed.includes(m.id)).length;
  const allDone = doneCount === MISSIONS.length;
  const pct = Math.round((doneCount / MISSIONS.length) * 100);

  useEffect(() => {
    const prev = prevCompletedRef.current;
    prevCompletedRef.current = completed;
    if (completed.length <= prev.length) return;
    const newlyDone = completed.filter((id) => !prev.includes(id));
    if (openId && newlyDone.includes(openId)) {
      const next = MISSIONS.find((m) => !completed.includes(m.id));
      if (next) {
        const timer = window.setTimeout(() => setOpenId(next.id), 650);
        return () => window.clearTimeout(timer);
      }
      setOpenId(null);
    }
  }, [completed, openId]);

  return (
    <div className="guide">
      <header className="guide-head">
        <div className="guide-head-text">
          <p className="guide-tag">
            LAB-07 · {TARGET_HOST} ({TARGET_IP})
          </p>
          <h2>Four moves. One flag.</h2>
          <p className="guide-intro">
            Work through the objectives in any order. Each hint copies straight to your
            clipboard, ready to paste into Terminal.
          </p>
        </div>
        <div className="guide-progress" aria-label={`${doneCount} of ${MISSIONS.length} objectives captured`}>
          <div
            className="progress-ring"
            style={{
              background: `conic-gradient(var(--success) ${pct * 3.6}deg, rgba(255,255,255,0.09) 0deg)`,
            }}
          >
            <span>
              {doneCount}
              <small>/{MISSIONS.length}</small>
            </span>
          </div>
          <span className="progress-label">captured</span>
        </div>
      </header>

      {allDone ? (
        <div className="guide-win">
          <div className="guide-win-icon">
            <Flag size={20} strokeWidth={2} />
          </div>
          <div className="guide-win-text">
            <h3>Lab complete. The vault is open.</h3>
            <p>
              You mapped the target, found the hidden door, cracked the hash and read the
              flag. Replay any mission below, or poke around the shell with{' '}
              <code>help</code>.
            </p>
            <CommandChip command={FLAG} label="flag" onCopy={onCopy} />
          </div>
        </div>
      ) : null}

      <ol className="mission-list">
        {MISSIONS.map((mission) => {
          const done = completed.includes(mission.id);
          const active = !done && mission.id === firstOpen;
          const open = openId === mission.id;
          return (
            <li
              key={mission.id}
              className={[
                'mission',
                done ? 'is-done' : '',
                active ? 'is-active' : '',
                open ? 'is-open' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <button
                type="button"
                className="mission-head"
                onClick={() => setOpenId(open ? null : mission.id)}
                aria-expanded={open}
              >
                <span className="mission-status" aria-hidden="true">
                  {done ? (
                    <Check size={15} strokeWidth={2.6} />
                  ) : active ? (
                    <Crosshair size={16} strokeWidth={2.2} />
                  ) : (
                    <span>{mission.code}</span>
                  )}
                </span>
                <span className="mission-heading">
                  <span className="mission-meta">
                    {done ? 'Captured' : active ? 'Up next' : 'Later'}
                  </span>
                  <span className="mission-title">{mission.title}</span>
                  <span className="mission-summary">{mission.summary}</span>
                </span>
                <ChevronDown
                  className={`mission-chevron ${open ? 'is-open' : ''}`}
                  size={18}
                  strokeWidth={2}
                />
              </button>

              {open ? (
                <div className="mission-body">
                  <p className="mission-detail">{mission.detail}</p>
                  <p className="mission-help">
                    Copy a command, paste it into Terminal and press Enter.
                  </p>
                  <div className="hint-list">
                    {mission.hints.map((hint, index) => (
                      <div className="hint" key={index}>
                        {hint.text ? <p className="hint-text">{hint.text}</p> : null}
                        {hint.command ? (
                          <CommandChip command={hint.command} onCopy={onCopy} />
                        ) : null}
                      </div>
                    ))}
                  </div>

                  {mission.id === 'vault' ? (
                    cracked ? (
                      <CommandChip
                        command={SERVICE_PASSWORD}
                        label="Password from john"
                        onCopy={onCopy}
                      />
                    ) : (
                      <div className="secret-locked">
                        <KeyRound size={15} strokeWidth={2} />
                        <span>
                          Finish “Crack the hash” and john will reveal the password here.
                        </span>
                      </div>
                    )
                  ) : null}

                  {done ? (
                    <div className="mission-captured">
                      <Check size={14} strokeWidth={2.6} />
                      <span>Objective captured. Replay it any time.</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <footer className="guide-foot">
        <ShieldCheck size={15} strokeWidth={2} />
        <span>Safe simulation. No real hosts are contacted.</span>
      </footer>
    </div>
  );
}
