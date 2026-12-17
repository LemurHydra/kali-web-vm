/**
 * Real Linux VM in the browser, powered by CheerpX.
 *
 * This module boots a real Debian GNU/Linux 12 (bookworm) i386 userland on an
 * emulated x86 Linux kernel. Real binaries (bash, coreutils, gcc, python3,
 * git, vim, curl ...) run inside the tab. The root disk is streamed from
 * Leaning Technologies' CloudDevice and all changes are kept in IndexedDB, so
 * files survive reloads.
 *
 * Networking is optional and off by default. The VM always gets a routing
 * network: 127.0.0.0/8 goes to a loopback StreamNetwork, and everything else
 * goes to an offline stub that refuses TCP at once and answers DNS queries
 * with REFUSED, so curl and apt fail in about a second instead of
 * hanging while the network is off. When the user turns networking on, a
 * Tailscale network is attached to the same router and the VM connects
 * through the user's tailnet. Internet access (curl, apt) needs an exit node
 * in that tailnet.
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
let CheerpX: any = null;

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

// Always-on routing network: loopback for 127.0.0.0/8, an offline stub for
// everything else until Tailscale takes over.
let router: any = null;
let loopback: any = null;
let offlineStub: any = null;
let tailscaleNetwork: any = null;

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

/**
 * Socket that fails to open. The CheerpX network backend treats a failed open
 * as a refused connection, so the guest sees ECONNREFUSED instead of waiting.
 */
function refusedSocket() {
  const opened = Promise.reject(new Error('Socket refused'));
  opened.catch(() => {});
  return {
    opened,
    closed: Promise.resolve(),
    close() {
      return Promise.resolve();
    },
    delete() {},
  };
}

/** A DNS answer with the response bit set and rcode 5 (REFUSED). */
function dnsRefusedReply(query: Uint8Array): Uint8Array {
  if (query.length < 12) return new Uint8Array(0);
  const reply = query.slice();
  // QR = 1 (response), keep opcode and RD, rcode = 5 (refused)
  reply[2] = (query[2] & 0x79) | 0x80;
  reply[3] = (query[3] & 0xf0) | 0x05;
  // No answers or authority records
  reply[6] = 0;
  reply[7] = 0;
  reply[8] = 0;
  reply[9] = 0;
  reply[10] = 0;
  reply[11] = 0;
  return reply;
}

/**
 * Network used while the VM is offline. TCP and servers fail at once. UDP
 * answers a DNS query with REFUSED, so the resolver fails fast instead of
 * waiting for a timeout. Other datagrams are dropped.
 */
function createOfflineNetwork() {
  const ANY = '0.0.0.0';
  return {
    TCPSocket() {
      return refusedSocket();
    },
    TCPServerSocket(localAddress: string) {
      // Servers on every address are left to the loopback network.
      if (String(localAddress) === ANY) return null;
      return refusedSocket();
    },
    UDPSocket(options: { localAddress?: string; localPort?: number }) {
      let controller: ReadableStreamDefaultController<unknown> | null = null;
      let closedResolve: (() => void) | null = null;
      let closed = false;
      const opened = Promise.resolve({
        localAddress: options?.localAddress ?? ANY,
        localPort: options?.localPort ?? 0,
        readable: new ReadableStream({
          start(c: ReadableStreamDefaultController<unknown>) {
            controller = c;
          },
        }),
        writable: new WritableStream({
          write(msg: unknown) {
            if (closed || !controller) return;
            const data = (msg as { data?: Uint8Array } | null)?.data;
            const remotePort = (msg as { remotePort?: number } | null)?.remotePort;
            const remoteAddress = String((msg as { remoteAddress?: string } | null)?.remoteAddress ?? '');
            if (!(data instanceof Uint8Array) || data.length === 0) return;
            // DNS is UDP port 53. Answer refused so resolvers fail fast.
            if (remotePort === 53 || remotePort === 5353) {
              try {
                controller.enqueue({
                  data: dnsRefusedReply(data),
                  remoteAddress,
                  remotePort: remotePort ?? 53,
                });
              } catch {
                // Stream already closed.
              }
            }
          },
        }),
      });
      const closedPromise = new Promise<void>((resolve) => {
        closedResolve = resolve;
      });
      return {
        opened,
        closed: closedPromise,
        close() {
          if (closed) return Promise.resolve();
          closed = true;
          try {
            controller?.close();
          } catch {
            // Already closed.
          }
          closedResolve?.();
          return Promise.resolve();
        },
        delete() {},
      };
    },
    up() {
      return Promise.resolve();
    },
  };
}

