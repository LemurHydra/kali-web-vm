/**
 * Real Linux VM in the browser, powered by CheerpX.
 *
 * This module boots a real Debian GNU/Linux 12 (bookworm) i386 userland on an
 * emulated x86 Linux kernel. Real binaries (bash, coreutils, gcc, python3,
 * git, vim, curl ...) run inside the tab. The root disk is streamed from
 * Leaning Technologies' CloudDevice and all changes are kept in IndexedDB, so
 * files survive reloads. No network card is attached.
 */

const CX_URL = 'https://cxrtnc.leaningtech.com/1.5.4/cx.esm.js';
const DISK_WSS = 'wss://disks.webvm.io/debian_bookworm_10122026.ext2';
const DISK_HTTPS = 'https://disks.webvm.io/debian_bookworm_10122026.ext2';
const CACHE_ID = 'linux-web-vm-disk-v1';

const HOME = '/home/user';

const SHELL_ENV = [
  `HOME=${HOME}`,
  'TERM=xterm-256color',
  'USER=user',
  'LOGNAME=user',
  'SHELL=/bin/bash',
  'EDITOR=vim',
  'PAGER=cat',
  'LANG=C.UTF-8',
  'LC_ALL=C',
];

const SHELL_OPTS = {
  env: SHELL_ENV,
  cwd: HOME,
  uid: 1000,
  gid: 1000,
};

const WELCOME = `Welcome to your Debian GNU/Linux 12 (bookworm) VM.

This is a real Linux userland running in your browser tab.
Real bash, coreutils, Python 3, gcc, git, vim and curl all run here.

  Home:     /home/user
  Disk:     saved in this browser (IndexedDB)
  Network:  none attached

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

const listeners = new Set<() => void>();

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

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
    // A small ~/.bash_profile sets a readable prompt. It only uses local
    // bytes, so a normal boot does not depend on extra disk blocks.
    const profile = `. ~/.profile\nexport PS1='user@debian:\\w\\$ '\n`;
    const profileB64 = encodeBase64(profile);
    const script = [
      `[ -f ${HOME}/README.txt ] || printf '%s' '${readmeB64}' | base64 -d > ${HOME}/README.txt`,
      `[ -f ${HOME}/.bash_profile ] || printf '%s' '${profileB64}' | base64 -d > ${HOME}/.bash_profile`,
    ].join('; ');
    await cx.run('/bin/bash', ['-c', script], SHELL_OPTS);
  } catch {
    // Missing starter files should never stop the VM from starting.
  }
}

async function boot(myGeneration: number): Promise<void> {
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

  setState({ status: 'booting', detail: 'Starting Debian GNU/Linux 12 (bookworm)' });
  cx = await CheerpX.Linux.create({
    mounts: [
      { type: 'ext2', path: '/', dev: overlay },
      { type: 'devs', path: '/dev' },
      { type: 'devpts', path: '/dev/pts' },
      { type: 'proc', path: '/proc' },
      { type: 'sys', path: '/sys' },
    ],
  });
  if (myGeneration !== generation) return;

  shellStarted = false;
  await writeWelcomeFile();
  if (myGeneration !== generation) return;
  setState({ status: 'ready', detail: '' });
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
  try {
    if (cache) await cache.reset();
  } catch {
    // The reload still gives a clean state if the cache was not created yet.
  }
  window.location.reload();
}
