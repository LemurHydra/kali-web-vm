/**
 * Real Linux VM in the browser, powered by CheerpX.
 *
 * This module boots a real Debian GNU/Linux 12 (bookworm) i386 userland on an
 * emulated x86 Linux kernel. Real binaries (bash, coreutils, gcc, python3,
 * git, vim, curl ...) run inside the tab. The root disk is streamed from
 * Leaning Technologies' CloudDevice and all changes are kept in IndexedDB, so
 * files survive reloads.
 *
 * Networking is optional and off by default. When the user turns it on, the
 * VM is created with a CheerpX network interface and connects through the
 * user's Tailscale network. Internet access (curl, apt) needs an exit node in
 * that tailnet. Without the setting, no network interface is attached.
 */

import { SETTINGS_STORAGE_KEY } from './types';

const CX_URL = 'https://cxrtnc.leaningtech.com/1.5.4/cx.esm.js';
const DISK_WSS = 'wss://disks.webvm.io/debian_bookworm_10122026.ext2';
const DISK_HTTPS = 'https://disks.webvm.io/debian_bookworm_10122026.ext2';
const CACHE_ID = 'linux-web-vm-disk-v1';

const HOME = '/home/user';

const SHELL_ENV = [
  `HOME=${HOME}`,
  'TERM=xterm-256color',
  'USER=root',
  'LOGNAME=root',
  'SHELL=/bin/bash',
  'EDITOR=vim',
  'PAGER=cat',
  'LANG=C.UTF-8',
  'LC_ALL=C',
];

// The guest shell runs as root (uid 0) inside the sandbox, like WebVM. The
// Debian image has no sudo, so this lets apt install packages directly.
const SHELL_OPTS = {
  env: SHELL_ENV,
  cwd: HOME,
  uid: 0,
  gid: 0,
};

const WELCOME = `Welcome to your Debian GNU/Linux 12 (bookworm) VM.

This is a real Linux userland running in your browser tab.
Real bash, coreutils, Python 3, gcc, git, vim and curl all run here.
The shell runs as root inside this browser sandbox.

  Home:     /home/user
  Disk:     saved in this browser (IndexedDB)
  Network:  optional Tailscale, off by default (turn it on in Settings)

When Tailscale is on and you authorize this machine, you can reach other
machines in your tailnet. For internet access with curl and apt, your
tailnet needs an exit node.

Try these:
  uname -a
  cat /etc/os-release
  python3 --version
  echo "hello" > hello.txt && cat hello.txt

Open "VM Guide" from the dock for more commands and limits.
`;

export type VMStatus = 'idle' | 'booting' | 'ready' | 'error';

export interface VMState {
  status: VMStatus;
  detail: string;
}

export type NetworkPhase = 'off' | 'starting' | 'authorize' | 'approving' | 'online' | 'error';

export interface NetworkState {
  phase: NetworkPhase;
  loginUrl: string | null;
  ip: string | null;
  exitNode: boolean;
  detail: string;
}

// Kept as loose shapes: the CheerpX module is loaded from its CDN at runtime.
/* eslint-disable @typescript-eslint/no-explicit-any */
let cx: any = null;
let cache: any = null;

let bootPromise: Promise<void> | null = null;
let state: VMState = { status: 'idle', detail: '' };
let writer: ((data: Uint8Array) => void) | null = null;
let sendKey: ((code: number) => void) | null = null;
let shellStarted = false;
let generation = 0;

let networkState: NetworkState = {
  phase: 'off',
  loginUrl: null,
  ip: null,
  exitNode: false,
  detail: '',
};
let networkConfigured = false;
let networkLoginStarted = false;
let networkAttempting = false;
let networkConnected = false;

const listeners = new Set<() => void>();
const networkListeners = new Set<() => void>();

function setState(next: VMState) {
  state = next;
  listeners.forEach((fn) => fn());
}

export function getVMState(): VMState {
  return state;
}

export function subscribeVM(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function notifyNetwork() {
  networkListeners.forEach((fn) => fn());
}

function setNetworkState(patch: Partial<NetworkState>) {
  networkState = { ...networkState, ...patch };
  notifyNetwork();
}

function resetNetworkState(enabled: boolean) {
  networkState = enabled
    ? {
        phase: 'starting',
        loginUrl: null,
        ip: null,
        exitNode: false,
        detail: 'Waiting for the VM to start',
      }
    : { phase: 'off', loginUrl: null, ip: null, exitNode: false, detail: '' };
  notifyNetwork();
}

export function getNetworkState(): NetworkState {
  return networkState;
}

export function subscribeNetwork(fn: () => void): () => void {
  networkListeners.add(fn);
  return () => {
    networkListeners.delete(fn);
  };
}

/** True only when the user turned networking on in Settings. Default is off. */
export function isNetworkEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { networkEnabled?: unknown };
    return parsed.networkEnabled === true;
  } catch {
    return false;
  }
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const TAILSCALE_STATE_NAME: Record<number, string> = {
  0: 'NoState',
  1: 'InUseOtherUser',
  2: 'NeedsLogin',
  3: 'NeedsMachineAuth',
  4: 'Stopped',
  5: 'Starting',
  6: 'Running',
};

