import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { executeCommand, SUPPORTED_COMMANDS } from '../../vm/commands';
import {
  buildRemoteFs,
  getNode,
  prettyPath,
  resolvePath,
} from '../../vm/filesystem';
import {
  LOCAL_HOME,
  LOCAL_HOST,
  LOCAL_USER,
  REMOTE_HOME,
  REMOTE_HOST,
  SERVICE_PASSWORD,
  SERVICE_USER,
  VM_IP,
} from '../../vm/lab';
import { sshSeeds } from '../../vm/network';
import type {
  FsNode,
  MissionId,
  PacketSeed,
  PrintedLine,
  TerminalSize,
} from '../../vm/types';

interface PromptInfo {
  user: string;
  host: string;
  path: string;
  remote: boolean;
}

interface Entry {
  id: string;
  kind: 'banner' | 'command';
  prompt?: PromptInfo;
  command?: string;
  lines: PrintedLine[];
}

interface PasswordRequest {
  user: string;
  host: string;
  entryId: string;
  attempts: number;
}

interface TerminalProps {
  fs: FsNode;
  cracked: boolean;
  completed: MissionId[];
  active: boolean;
  size: TerminalSize;
  onFsChange: (fs: FsNode) => void;
  onCracked: () => void;
  onCompleteMissions: (ids: MissionId[]) => void;
  onNetwork: (seeds: PacketSeed[]) => void;
  onTitle: (title: string) => void;
}

let uidCounter = 0;
const uid = (prefix: string) => `${prefix}-${Date.now()}-${uidCounter++}`;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const finePointer = () =>
  typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

function initialEntries(): Entry[] {
  const art = [
    ' _  __      _ _',
    '| |/ /__ _ | (_)  Kali GNU/Linux 2026.4',
    "| ' // _` || | |  Web VM · simulated guest",
    '| . \\ (_| || | |  LAB-07 · target lab.target',
    '|_|\\_\\__,_||_|_|  Type "help" for commands.',
  ];
  return [
    {
      id: uid('banner'),
      kind: 'banner',
      lines: art.map((text) => ({ text, tone: 'accent' as const })),
    },
    {
      id: uid('banner'),
      kind: 'banner',
      lines: [
        { text: '', tone: 'dim' },
        { text: 'Welcome, kali. Nothing here touches a real network.', tone: 'default' },
        { text: 'Open the Lab Guide from the dock for the mission brief.', tone: 'dim' },
        { text: 'First move:  nmap -sV lab.target', tone: 'accent' },
        { text: '', tone: 'dim' },
      ],
    },
  ];
}

function PromptBlock({ prompt, command }: { prompt: PromptInfo; command: string }) {
  return (
    <div className={`term-cmdblock ${prompt.remote ? 'is-remote' : ''}`}>
      <div className="term-prompt-line">
        <span className="t-dim">┌──(</span>
        <span className="t-user">{prompt.user}</span>
        <span className="t-dim">@</span>
        <span className="t-host">{prompt.host}</span>
        <span className="t-dim">)-[</span>
        <span className="t-path">{prompt.path}</span>
        <span className="t-dim">]</span>
      </div>
      <div className="term-prompt-line">
        <span className="t-dim">└─</span>
        <span className="t-sym">$</span>
        <span className="t-cmd"> {command}</span>
      </div>
    </div>
  );
}

function toneClass(tone?: PrintedLine['tone']): string {
  return `tone-${tone ?? 'default'}`;
}