/**
 * Build the always-on router: loopback for 127.0.0.0/8 and the offline stub
 * for every other address until Tailscale reports Running.
 */
async function createRouter(CheerpX: any): Promise<void> {
  loopback = await CheerpX.StreamNetwork({});
  offlineStub = createOfflineNetwork();
  router = await CheerpX.RoutingNetwork({
    networks: [loopback, offlineStub],
    route: (_protocol: string, address: string) =>
      String(address).startsWith('127.')
        ? loopback
        : tailscaleNetwork && networkConnected
          ? tailscaleNetwork
          : offlineStub,
  });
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
      // Hand non-loopback traffic to Tailscale now that it is running. Before
      // Running (sign-in, approval) the route still picks the offline stub, so
      // DNS and connects fail at once instead of hanging.
      if (router && tailscaleNetwork) {
        try {
          router.addNetwork(tailscaleNetwork);
        } catch {
          // Already attached.
        }
      }
      // Running means the node is logged in and the tailnet is up. The
      // netmap callback normally follows with the IP and exit node.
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
 * Start the interactive Tailscale login. The CheerpX Tailscale network is
 * created, added to the router, and started; the login link arrives through
 * loginUrlCb and the node joins the tailnet after the user approves it. Once
 * it reports Running, the router sends non-loopback traffic to it. Started
 * once per VM boot, because a CheerpX network stack is only started once.
 */
export async function startNetwork(): Promise<void> {
  if (!cx || !networkConfigured || !router) {
    setNetworkState({
      phase: 'error',
      detail: 'The VM did not start with networking enabled. Turn networking off, then on again.',
    });
    return;
  }
  if (networkLoginStarted) return;
  networkLoginStarted = true;
  networkAttempting = true;
  networkConnected = false;
  setNetworkState({
    phase: 'starting',
    loginUrl: null,
    ip: null,
    exitNode: false,
    detail: 'Starting Tailscale',
  });
  try {
    const options = {
      loginUrlCb: onLoginUrl,
      stateUpdateCb: onNetworkState,
      netmapUpdateCb: onNetmapUpdate,
    };
    const stack = await CheerpX.TailscaleNetwork(options);
    tailscaleNetwork = stack;
    // up() starts the stack. It resolves only when the stack stops, so do not
    // await it; rejections are reported as a connection problem.
    Promise.resolve(stack.up()).catch((err: unknown) => {
      if (tailscaleNetwork !== stack) return;
      tailscaleNetwork = null;
      networkAttempting = false;
      networkConnected = false;
      setNetworkState({
        phase: 'error',
        detail: `Tailscale stopped: ${errorText(err)}`,
      });
    });
  } catch (err) {
    tailscaleNetwork = null;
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
  CheerpX = await import(/* @vite-ignore */ CX_URL);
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
  // The VM always gets a routing network. Without Tailscale it sends
  // non-loopback traffic to the offline stub, which fails fast.
  await createRouter(CheerpX);
  if (myGeneration !== generation) return;
  networkConfigured = networkEnabled;
  cx = await CheerpX.Linux.create({ mounts, networkInterface: router });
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
  router = null;
  loopback = null;
  offlineStub = null;
  tailscaleNetwork = null;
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