function onLoginUrl(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Unexpected login URL scheme');
    }
    setNetworkState({
      phase: 'authorize',
      loginUrl: parsed.href,
      detail: 'Open the login link and approve this machine.',
    });
  } catch (err) {
    setNetworkState({
      phase: 'error',
      loginUrl: null,
      detail: `Could not read the Tailscale login link: ${errorText(err)}`,
    });
  }
}

function onNetworkState(code: number) {
  console.debug(`[cheerpx net] state=${code} (${TAILSCALE_STATE_NAME[code] ?? 'unknown'})`);
  switch (code) {
    case 2: // NeedsLogin
      if (networkState.phase === 'starting' && !networkState.loginUrl) {
        setNetworkState({ detail: 'Waiting for the Tailscale login link' });
      }
      break;
    case 3: // NeedsMachineAuth
      setNetworkState({
        phase: 'approving',
        detail: 'Waiting for device approval in the Tailscale admin console',
      });
      break;
    case 4: // Stopped
      if (networkAttempting || networkConnected) {
        networkAttempting = false;
        networkConnected = false;
        setNetworkState({
          phase: 'error',
          detail: 'Tailscale stopped before this VM connected.',
        });
      }
      break;
    case 5: // Starting
      if (!networkConnected && !networkState.loginUrl && networkState.phase !== 'error') {
        setNetworkState({ phase: 'starting' });
      }
      break;
    case 6: // Running
      networkAttempting = false;
      networkConnected = true;
      if (networkState.phase !== 'online') {
        setNetworkState({ phase: 'online', detail: '' });
      }
      break;
  }
}

function onNetmapUpdate(map: unknown) {
  netmapReceived(map);
}

function netmapReceived(map: unknown) {
  const data = map as {
    self?: { addresses?: unknown };
    peers?: Array<{ exitNode?: unknown }>;
  } | null;
  const rawAddresses = data?.self?.addresses;
  const first = Array.isArray(rawAddresses) ? rawAddresses[0] : null;
  const ip = typeof first === 'string' && first.length > 0 ? first : networkState.ip;
  const peers = Array.isArray(data?.peers) ? data.peers : [];
  const exitNode = peers.some((peer) => peer?.exitNode === true);
  networkAttempting = false;
  networkConnected = true;
  setNetworkState({ phase: 'online', ip: ip ?? null, exitNode, detail: '' });
}

/**
 * Start the interactive Tailscale login. The login link arrives through
 * loginUrlCb; the node joins the tailnet after the user approves it.
 * Used once per VM boot because CheerpX starts the network only once.
 */
export async function startNetwork(): Promise<void> {
  if (!cx || !networkConfigured) {
    setNetworkState({
      phase: 'error',
      detail: 'The VM did not start with networking enabled. Turn networking off, then on again.',
    });
    return;
  }
  if (networkLoginStarted) return;
  networkLoginStarted = true;
  networkAttempting = true;
  setNetworkState({
    phase: 'starting',
    loginUrl: null,
    ip: null,
    exitNode: false,
    detail: 'Starting Tailscale',
  });
  try {
    await cx.networkLogin();
  } catch (err) {
    networkAttempting = false;
    setNetworkState({
      phase: 'error',
      detail: `Could not start Tailscale: ${errorText(err)}`,
    });
  }
}

function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

async function writeWelcomeFile() {
  if (!cx) return;
  try {
    const readmeB64 = encodeBase64(WELCOME);
    // A small ~/.bash_profile sets a readable root prompt. Both files are
    // rewritten each boot so their text follows this app version. They only
    // reuse existing inodes, so this does not add extra disk blocks.
    const profile = `. ~/.profile\nexport PS1='root@debian:\\w\\$ '\n`;
    const profileB64 = encodeBase64(profile);
    const script = [
      `printf '%s' '${readmeB64}' | base64 -d > ${HOME}/README.txt`,
      `printf '%s' '${profileB64}' | base64 -d > ${HOME}/.bash_profile`,
    ].join('; ');
    await cx.run('/bin/bash', ['-c', script], SHELL_OPTS);
  } catch {
    // Missing starter files should never stop the VM from starting.
  }
}