export function Terminal({
  fs,
  cracked,
  completed,
  active,
  size,
  onFsChange,
  onCracked,
  onCompleteMissions,
  onNetwork,
  onTitle,
}: TerminalProps) {
  const [entries, setEntries] = useState<Entry[]>(() => initialEntries());
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<'local' | 'remote'>('local');
  const [cwdLocal, setCwdLocal] = useState(LOCAL_HOME);
  const [cwdRemote, setCwdRemote] = useState(REMOTE_HOME);
  const [passwordReq, setPasswordReq] = useState<PasswordRequest | null>(null);

  const fsRef = useRef(fs);
  fsRef.current = fs;
  const crackedRef = useRef(cracked);
  crackedRef.current = cracked;
  const completedRef = useRef(completed);
  completedRef.current = completed;

  const sessionRef = useRef<'local' | 'remote'>('local');
  const cwdLocalRef = useRef(LOCAL_HOME);
  const cwdRemoteRef = useRef(REMOTE_HOME);
  const remoteFsRef = useRef<FsNode>(buildRemoteFs());
  const passwordReqRef = useRef<PasswordRequest | null>(null);
  const historyRef = useRef<string[]>([]);
  const histCursorRef = useRef(0);
  const stickRef = useRef(true);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const mainInputRef = useRef<HTMLInputElement | null>(null);
  const pwInputRef = useRef<HTMLInputElement | null>(null);

  const livePrompt: PromptInfo = session === 'remote'
    ? {
        user: SERVICE_USER,
        host: REMOTE_HOST,
        path: prettyPath(cwdRemote, REMOTE_HOME),
        remote: true,
      }
    : {
        user: LOCAL_USER,
        host: LOCAL_HOST,
        path: prettyPath(cwdLocal, LOCAL_HOME),
        remote: false,
      };

  const liveTitle = `${livePrompt.user}@${livePrompt.host}: ${livePrompt.path}`;
  useEffect(() => {
    onTitle(liveTitle);
  }, [liveTitle, onTitle]);

  const makePrompt = (): PromptInfo => {
    const remote = sessionRef.current === 'remote';
    const cwd = remote ? cwdRemoteRef.current : cwdLocalRef.current;
    return {
      user: remote ? SERVICE_USER : LOCAL_USER,
      host: remote ? REMOTE_HOST : LOCAL_HOST,
      path: prettyPath(cwd, remote ? REMOTE_HOME : LOCAL_HOME),
      remote,
    };
  };

  const focusCurrent = () => {
    if (passwordReqRef.current) pwInputRef.current?.focus();
    else mainInputRef.current?.focus();
  };

  // Focus the right input when the window becomes active or a command completes.
  useEffect(() => {
    if (!active || busy || !finePointer()) return;
    if (passwordReqRef.current) pwInputRef.current?.focus();
    else mainInputRef.current?.focus();
  }, [active, busy, passwordReq, session]);

  useLayoutEffect(() => {
    if (!stickRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries, busy, passwordReq]);

  const appendLine = (entryId: string, out: PrintedLine) => {
    setEntries((prev) =>
      prev.map((entry) =>
        entry.id === entryId
          ? { ...entry, lines: [...entry.lines, { text: out.text, tone: out.tone }] }
          : entry,
      ),
    );
  };

  const runCommand = async (raw: string) => {
    const entryId = uid('cmd');
    const prompt = makePrompt();
    stickRef.current = true;
    setEntries((prev) => [
      ...prev,
      { id: entryId, kind: 'command', prompt, command: raw, lines: [] },
    ]);
    setBusy(true);
    await sleep(40);

    const remote = sessionRef.current === 'remote';
    const cwd = remote ? cwdRemoteRef.current : cwdLocalRef.current;
    const result = executeCommand(raw, {
      fs: remote ? remoteFsRef.current : fsRef.current,
      cwd,
      home: remote ? REMOTE_HOME : LOCAL_HOME,
      user: remote ? SERVICE_USER : LOCAL_USER,
      hostname: remote ? REMOTE_HOST : LOCAL_HOST,
      remote,
      cracked: crackedRef.current,
      completed: completedRef.current,
      history: historyRef.current,
    });

    if (result.clear) {
      setEntries([]);
      setBusy(false);
      return;
    }

    for (const out of result.lines) {
      if (out.delay) await sleep(out.delay);
      appendLine(entryId, out);
    }

    if (result.network) onNetwork(result.network);

    if (result.fs && !remote) {
      fsRef.current = result.fs;
      onFsChange(result.fs);
    }
    if (result.cracked) {
      crackedRef.current = true;
      onCracked();
    }
    if (result.newMissions?.length) {
      const fresh = result.newMissions.filter((id) => !completedRef.current.includes(id));
      if (fresh.length) {
        completedRef.current = [...completedRef.current, ...fresh];
        onCompleteMissions(fresh);
      }
    }
    if (result.exitSession) {
      sessionRef.current = 'local';
      setSession('local');
    }
    if (result.cwd !== undefined) {
      if (remote) {
        cwdRemoteRef.current = result.cwd;
        setCwdRemote(result.cwd);
      } else {
        cwdLocalRef.current = result.cwd;
        setCwdLocal(result.cwd);
      }
    }

    setBusy(false);

    if (result.ssh) {
      remoteFsRef.current = buildRemoteFs();
      const req: PasswordRequest = {
        user: result.ssh.user,
        host: result.ssh.host,
        entryId,
        attempts: 0,
      };
      passwordReqRef.current = req;
      setPasswordReq(req);
      setInput('');
      stickRef.current = true;
    }
  };

  const handleSubmit = () => {
    if (busy) return;
    if (passwordReqRef.current) {
      void submitPassword();
      return;
    }
    const value = input;
    setInput('');
    const trimmed = value.trim();
    if (!trimmed) return;
    historyRef.current = [...historyRef.current, trimmed];
    histCursorRef.current = historyRef.current.length;
    void runCommand(trimmed);
  };

  const submitPassword = async () => {
    const req = passwordReqRef.current;
    if (!req) return;
    const value = input;
    setInput('');
    setBusy(true);
    stickRef.current = true;
    await sleep(320);

    if (req.user === SERVICE_USER && value === SERVICE_PASSWORD) {
      const banner: PrintedLine[] = [
        { text: '', tone: 'dim' },
        { text: 'Welcome to Ubuntu 22.04.4 LTS (GNU/Linux 5.15.0-105-generic x86_64)', tone: 'dim', delay: 260 },
        { text: '', tone: 'dim', delay: 30 },
        { text: ' * Documentation:  https://help.ubuntu.com', tone: 'dim', delay: 40 },
        { text: ' * Management:     https://landscape.canonical.com', tone: 'dim', delay: 40 },
        { text: ' * Support:        https://ubuntu.com/pro', tone: 'dim', delay: 40 },
        { text: '', tone: 'dim', delay: 40 },
        { text: `Last login: Thu Dec 17 09:41:12 2026 from ${VM_IP}`, tone: 'dim', delay: 240 },
        { text: 'You are in. Read flag.txt to capture the flag.', tone: 'accent', delay: 160 },
        { text: '', tone: 'dim', delay: 40 },
      ];
      for (const out of banner) {
        if (out.delay) await sleep(out.delay);
        appendLine(req.entryId, out);
      }
      passwordReqRef.current = null;
      sessionRef.current = 'remote';
      setSession('remote');
      remoteFsRef.current = buildRemoteFs();
      cwdRemoteRef.current = REMOTE_HOME;
      setCwdRemote(REMOTE_HOME);
      onNetwork(sshSeeds());
      setPasswordReq(null);
    } else {
      appendLine(req.entryId, { text: 'Permission denied, please try again.', tone: 'danger' });
      req.attempts += 1;
      if (req.attempts === 1) {
        appendLine(req.entryId, {
          text: "Hint: run john on ~/hashes.txt. It can recover j.doe's password.",
          tone: 'dim',
        });
      }
    }
    setBusy(false);
  };

  const completeInput = (rawValue: string): string => {
    const value = rawValue;
    if (!value.trim()) return value;
    const endsWithSpace = /\s$/.test(value);
    const parts = value.trimStart().split(/\s+/);
    if (parts.length === 1 && !endsWithSpace) {
      const matches = SUPPORTED_COMMANDS.filter((cmd) => cmd.startsWith(parts[0]));
      if (matches.length === 1) return `${matches[0]} `;
      return value;
    }
    const prefixFs = sessionRef.current === 'remote' ? remoteFsRef.current : fsRef.current;
    const cwd = sessionRef.current === 'remote' ? cwdRemoteRef.current : cwdLocalRef.current;
    const home = sessionRef.current === 'remote' ? REMOTE_HOME : LOCAL_HOME;
    const token = endsWithSpace ? '' : parts[parts.length - 1];
    const before = endsWithSpace ? value : value.slice(0, value.length - token.length);
    const slash = token.lastIndexOf('/');
    const dirPart = slash >= 0 ? token.slice(0, slash + 1) : '';
    const basePart = slash >= 0 ? token.slice(slash + 1) : token;
    const dirNode = getNode(prefixFs, resolvePath(cwd, dirPart || '.', home));
    if (!dirNode || dirNode.type !== 'dir') return value;
    const candidates = Object.entries(dirNode.children).filter(
      ([name]) => (basePart.startsWith('.') || !name.startsWith('.')) && name.startsWith(basePart),
    );
    if (!candidates.length) return value;
    if (candidates.length === 1) {
      const [name, child] = candidates[0];
      return `${before}${dirPart}${name}${child.type === 'dir' ? '/' : ' '}`;
    }
    const names = candidates.map(([name]) => name);
    let prefix = names[0];
    for (const name of names) {
      while (!name.startsWith(prefix)) prefix = prefix.slice(0, -1);
    }
    return prefix.length > basePart.length ? `${before}${dirPart}${prefix}` : value;
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setEntries([]);
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      if (passwordReqRef.current) {
        e.preventDefault();
        const req = passwordReqRef.current;
        passwordReqRef.current = null;
        setPasswordReq(null);
        setInput('');
        appendLine(req.entryId, { text: '^C', tone: 'dim' });
      } else {
        setInput('');
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
      return;
    }
    if (passwordReqRef.current) return;
    if (e.key === 'ArrowUp') {
      const hist = historyRef.current;
      if (!hist.length) return;
      e.preventDefault();
      histCursorRef.current = Math.max(0, histCursorRef.current - 1);
      setInput(hist[histCursorRef.current] ?? '');
      return;
    }
    if (e.key === 'ArrowDown') {
      const hist = historyRef.current;
      if (!hist.length) return;
      e.preventDefault();
      histCursorRef.current = Math.min(hist.length, histCursorRef.current + 1);
      setInput(histCursorRef.current >= hist.length ? '' : hist[histCursorRef.current] ?? '');
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      setInput((current) => completeInput(current));
    }
  };

  return (
    <div
      className={`terminal term--${size}`}
      onClick={() => focusCurrent()}
      role="application"
      aria-label="Terminal"
    >
      <div
        className="term-scroll"
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el) return;
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 56;
        }}
      >
        <div className="term-log" role="log" aria-live="polite" aria-relevant="additions">
          {entries.map((entry) => (
            <div key={entry.id} className="term-entry">
              {entry.kind === 'command' && entry.prompt ? (
                <PromptBlock prompt={entry.prompt} command={entry.command ?? ''} />
              ) : null}
              {entry.lines.map((out, index) => (
                <div key={index} className={`term-line ${toneClass(out.tone)}`}>
                  {out.text || '\u00A0'}
                </div>
              ))}
            </div>
          ))}
        </div>

        {passwordReq ? (
          <form
            className="term-live term-live--password"
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmit();
            }}
          >
            <div className="term-prompt-line">
              <span className="t-user">{passwordReq.user}</span>
              <span className="t-dim">@</span>
              <span className="t-host">{passwordReq.host}</span>
              <span className="t-dim">'s password: </span>
              <input
                ref={pwInputRef}
                className="term-input"
                type="password"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={busy}
                placeholder={busy ? 'checking…' : ''}
                aria-label="SSH password"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>
          </form>
        ) : (
          <div className={`term-live ${session === 'remote' ? 'is-remote' : ''}`}>
            <div className="term-prompt-line">
              <span className="t-dim">┌──(</span>
              <span className="t-user">{livePrompt.user}</span>
              <span className="t-dim">@</span>
              <span className="t-host">{livePrompt.host}</span>
              <span className="t-dim">)-[</span>
              <span className="t-path">{livePrompt.path}</span>
              <span className="t-dim">]</span>
            </div>
            <div className="term-prompt-line">
              <span className="t-dim">└─</span>
              <span className="t-sym">$</span>
              <input
                ref={mainInputRef}
                className="term-input"
                type="text"
                value={input}
                onChange={(e) => {
                  histCursorRef.current = historyRef.current.length;
                  setInput(e.target.value);
                }}
                onKeyDown={handleKeyDown}
                disabled={busy}
                placeholder={busy ? 'running…' : ''}
                aria-label="Terminal command input"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