async function boot(myGeneration: number): Promise<void> {
  const networkEnabled = isNetworkEnabled();
  resetNetworkState(networkEnabled);

  setState({ status: 'booting', detail: 'Loading the CheerpX engine' });
  const CheerpX: any = await import(/* @vite-ignore */ CX_URL);
  if (myGeneration !== generation) return;

  setState({ status: 'booting', detail: 'Connecting to the Debian disk image' });
  let blockDevice: any;
  try {
    blockDevice = await CheerpX.CloudDevice.create(DISK_WSS);
  } catch {
    blockDevice = await CheerpX.CloudDevice.create(DISK_HTTPS);
  }
  if (myGeneration !== generation) return;

  cache = await CheerpX.IDBDevice.create(CACHE_ID);
  const overlay = await CheerpX.OverlayDevice.create(blockDevice, cache);
  if (myGeneration !== generation) return;

  setState({
    status: 'booting',
    detail: networkEnabled
      ? 'Starting Debian GNU/Linux 12 (bookworm) with Tailscale'
      : 'Starting Debian GNU/Linux 12 (bookworm)',
  });
  const mounts = [
    { type: 'ext2', path: '/', dev: overlay },
    { type: 'devs', path: '/dev' },
    { type: 'devpts', path: '/dev/pts' },
    { type: 'proc', path: '/proc' },
    { type: 'sys', path: '/sys' },
  ];
  const networkInterface = networkEnabled
    ? {
        loginUrlCb: onLoginUrl,
        stateUpdateCb: onNetworkState,
        netmapUpdateCb: onNetmapUpdate,
      }
    : undefined;
  networkConfigured = networkEnabled;
  cx = await CheerpX.Linux.create(
    networkInterface ? { mounts, networkInterface } : { mounts },
  );
  if (myGeneration !== generation) return;

  shellStarted = false;
  await writeWelcomeFile();
  if (myGeneration !== generation) return;
  setState({ status: 'ready', detail: '' });

  if (networkEnabled) {
    void startNetwork();
  }
}

export function ensureVM(): Promise<void> {
  if (state.status === 'ready') return Promise.resolve();
  if (bootPromise) return bootPromise;
  const myGeneration = generation;
  bootPromise = boot(myGeneration).catch((err: unknown) => {
    bootPromise = null;
    if (myGeneration === generation) {
      setState({ status: 'error', detail: errorText(err) });
    }
    throw err;
  });
  return bootPromise;
}

async function runShellLoop(myGeneration: number) {
  while (myGeneration === generation && cx) {
    try {
      await cx.run('/bin/bash', ['--login'], SHELL_OPTS);
    } catch (err) {
      if (myGeneration === generation) {
        const message = errorText(err);
        writer?.(new TextEncoder().encode(`\r\n[shell error] ${message}\r\n`));
      }
      return;
    }
    // If the user runs `exit`, open a fresh login shell like WebVM does.
    await sleep(150);
  }
}

export interface AttachOptions {
  write: (data: Uint8Array) => void;
  cols: number;
  rows: number;
}

export function attachTerminal({ write, cols, rows }: AttachOptions): () => void {
  if (!cx) return () => {};
  writer = write;

  const localWriter = write;
  const keySender = cx.setCustomConsole(
    (buf: Uint8Array, vt: number) => {
      if (vt !== 1 || !writer) return;
      writer(buf);
    },
    Math.max(20, cols),
    Math.max(6, rows),
  );
  sendKey = keySender;

  if (shellStarted) {
    // The shell kept running while the window was closed. Ctrl+L redraws the
    // prompt on the new console.
    try {
      keySender(12);
    } catch {
      // Ignore: the prompt still accepts input.
    }
  } else {
    shellStarted = true;
    void runShellLoop(generation);
  }

  return () => {
    if (writer === localWriter) writer = null;
  };
}

export function sendInput(text: string) {
  if (!sendKey) return;
  for (let i = 0; i < text.length; i++) {
    sendKey(text.charCodeAt(i));
  }
}

/** Erase the browser-side disk overlay and reload into a clean VM. */
export async function resetVM(): Promise<void> {
  generation += 1;
  bootPromise = null;
  cx = null;
  writer = null;
  sendKey = null;
  shellStarted = false;
  networkConfigured = false;
  networkLoginStarted = false;
  networkAttempting = false;
  networkConnected = false;
  resetNetworkState(false);
  try {
    if (cache) await cache.reset();
  } catch {
    // The reload still gives a clean state if the cache was not created yet.
  }
  window.location.reload();
}
