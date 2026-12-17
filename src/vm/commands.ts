import {
  cloneFs,
  fileSize,
  getNode,
  getParent,
  listDir,
  pathBase,
  putFile,
  resolvePath,
} from './filesystem';
import { LOCAL_USER, TARGET_HOST, TARGET_IP, VM_IP, GW_IP } from './lab';
import type { MissionId, PacketSeed, PrintedLine, FsNode, Tone } from './types';

const VM_BOOT = Date.now();
const VALUE_FLAGS = new Set(['-p', '--top-ports', '-oN', '-oX', '-oA', '-e', '--script', '--exclude-ports']);
const PACKAGES = [
  'nmap',
  'gobuster',
  'john',
  'curl',
  'openssh-client',
  'wordlists',
  'seclists',
  'git',
  'python3',
  'wireshark',
];

export interface ExecContext {
  fs: FsNode;
  cwd: string;
  home: string;
  user: string;
  hostname: string;
  remote: boolean;
  cracked: boolean;
  completed: MissionId[];
  history: string[];
}

export interface SshRequest {
  user: string;
  host: string;
}

export interface ExecResult {
  lines: PrintedLine[];
  fs?: FsNode;
  cwd?: string;
  cracked?: boolean;
  newMissions?: MissionId[];
  clear?: boolean;
  network?: PacketSeed[];
  ssh?: SshRequest;
  exitSession?: boolean;
}

export const SUPPORTED_COMMANDS = [
  'help',
  'clear',
  'ls',
  'cd',
  'pwd',
  'cat',
  'head',
  'wc',
  'tree',
  'grep',
  'find',
  'file',
  'mkdir',
  'touch',
  'rm',
  'echo',
  'whoami',
  'id',
  'hostname',
  'uname',
  'date',
  'uptime',
  'neofetch',
  'ifconfig',
  'ip',
  'ping',
  'history',
  'man',
  'sudo',
  'apt',
  'curl',
  'nmap',
  'gobuster',
  'john',
  'ssh',
  'exit',
];

const HELP: Array<[string, Array<[string, string]>]> = [
  [
    'Files',
    [
      ['ls [-la] [path]', 'List directory contents'],
      ['cd [path]', 'Change directory'],
      ['pwd', 'Print the working directory'],
      ['cat <file>', 'Print a file'],
      ['head [-n N] <file>', 'Print the first lines of a file'],
      ['wc [-lwc] <file>', 'Count lines, words and bytes'],
      ['tree [path]', 'Show a directory tree'],
      ['grep [-in] <pattern> <file>', 'Search inside a file'],
      ['find [path] [-name pattern]', 'Find files by name'],
      ['file <path>', 'Describe a file'],
      ['mkdir [-p] <dir>', 'Create a directory'],
      ['touch <file>', 'Create an empty file'],
      ['rm [-rf] <path>', 'Remove a file or directory'],
      ['echo <text> [> file]', 'Print text or write it to a file'],
      ['clear', 'Clear the terminal'],
    ],
  ],
  [
    'System',
    [
      ['whoami / id', 'Show the current user'],
      ['hostname / uname -a', 'Show host and kernel details'],
      ['date / uptime', 'Show time and uptime'],
      ['neofetch', 'Show system info with ASCII art'],
      ['ifconfig / ip a', 'Show network interfaces'],
      ['ping [-c N] <host>', 'Send ICMP echo requests'],
      ['history', 'Show command history'],
      ['man <command>', 'Show a quick manual page'],
      ['sudo <command>', 'Run a command as root'],
      ['apt update | apt install <pkg>', 'Simulated package manager'],
      ['exit', 'Close an SSH session'],
    ],
  ],
  [
    'Network and lab tools',
    [
      ['nmap [-sV] <target>', 'Scan ports on a host'],
      ['gobuster dir -u <url> -w <wordlist>', 'Enumerate web directories'],
      ['curl [-I] <url>', 'Fetch a URL from the web target'],
      ['john --wordlist=<list> <file>', 'Crack password hashes'],
      ['ssh <user>@<host>', 'Open a secure shell session'],
    ],
  ],
];

const MAN_PAGES: Record<string, string[]> = {
  ls: ['ls - list directory contents', 'Usage: ls [-l] [-a] [path]', '  -l  long format    -a  include hidden entries'],
  cd: ['cd - change the working directory', 'Usage: cd [path]', '  With no path, cd returns to your home directory.'],
  cat: ['cat - print a file to the terminal', 'Usage: cat <file> [file...]'],
  head: ['head - print the first lines of a file', 'Usage: head [-n N] <file>'],
  wc: ['wc - count lines, words and bytes', 'Usage: wc [-l] [-w] [-c] <file>'],
  grep: ['grep - search text in files', 'Usage: grep [-i] [-n] <pattern> <file>', '  -i  ignore case    -n  show line numbers'],
  find: ['find - search for files', 'Usage: find [path] [-name pattern]'],
  file: ['file - identify a file type', 'Usage: file <path>'],
  mkdir: ['mkdir - create directories', 'Usage: mkdir [-p] <path>', '  -p  create missing parent directories'],
  touch: ['touch - create an empty file', 'Usage: touch <path>'],
  rm: ['rm - remove files and directories', 'Usage: rm [-r] [-f] <path>', '  -r  recurse into directories    -f  ignore missing files'],
  echo: ['echo - print text', 'Usage: echo <text>', '  Use "> file" to overwrite a file or ">> file" to append.'],
  clear: ['clear - clear the terminal screen', 'Usage: clear'],
  man: ['man - show a quick manual page', 'Usage: man <command>'],
  sudo: ['sudo - run a command as root', 'Usage: sudo <command>', '  This simulated guest allows passwordless sudo.'],
  apt: ['apt - simulated package manager', 'Usage: apt update | apt upgrade | apt install <package>'],
  ping: ['ping - send ICMP echo requests', 'Usage: ping [-c count] <host>'],
  ip: ['ip - show network interfaces', 'Usage: ip a', '  Shorthand for ip address.'],
  ifconfig: ['ifconfig - show network interfaces', 'Usage: ifconfig'],
  history: ['history - show entered commands', 'Usage: history'],
  curl: ['curl - transfer data from a URL', 'Usage: curl [-I] [-s] <url>', '  -I  fetch headers only', '  -s  silent mode'],
  nmap: ['nmap - network port scanner', 'Usage: nmap [-sV] [-p ports] <target>', '  -sV  probe service versions', '  Target for this lab: lab.target (10.10.14.23)'],
  gobuster: ['gobuster - directory and file brute forcing', 'Usage: gobuster dir -u <url> -w <wordlist>', '  Example wordlist: /usr/share/wordlists/dirb/common.txt'],
  john: ['john - the Ripper, an offline password cracker', 'Usage: john --wordlist=<list> <hashfile>', '       john --show <hashfile>', '  Hash file for this lab: ~/hashes.txt', '  Wordlist for this lab: /usr/share/wordlists/rockyou.txt'],
  ssh: ['ssh - OpenSSH remote login client', 'Usage: ssh [user@]host', '  Target for this lab: j.doe@lab.target (password from john)'],
  exit: ['exit - close an SSH session', 'Usage: exit'],
  neofetch: ['neofetch - show system information', 'Usage: neofetch'],
  tree: ['tree - list contents in a tree', 'Usage: tree [path]'],
  uname: ['uname - print system information', 'Usage: uname [-a] [-r] [-m]'],
  whoami: ['whoami - print the current user name', 'Usage: whoami'],
  id: ['id - print user and group ids', 'Usage: id'],
  hostname: ['hostname - print the host name', 'Usage: hostname'],
  date: ['date - print the system date and time', 'Usage: date'],
  uptime: ['uptime - tell how long the system has been running', 'Usage: uptime'],
};

const NEOFETCH_ART = [
  '       _,met$$$$$gg.',
  '    ,g$$$$$$$$$$$$$$$P.',
  '  ,g$$P"     """Y$$.".',
  ' ,$$P\'              `$$$.',
  "',$$P       ,ggs.     `$$b:",
  "`d$$'     ,$P\"'   .    $$$",
  ' $$P      d$\'     ,    $$P',
  " $$:      $$.   -    ,d$$'",
  " $$;      Y$b._   _,d$P'",
  " Y$$.    `.`\"Y$$$$P\"'",
  '  `$$b      "-.__',
  '   `Y$$b',
  '    `$$b.',
  '      `Y$$.',
  '        `$$b.',
  '          `Y$$b.',
  '             `"Y$b._',
  '                 `"""',
];

const GATEWAY_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>LAB-07 | Internal Gateway</title>
  <meta name="robots" content="noindex">
</head>
<body>
  <h1>Internal Gateway</h1>
  <p>Authorized staff only. Employees: connect through the VPN portal.</p>
  <!-- TODO(ops): retire the legacy /backup route before the audit -->
</body>
</html>`;

const ROBOTS_TXT = `User-agent: *
Disallow: /backup
# staging panel: /admin
`;

const BACKUP_HTML = `<!doctype html>
<html lang="en">
<head><title>Index of /backup/</title></head>
<body>
  <h1>Index of /backup/</h1>
  <pre>
    <a href="../">../</a>
    <a href="db-2026-11-03.sql.gz">db-2026-11-03.sql.gz</a>     03-Nov-2026 02:14   48M
    <a href="notes.txt">notes.txt</a>                 03-Nov-2026 02:15   212
  </pre>
</body>
</html>`;

const BACKUP_NOTES = `Backup checklist — rotate service credentials.

j.doe: password still lives in the old shadow hash dump.
       See ~/hashes.txt on the analyst workstation.
`;

const ADMIN_HTML = `<!doctype html>
<html lang="en">
<head><title>Admin panel · LAB-07</title></head>
<body>
  <h1>Gateway admin</h1>
  <p>This panel is read-only. Shell access lives on port 22.</p>
  <form method="post" action="/admin/login.php">
    <input name="user" placeholder="user"> <input name="pass" type="password" placeholder="password">
    <button>Sign in</button>
  </form>
</body>
</html>`;

function line(text = '', tone?: Tone, delay?: number): PrintedLine {
  return delay ? { text, tone, delay } : { text, tone };
}

export function tokenize(input: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\\' && quote === '"' && i + 1 < input.length) cur += input[++i];
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function parseRedirection(input: string): { command: string; op: '>' | '>>'; target: string } | null {
  let quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '>') {
      const op = input[i + 1] === '>' ? '>>' : '>';
      const command = input.slice(0, i).trim();
      const target = input.slice(i + op.length).trim().replace(/^["']|["']$/g, '');
      if (!command || !target) return null;
      return { command, op, target };
    }
  }
  return null;
}

function looksLikeIp(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

function isTarget(host: string): boolean {
  const h = host.toLowerCase();
  return h === TARGET_HOST || h === TARGET_IP || h === `www.${TARGET_HOST}`;
}

function shellDate(d = new Date()): string {
  return d
    .toUTCString()
    .replace(/^(\w+), (\d+) (\w+) (\d+) (\d+:\d+:\d+) GMT$/, '$1 $3 $2 $5 UTC $4');
}

function shellQuoteList(names: string[]): string {
  return names.join('  ');
}

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

function parseNmapTarget(args: string[]): string | null {
  for (let i = 0; i < args.length; i++) {
    const t = args[i];
    if (t.startsWith('-')) {
      if (VALUE_FLAGS.has(t)) i++;
      continue;
    }
    return t;
  }
  return null;
}

function usageError(lines: PrintedLine[], text: string, hint: string): PrintedLine[] {
  lines.push(line(text, 'danger'));
  lines.push(line(hint, 'dim'));
  return lines;
}

export function executeCommand(rawInput: string, ctx: ExecContext): ExecResult {
  const raw = rawInput.trim();
  const result: ExecResult = { lines: [] };
  const lines = result.lines;
  const network: PacketSeed[] = [];
  const earned: MissionId[] = [];
  const award = (id: MissionId) => {
    if (!ctx.completed.includes(id) && !earned.includes(id)) {
      earned.push(id);
      result.newMissions = [...earned];
    }
  };

  if (!raw) return result;

  // Redirection: echo ... > file / >> file
  const redir = parseRedirection(raw);
  if (redir) {
    const redirTokens = tokenize(redir.command);
    if (redirTokens[0] === 'echo') {
      const text = redirTokens.slice(1).join(' ');
      const target = resolvePath(ctx.cwd, redir.target, ctx.home);
      if (target === '/root' || target.startsWith('/root/')) {
        lines.push(line(`bash: ${redir.target}: Permission denied`, 'danger'));
      } else if (target === '/') {
        lines.push(line(`bash: ${redir.target}: Is a directory`, 'danger'));
      } else {
        const nextFs = cloneFs(ctx.fs);
        const info = getParent(nextFs, target);
        if (!info || (info.parent.children[info.name] && info.parent.children[info.name].type === 'dir')) {
          lines.push(line(`bash: ${redir.target}: No such file or directory`, 'danger'));
        } else {
          putFile(nextFs, target, `${text}\n`, redir.op === '>>');
          result.fs = nextFs;
        }
      }
      return result;
    }
  }

  let tokens = tokenize(raw);
  if (!tokens.length) return result;

  // sudo is a prefix that unlocks the same simulated commands.
  if (tokens[0] === 'sudo') {
    tokens = tokens.slice(1);
    if (!tokens.length) {
      lines.push(line('usage: sudo [-l] <command> [arguments]', 'danger'));
      return result;
    }
    if (tokens[0] === '-l') {
      lines.push(line('Matching Defaults entries for kali on kali:'));
      lines.push(line('    env_reset, mail_badpass, secure_path=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'));
      lines.push(line(''));
      lines.push(line('User kali may run the following commands on kali:'));
      lines.push(line('    (ALL : ALL) NOPASSWD: ALL'));
      return result;
    }
    if (tokens[0] === 'su' || tokens[0] === '-i' || tokens[0] === '-s') {
      lines.push(line('su: root login is disabled in this simulated guest.', 'warn'));
      lines.push(line('Tip: sudo <command> runs individual commands with root rights here.', 'dim'));
      return result;
    }
  }

  const cmd = tokens[0];
  const args = tokens.slice(1);

  // Local lazy clone for mutating commands.
  let fs = ctx.fs;
  let cloned = false;
  const writable = (): FsNode => {
    if (!cloned) {
      fs = cloneFs(fs);
      cloned = true;
    }
    return fs;
  };
  const finishMutations = () => {
    if (cloned) result.fs = fs;
  };

  const pathInfo = (rawPath: string) => {
    const p = resolvePath(ctx.cwd, rawPath, ctx.home);
    const node = getNode(fs, p);
    const denied = p === '/root' || p.startsWith('/root/');
    return { p, node, denied };
  };

  switch (cmd) {
    case 'help': {
      if (args[0]) {
        if (MAN_PAGES[args[0]]) {
          for (const l of MAN_PAGES[args[0]]) lines.push(line(l === MAN_PAGES[args[0]][0] ? l : l, l.startsWith('Usage') ? 'accent' : 'default'));
        } else {
          lines.push(line(`No manual entry for ${args[0]}`, 'danger'));
        }
        return result;
      }
      lines.push(line('Kali Web VM · supported commands', 'heading'));
      lines.push(line('This is a simulated shell. Commands act on a private virtual file system.', 'dim'));
      for (const [group, entries] of HELP) {
        lines.push(line(''));
        lines.push(line(group, 'heading'));
        const width = Math.max(...entries.map(([c]) => c.length));
        for (const [usage, desc] of entries) {
          lines.push(line(`  ${usage.padEnd(width + 2)}${desc}`));
        }
      }
      lines.push(line(''));
      lines.push(line('Use Tab to complete commands and paths, ↑/↓ for history, Ctrl+L to clear.', 'dim'));
      return result;
    }

    case 'clear':
      return { ...result, clear: true };

    case 'whoami':
      lines.push(line(ctx.user));
      return result;

    case 'id':
      lines.push(
        line(
          ctx.remote
            ? 'uid=1001(j.doe) gid=1001(j.doe) groups=1001(j.doe),27(sudo)'
            : 'uid=1000(kali) gid=1000(kali) groups=1000(kali),4(adm),20(dialout),24(cdrom),25(floppy),27(sudo),29(audio),30(dip),44(video),46(plugdev),100(users),106(netdev),113(bluetooth),141(scanner),142(kaboxer)',
        ),
      );
      return result;

    case 'hostname':
      lines.push(line(ctx.hostname));
      return result;

    case 'uname': {
      const flags = new Set(args.join('').replace(/-/g, '').split(''));
      if (args.includes('-a') || args.includes('--all')) {
        lines.push(
          line(
            `Linux ${ctx.hostname} 6.12.9-amd64 #1 SMP PREEMPT_DYNAMIC Kali 6.12.9-1kali1 (2026-12-01) x86_64 GNU/Linux`,
          ),
        );
      } else if (flags.has('r')) {
        lines.push(line('6.12.9-amd64'));
      } else if (flags.has('m')) {
        lines.push(line('x86_64'));
      } else if (flags.has('n')) {
        lines.push(line(ctx.hostname));
      } else {
        lines.push(line('Linux'));
      }
      return result;
    }

    case 'date':
      lines.push(line(shellDate()));
      return result;

    case 'uptime': {
      const secs = Math.max(1, Math.floor((Date.now() - VM_BOOT) / 1000));
      const mins = Math.floor(secs / 60);
      const up = mins < 1 ? `${secs} sec` : mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
      const now = new Date().toUTCString().slice(17, 25);
      lines.push(line(` ${now} up ${up},  1 user,  load average: 0.08, 0.12, 0.09`));
      return result;
    }

    case 'pwd':
      lines.push(line(ctx.cwd));
      return result;

    case 'echo':
      lines.push(line(args.join(' ')));
      return result;

    case 'history': {
      if (!ctx.history.length) {
        lines.push(line('No commands yet. Try help.', 'dim'));
        return result;
      }
      ctx.history.forEach((entry, i) => lines.push(line(`${String(i + 1).padStart(4)}  ${entry}`)));
      return result;
    }

    case 'ls': {
      const flags = args.filter((a) => a.startsWith('-'));
      const paths = args.filter((a) => !a.startsWith('-'));
      const long = flags.some((f) => f.includes('l'));
      const all = flags.some((f) => f.includes('a'));
      const rawPath = paths[0] ?? '.';
      const { p, node, denied } = pathInfo(rawPath);
      if (denied) {
        lines.push(line(`ls: cannot open directory '${rawPath}': Permission denied`, 'danger'));
        return result;
      }
      if (!node) {
        lines.push(line(`ls: cannot access '${rawPath}': No such file or directory`, 'danger'));
        return result;
      }
      if (node.type === 'file') {
        lines.push(line(pathBase(p)));
        return result;
      }
      const entries = listDir(node, all);
      if (!long) {
        if (!entries.length) return result;
        lines.push(
          line(
            shellQuoteList(entries.map(([name, child]) => (child.type === 'dir' ? `${name}/` : name))),
          ),
        );
        return result;
      }
      lines.push(line(`total ${Math.max(4, entries.length * 4)}`));
      const owner = ctx.user;
      const stamp = 'Dec 17 09:41';
      for (const [name, child] of entries) {
        const isDir = child.type === 'dir';
        const perms = isDir ? 'drwxr-xr-x' : name.startsWith('.') ? '-rw-------' : '-rw-r--r--';
        const size = isDir ? 4096 : fileSize(child);
        lines.push(
          line(
            `${perms} ${isDir ? 2 : 1} ${owner.padEnd(5)} ${owner.padEnd(5)} ${String(size).padStart(7)} ${stamp} ${name}`,
            isDir ? 'accent' : undefined,
          ),
        );
      }
      return result;
    }

    case 'cd': {
      const rawPath = args[0] ?? ctx.home;
      const p = resolvePath(ctx.cwd, rawPath, ctx.home);
      if (p === '/root' || p.startsWith('/root/')) {
        lines.push(line(`bash: cd: ${rawPath}: Permission denied`, 'danger'));
        return result;
      }
      if (ctx.remote && !(p === ctx.home || p.startsWith(ctx.home + '/'))) {
        lines.push(line(`bash: cd: ${rawPath}: Permission denied`, 'danger'));
        return result;
      }
      const node = getNode(fs, p);
      if (!node) {
        lines.push(line(`bash: cd: ${rawPath}: No such file or directory`, 'danger'));
        return result;
      }
      if (node.type !== 'dir') {
        lines.push(line(`bash: cd: ${rawPath}: Not a directory`, 'danger'));
        return result;
      }
      result.cwd = p;
      return result;
    }

    case 'cat': {
      if (!args.length) {
        lines.push(line('cat: missing file operand', 'danger'));
        lines.push(line('Usage: cat <file> [file...]', 'dim'));
        return result;
      }
      for (const rawPath of args) {
        const { p, node, denied } = pathInfo(rawPath);
        if (denied) {
          lines.push(line(`cat: ${rawPath}: Permission denied`, 'danger'));
          continue;
        }
        if (!node) {
          lines.push(line(`cat: ${rawPath}: No such file or directory`, 'danger'));
          continue;
        }
        if (node.type === 'dir') {
          lines.push(line(`cat: ${rawPath}: Is a directory`, 'danger'));
          continue;
        }
        const content = node.content;
        if (content) {
          for (const l of content.replace(/\n$/, '').split('\n')) lines.push(line(l));
        }
        if (node.meta?.catNote) lines.push(line(node.meta.catNote, 'dim'));
        if (ctx.remote && pathBase(p) === 'flag.txt') award('vault');
      }
      return result;
    }

    case 'head': {
      let count = 10;
      const files: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-n') {
          count = parseInt(args[++i] ?? '10', 10);
        } else if (a.startsWith('-n')) {
          count = parseInt(a.slice(2), 10);
        } else if (!a.startsWith('-')) {
          files.push(a);
        }
      }
      if (!files.length) {
        lines.push(line('head: missing file operand', 'danger'));
        lines.push(line('Usage: head [-n N] <file>', 'dim'));
        return result;
      }
      count = Number.isFinite(count) && count > 0 ? Math.min(count, 500) : 10;
      const rawPath = files[0];
      const { node, denied } = pathInfo(rawPath);
      if (denied) {
        lines.push(line(`head: cannot open '${rawPath}' for reading: Permission denied`, 'danger'));
        return result;
      }
      if (!node) {
        lines.push(line(`head: cannot open '${rawPath}' for reading: No such file or directory`, 'danger'));
        return result;
      }
      if (node.type === 'dir') {
        lines.push(line(`head: error reading '${rawPath}': Is a directory`, 'danger'));
        return result;
      }
      for (const l of node.content.replace(/\n$/, '').split('\n').slice(0, count)) lines.push(line(l));
      return result;
    }

    case 'wc': {
      const flags = args.filter((a) => a.startsWith('-'));
      const files = args.filter((a) => !a.startsWith('-'));
      if (!files.length) {
        lines.push(line('wc: missing file operand', 'danger'));
        lines.push(line('Usage: wc [-l] [-w] [-c] <file>', 'dim'));
        return result;
      }
      const flagStr = flags.join('');
      const showLines = !flagStr || flagStr.includes('l');
      const showWords = !flagStr || flagStr.includes('w');
      const showBytes = !flagStr || flagStr.includes('c');
      for (const rawPath of files) {
        const { node, denied } = pathInfo(rawPath);
        if (denied) {
          lines.push(line(`wc: ${rawPath}: Permission denied`, 'danger'));
          continue;
        }
        if (!node) {
          lines.push(line(`wc: ${rawPath}: No such file or directory`, 'danger'));
          continue;
        }
        if (node.type === 'dir') {
          lines.push(line(`wc: ${rawPath}: Is a directory`, 'danger'));
          continue;
        }
        const content = node.content;
        const countLines = node.meta?.lines ?? (content ? content.replace(/\n$/, '').split('\n').length : 0);
        const countWords = content.trim() ? content.trim().split(/\s+/).length : 0;
        const countBytes = fileSize(node);
        const cols: string[] = [];
        if (showLines) cols.push(String(countLines).padStart(8));
        if (showWords) cols.push(String(countWords).padStart(8));
        if (showBytes) cols.push(String(countBytes).padStart(8));
        lines.push(line(`${cols.join(' ')} ${rawPath}`));
      }
      return result;
    }

    case 'tree': {
      const rawPath = args.find((a) => !a.startsWith('-')) ?? '.';
      const { node, denied } = pathInfo(rawPath);
      if (denied) {
        lines.push(line(`${rawPath}: Permission denied`, 'danger'));
        return result;
      }
      if (!node) {
        lines.push(line(`${rawPath}: No such file or directory`, 'danger'));
        return result;
      }
      lines.push(line(rawPath, 'accent'));
      if (node.type === 'file') return result;
      let dirCount = 0;
      let fileCount = 0;
      const walk = (current: FsNode, prefix: string, depth: number) => {
        if (current.type !== 'dir' || depth > 4) return;
        const entries = listDir(current, args.includes('-a'));
        entries.forEach(([name, child], i) => {
          const last = i === entries.length - 1;
          const connector = last ? '└── ' : '├── ';
          if (child.type === 'dir') {
            dirCount++;
            lines.push(line(`${prefix}${connector}${name}`, 'accent'));
            walk(child, prefix + (last ? '    ' : '│   '), depth + 1);
          } else {
            fileCount++;
            lines.push(line(`${prefix}${connector}${name}`));
          }
        });
      };
      walk(node, '', 0);
      lines.push(line(''));
      lines.push(line(`${dirCount} directories, ${fileCount} files`, 'dim'));
      return result;
    }

    case 'grep': {
      let ignoreCase = false;
      let showNumbers = false;
      const rest: string[] = [];
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          if (a.includes('i')) ignoreCase = true;
          if (a.includes('n')) showNumbers = true;
        } else {
          rest.push(a);
        }
      }
      if (rest.length < 2) {
        lines.push(line('grep: usage: grep [-in] <pattern> <file>', 'danger'));
        return result;
      }
      const pattern = rest[0];
      const files = rest.slice(1);
      let re: RegExp;
      try {
        re = new RegExp(pattern, ignoreCase ? 'i' : '');
      } catch {
        lines.push(line(`grep: invalid pattern: ${pattern}`, 'danger'));
        return result;
      }
      for (const rawPath of files) {
        const { node, denied } = pathInfo(rawPath);
        if (denied) {
          lines.push(line(`grep: ${rawPath}: Permission denied`, 'danger'));
          continue;
        }
        if (!node) {
          lines.push(line(`grep: ${rawPath}: No such file or directory`, 'danger'));
          continue;
        }
        if (node.type === 'dir') {
          lines.push(line(`grep: ${rawPath}: Is a directory`, 'danger'));
          continue;
        }
        node.content.split('\n').forEach((text, i) => {
          if (re.test(text)) {
            const prefix = files.length > 1 ? `${rawPath}:` : '';
            lines.push(line(`${prefix}${showNumbers ? `${i + 1}:` : ''}${text}`));
          }
        });
      }
      return result;
    }

    case 'find': {
      let startRaw = '.';
      let namePattern: string | null = null;
      let ignoreCase = false;
      const rest: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-name' || a === '-iname') {
          namePattern = args[++i] ?? null;
          ignoreCase = a === '-iname';
        } else if (!a.startsWith('-')) {
          rest.push(a);
        }
      }
      if (rest.length) startRaw = rest[0];
      const { p, node, denied } = pathInfo(startRaw);
      if (denied) {
        lines.push(line(`find: '${startRaw}': Permission denied`, 'danger'));
        return result;
      }
      if (!node) {
        lines.push(line(`find: '${startRaw}': No such file or directory`, 'danger'));
        return result;
      }
      let re: RegExp | null = null;
      if (namePattern) {
        try {
          re = globToRegExp(namePattern);
        } catch {
          re = null;
        }
      }
      const prefix = startRaw.startsWith('/') ? '' : startRaw === '.' || startRaw === './' ? '.' : startRaw;
      const out: string[] = [];
      const visit = (current: FsNode, path: string, name: string) => {
        const shown = prefix === '' ? path : `${prefix}${path === p ? '' : path.slice(p.length)}` || prefix;
        const baseName = name || startRaw;
        if (!re) out.push(shown || '.');
        else {
          let match = false;
          if (re.test(baseName)) match = true;
          else if (ignoreCase) {
            try {
              match = new RegExp(re.source, 'i').test(baseName);
            } catch {
              match = false;
            }
          }
          if (match) out.push(shown || '.');
        }
        if (current.type === 'dir' && out.length < 300) {
          for (const [childName, child] of Object.entries(current.children)) {
            const childPath = path === '/' ? `/${childName}` : `${path}/${childName}`;
            visit(child, childPath, childName);
          }
        }
      };
      visit(node, p, pathBase(p));
      for (const l of out) lines.push(line(l));
      return result;
    }

    case 'file': {
      if (!args.length) {
        lines.push(line('file: missing file operand', 'danger'));
        return result;
      }
      for (const rawPath of args) {
        const { node, denied } = pathInfo(rawPath);
        if (denied) {
          lines.push(line(`${rawPath}: cannot open (Permission denied)`, 'danger'));
        } else if (!node) {
          lines.push(line(`${rawPath}: cannot open (No such file or directory)`, 'danger'));
        } else if (node.type === 'dir') {
          lines.push(line(`${rawPath}: directory`));
        } else if (!node.content) {
          lines.push(line(`${rawPath}: empty`));
        } else if (rawPath.endsWith('.json')) {
          lines.push(line(`${rawPath}: JSON text data`));
        } else if (rawPath.endsWith('.md')) {
          lines.push(line(`${rawPath}: Unicode text, UTF-8 text`));
        } else {
          lines.push(line(`${rawPath}: ASCII text`));
        }
      }
      return result;
    }

    case 'mkdir': {
      const parents = args.includes('-p');
      const targets = args.filter((a) => !a.startsWith('-'));
      if (!targets.length) {
        lines.push(line('mkdir: missing operand', 'danger'));
        return result;
      }
      for (const rawPath of targets) {
        const p = resolvePath(ctx.cwd, rawPath, ctx.home);
        if (p === '/root' || p.startsWith('/root/')) {
          lines.push(line(`mkdir: cannot create directory '${rawPath}': Permission denied`, 'danger'));
          continue;
        }
        if (ctx.remote && !(p === ctx.home || p.startsWith(ctx.home + '/'))) {
          lines.push(line(`mkdir: cannot create directory '${rawPath}': Permission denied`, 'danger'));
          continue;
        }
        if (p === '/') {
          lines.push(line(`mkdir: cannot create directory '/': File exists`, 'danger'));
          continue;
        }
        const rootFs = writable();
        const parts = p.split('/').filter(Boolean);
        let curPath = '';
        let ok = true;
        for (let i = 0; i < parts.length; i++) {
          curPath += '/' + parts[i];
          const existing = getNode(rootFs, curPath);
          const last = i === parts.length - 1;
          if (existing) {
            if (existing.type === 'file') {
              lines.push(line(`mkdir: cannot create directory '${rawPath}': File exists`, 'danger'));
              ok = false;
              break;
            }
            if (last && !parents) {
              lines.push(line(`mkdir: cannot create directory '${rawPath}': File exists`, 'danger'));
              ok = false;
              break;
            }
          } else {
            if (!last && !parents) {
              lines.push(line(`mkdir: cannot create directory '${rawPath}': No such file or directory`, 'danger'));
              ok = false;
              break;
            }
            const parent = getParent(rootFs, curPath);
            if (!parent) {
              ok = false;
              break;
            }
            parent.parent.children[parent.name] = { type: 'dir', children: {} };
          }
        }
        if (!ok) continue;
      }
      finishMutations();
      return result;
    }

    case 'touch': {
      if (!args.length) {
        lines.push(line('touch: missing file operand', 'danger'));
        return result;
      }
      for (const rawPath of args) {
        const p = resolvePath(ctx.cwd, rawPath, ctx.home);
        if (p === '/root' || p.startsWith('/root/')) {
          lines.push(line(`touch: cannot touch '${rawPath}': Permission denied`, 'danger'));
          continue;
        }
        if (p === '/') {
          lines.push(line(`touch: cannot touch '/': Is a directory`, 'danger'));
          continue;
        }
        if (ctx.remote && !(p === ctx.home || p.startsWith(ctx.home + '/'))) {
          lines.push(line(`touch: cannot touch '${rawPath}': Permission denied`, 'danger'));
          continue;
        }
        const rootFs = writable();
        const existing = getNode(rootFs, p);
        if (existing) continue;
        if (!putFile(rootFs, p, '')) {
          lines.push(line(`touch: cannot touch '${rawPath}': No such file or directory`, 'danger'));
        }
      }
      finishMutations();
      return result;
    }

    case 'rm': {
      const flagStr = args.filter((a) => a.startsWith('-')).join('');
      const recursive = flagStr.includes('r') || flagStr.includes('R');
      const force = flagStr.includes('f');
      const targets = args.filter((a) => !a.startsWith('-'));
      if (!targets.length) {
        if (!force) lines.push(line('rm: missing operand', 'danger'));
        return result;
      }
      for (const rawPath of targets) {
        const p = resolvePath(ctx.cwd, rawPath, ctx.home);
        if (p === '/' || p === ctx.home) {
          lines.push(line(`rm: it is dangerous to operate recursively on '${rawPath === '/' ? '/' : '~'}'`, 'danger'));
          lines.push(line('rm: use --no-preserve-root to override this failsafe (disabled in this lab)', 'dim'));
          continue;
        }
        if (p === '/root' || p.startsWith('/root/')) {
          lines.push(line(`rm: cannot remove '${rawPath}': Permission denied`, 'danger'));
          continue;
        }
        if (ctx.remote && !p.startsWith(ctx.home + '/')) {
          lines.push(line(`rm: cannot remove '${rawPath}': Permission denied`, 'danger'));
          continue;
        }
        const rootFs = writable();
        const node = getNode(rootFs, p);
        if (!node) {
          if (!force) lines.push(line(`rm: cannot remove '${rawPath}': No such file or directory`, 'danger'));
          continue;
        }
        if (node.type === 'dir' && !recursive) {
          lines.push(line(`rm: cannot remove '${rawPath}': Is a directory`, 'danger'));
          continue;
        }
        const info = getParent(rootFs, p);
        if (info) delete info.parent.children[info.name];
      }
      finishMutations();
      return result;
    }

    case 'neofetch': {
      for (const art of NEOFETCH_ART) lines.push(line(art, 'accent'));
      lines.push(line(''));
      const info: Array<[string, string]> = [
        ['OS', 'Kali GNU/Linux Rolling 2026.4 x86_64'],
        ['Host', 'WebVM (simulated guest)'],
        ['Kernel', '6.12.9-amd64'],
        ['Uptime', `${Math.max(1, Math.floor((Date.now() - VM_BOOT) / 60000))} mins`],
        ['Packages', '2431 (dpkg)'],
        ['Shell', 'zsh 5.9'],
        ['Resolution', '1600x900'],
        ['DE', 'Xfce 4.20 (simulated)'],
        ['Terminal', 'xfce4-terminal'],
        ['CPU', 'Virtual CPU (2) @ 2.60GHz'],
        ['Memory', '2148MiB / 4096MiB'],
      ];
      for (const [k, v] of info) {
        lines.push(line(`${k.padEnd(11)} ${v}`));
      }
      return result;
    }

    case 'ifconfig': {
      lines.push(line('eth0: flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500', 'heading'));
      lines.push(line(`        inet ${VM_IP}  netmask 255.255.255.0  broadcast 10.0.2.255`));
      lines.push(line('        inet6 fe80::a00:27ff:fe4e:66a1  prefixlen 64  scopeid 0x20<link>'));
      lines.push(line('        ether 08:00:27:4e:66:a1  txqueuelen 1000  (Ethernet)'));
      lines.push(line('        RX packets 1842  bytes 1420331 (1.3 MiB)'));
      lines.push(line('        TX packets 964  bytes 198204 (193.5 KiB)'));
      lines.push(line(''));
      lines.push(line('lo: flags=73<UP,LOOPBACK,RUNNING>  mtu 65536', 'heading'));
      lines.push(line('        inet 127.0.0.1  netmask 255.0.0.0'));
      lines.push(line('        inet6 ::1  prefixlen 128  scopeid 0x10<host>'));
      lines.push(line('        loop  txqueuelen 1000  (Local Loopback)'));
      return result;
    }

    case 'ip': {
      const sub = args[0] ?? 'a';
      if (sub === 'r' || sub === 'route') {
        lines.push(line(`default via ${GW_IP} dev eth0 proto dhcp src ${VM_IP} metric 100`));
        lines.push(line('10.0.2.0/24 dev eth0 proto kernel scope link src 10.0.2.15 metric 100'));
        lines.push(line('10.10.14.0/24 dev eth0 proto kernel scope link src 10.0.2.15 metric 200'));
        return result;
      }
      if (sub === 'a' || sub === 'addr' || sub === 'address') {
        lines.push(line('1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000', 'heading'));
        lines.push(line('    inet 127.0.0.1/8 scope host lo'));
        lines.push(line('       valid_lft forever preferred_lft forever'));
        lines.push(line('2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP group default qlen 1000', 'heading'));
        lines.push(line('    link/ether 08:00:27:4e:66:a1 brd ff:ff:ff:ff:ff:ff'));
        lines.push(line(`    inet ${VM_IP}/24 brd 10.0.2.255 scope global dynamic eth0`));
        lines.push(line('       valid_lft 84521sec preferred_lft 84521sec'));
        return result;
      }
      lines.push(line(`Object "${sub}" is unknown to this lab. Try: ip a`, 'danger'));
      return result;
    }

    case 'ping': {
      let count = 4;
      const targets: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-c') count = parseInt(args[++i] ?? '4', 10);
        else if (a.startsWith('-c')) count = parseInt(a.slice(2), 10);
        else if (!a.startsWith('-')) targets.push(a);
      }
      if (!targets.length) {
        lines.push(line('Usage: ping [-c count] <host>', 'danger'));
        return result;
      }
      count = Number.isFinite(count) && count > 0 ? Math.min(count, 10) : 4;
      const host = targets[0];
      if (isTarget(host)) {
        lines.push(line(`PING ${host} (${TARGET_IP}) 56(84) bytes of data.`, undefined, 250));
        for (let i = 1; i <= count; i++) {
          const ttl = 61 + (i % 3);
          const ms = (0.032 + i * 0.004 + (i % 2) * 0.01).toFixed(2).padStart(5, ' ');
          lines.push(line(`64 bytes from ${TARGET_IP}: icmp_seq=${i} ttl=${ttl} time=${ms} ms`, undefined, 280));
          network.push(
            { src: VM_IP, dst: TARGET_IP, protocol: 'ICMP', length: 98, info: `Echo (ping) request  id=0x001a, seq=${i}/${count}, ttl=64` },
            { src: TARGET_IP, dst: VM_IP, protocol: 'ICMP', length: 98, info: `Echo (ping) reply    id=0x001a, seq=${i}/${count}, ttl=62` },
          );
        }
        lines.push(line('', undefined, 250));
        lines.push(line(`--- ${host} ping statistics ---`, undefined, 0));
        lines.push(line(`${count} packets transmitted, ${count} received, 0% packet loss, time ${count * 1004}ms`));
        lines.push(line('rtt min/avg/max/mdev = 0.031/0.048/0.071/0.011 ms'));
      } else if (looksLikeIp(host)) {
        lines.push(line(`PING ${host} (${host}) 56(84) bytes of data.`, undefined, 250));
        lines.push(line(`From ${VM_IP} icmp_seq=1 Destination Host Unreachable`, 'danger', 300));
        lines.push(line('', undefined, 200));
        lines.push(line(`--- ${host} ping statistics ---`));
        lines.push(line('4 packets transmitted, 0 received, +1 errors, 100% packet loss, time 3062ms'));
      } else {
        lines.push(line(`ping: ${host}: Temporary failure in name resolution`, 'danger', 300));
      }
      if (network.length) result.network = network;
      return result;
    }

    case 'curl': {
      const flags = args.filter((a) => a.startsWith('-'));
      const urls = args.filter((a) => !a.startsWith('-'));
      const flagStr = flags.join('');
      const headOnly = flagStr.includes('I');
      const includeHeaders = flagStr.includes('i');
      if (!urls.length) {
        lines.push(line('curl: try \'curl --help\' or \'curl --manual\' for more information', 'danger'));
        return result;
      }
      let url = urls[0];
      if (!/^https?:\/\//i.test(url)) url = 'http://' + url;
      let rest = url.replace(/^https?:\/\//i, '');
      const slash = rest.indexOf('/');
      let hostPart = (slash >= 0 ? rest.slice(0, slash) : rest).toLowerCase();
      let path = slash >= 0 ? rest.slice(slash) : '/';
      path = path.split('?')[0];
      if (hostPart.endsWith(':80')) hostPart = hostPart.slice(0, -3);
      if (!isTarget(hostPart)) {
        lines.push(line(`curl: (6) Could not resolve host: ${hostPart || urls[0]}`, 'danger'));
        return result;
      }
      const key = path.length > 1 ? path.replace(/\/+$/, '') : '/';
      let status = '200 OK';
      let body = '';
      if (key === '/') body = GATEWAY_HTML;
      else if (key === '/robots.txt') body = ROBOTS_TXT;
      else if (key === '/backup') body = BACKUP_HTML;
      else if (key === '/backup/notes.txt') body = BACKUP_NOTES;
      else if (key === '/admin') body = ADMIN_HTML;
      else {
        status = '404 Not Found';
        body = `<!doctype html>\n<html><head><title>404 Not Found</title></head>\n<body><h1>404 Not Found</h1><p>${key} was not found on lab.target.</p></body></html>`;
      }
      const contentType = key === '/robots.txt' || key === '/backup/notes.txt' ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8';
      const headers = [
        `HTTP/1.1 ${status}`,
        'Server: nginx/1.18.0 (Ubuntu)',
        `Date: ${new Date().toUTCString()}`,
        `Content-Type: ${contentType}`,
        `Content-Length: ${new TextEncoder().encode(body).length}`,
        'Connection: keep-alive',
        'X-Lab: LAB-07',
      ];
      const method = headOnly ? 'HEAD' : 'GET';
      network.push(
        { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 74, info: `52344 → 80 [SYN] Seq=0 Win=64240 Len=0 MSS=1460` },
        { src: TARGET_IP, dst: VM_IP, protocol: 'TCP', length: 74, info: '80 → 52344 [SYN, ACK] Seq=0 Ack=1 Win=65160 Len=0 MSS=1460' },
        { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 66, info: '52344 → 80 [ACK] Seq=1 Ack=1 Win=64240 Len=0' },
        { src: VM_IP, dst: TARGET_IP, protocol: 'HTTP', length: 66 + key.length + method.length, info: `${method} ${key} HTTP/1.1  (Host: lab.target)` },
        { src: TARGET_IP, dst: VM_IP, protocol: 'HTTP', length: 200 + body.length, info: `HTTP/1.1 ${status}` },
      );
      result.network = network;
      const print = (text: string, tone?: Tone, delay?: number) => lines.push(line(text, tone, delay));
      if (headOnly) {
        for (const h of headers) print(h);
        return result;
      }
      if (includeHeaders) {
        for (const h of headers) print(h);
        print('');
      }
      for (const l of body.replace(/\n$/, '').split('\n')) print(l);
      return result;
    }

    case 'nmap': {
      if (!args.length) {
        lines.push(line('Nmap 7.95 ( https://nmap.org )', 'heading'));
        lines.push(line('Usage: nmap [Scan Type...] [options] <target>', 'dim'));
        lines.push(line('Try: nmap -sV lab.target', 'dim'));
        return result;
      }
      const target = parseNmapTarget(args);
      if (!target) {
        usageError(lines, 'nmap: no target was given', 'Try: nmap -sV lab.target');
        return result;
      }
      const targetHost = target.replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
      const version = args.some((a) => a === '-sV' || a === '-A' || a === '-sC' || a === '-sCV');
      const nowIso = new Date().toISOString();
      const startTime = `${nowIso.slice(0, 10)} ${nowIso.slice(11, 16)} UTC`;
      lines.push(line(`Starting Nmap 7.95 ( https://nmap.org ) at ${startTime}`, undefined, 500));
      if (!isTarget(targetHost)) {
        lines.push(line(`Nmap scan report for ${target} (${target})`, undefined, 250));
        lines.push(line('Host is down (0.0000s latency).', 'warn', 200));
        lines.push(line('Nmap done: 1 IP address (0 hosts up) scanned in 1.02 seconds', 'dim', 200));
        return result;
      }
      lines.push(line(`Nmap scan report for ${TARGET_HOST} (${TARGET_IP})`, 'heading', 350));
      lines.push(line('Host is up (0.0031s latency).', 'success', 200));
      lines.push(line('Not shown: 997 closed tcp ports (reset)', 'dim', 200));
      lines.push(line('PORT      STATE     SERVICE   VERSION', 'heading', 200));
      lines.push(line('22/tcp    open      ssh       OpenSSH 8.9p1 Ubuntu 3ubuntu0.10 (Ubuntu Linux; protocol 2.0)', undefined, 120));
      lines.push(line('80/tcp    open      http      nginx 1.18.0 (Ubuntu)', undefined, 120));
      lines.push(line('3306/tcp  filtered  mysql', 'warn', 120));
      if (version) {
        lines.push(line('Service Info: OS: Linux; CPE: cpe:/o:linux:linux_kernel', 'dim', 250));
        lines.push(line('Service detection performed. Please report any incorrect results at https://nmap.org/submit/ .', 'dim', 150));
      }
      lines.push(line('Nmap done: 1 IP address (1 host up) scanned in 2.41 seconds', 'dim', 250));
      network.push(
        { src: VM_IP, dst: TARGET_IP, protocol: 'ARP', length: 42, info: 'Who has 10.10.14.23? Tell 10.0.2.15' },
        { src: TARGET_IP, dst: VM_IP, protocol: 'ARP', length: 42, info: '10.10.14.23 is at 08:00:27:4e:66:a1' },
        { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 74, info: '49712 → 22 [SYN] Seq=0 Win=64240 Len=0 MSS=1460' },
        { src: TARGET_IP, dst: VM_IP, protocol: 'TCP', length: 74, info: '22 → 49712 [SYN, ACK] Seq=0 Ack=1 Win=65160 Len=0 MSS=1460' },
        { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 66, info: '49712 → 22 [ACK] Seq=1 Ack=1 Win=64240 Len=0' },
        { src: VM_IP, dst: TARGET_IP, protocol: 'SSH', length: 89, info: 'Client: SSH-2.0-OpenSSH_9.9' },
        { src: TARGET_IP, dst: VM_IP, protocol: 'SSH', length: 107, info: 'Server: SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.10' },
        { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 74, info: '49713 → 80 [SYN] Seq=0 Win=64240 Len=0 MSS=1460' },
        { src: TARGET_IP, dst: VM_IP, protocol: 'TCP', length: 74, info: '80 → 49713 [SYN, ACK] Seq=0 Ack=1 Win=65160 Len=0 MSS=1460' },
        { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 66, info: '49713 → 80 [ACK] Seq=1 Ack=1 Win=64240 Len=0' },
        { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 74, info: '49714 → 3306 [SYN] Seq=0 Win=64240 Len=0 MSS=1460' },
        { src: TARGET_IP, dst: VM_IP, protocol: 'TCP', length: 54, info: '3306 → 49714 [RST, ACK] Seq=1 Ack=1 Win=0 Len=0' },
      );
      result.network = network;
      award('recon');
      return result;
    }

    case 'gobuster': {
      if (!args.length || args[0] === '--help' || args[0] === '-h') {
        lines.push(line('Usage: gobuster dir -u <url> -w <wordlist>', 'dim'));
        lines.push(line('Example: gobuster dir -u http://lab.target -w /usr/share/wordlists/dirb/common.txt', 'dim'));
        return result;
      }
      if (args[0] !== 'dir') {
        lines.push(line(`gobuster: only "dir" mode is available in this lab (got "${args[0]}")`, 'danger'));
        return result;
      }
      let url = '';
      let wordlistRaw = '';
      for (let i = 1; i < args.length; i++) {
        const a = args[i];
        if (a === '-u') url = args[++i] ?? '';
        else if (a.startsWith('-u=')) url = a.slice(3);
        else if (a === '-w') wordlistRaw = args[++i] ?? '';
        else if (a.startsWith('-w=')) wordlistRaw = a.slice(3);
      }
      if (!url || !wordlistRaw) {
        usageError(lines, 'Error: the required flags `-u` and `-w` are missing', 'Usage: gobuster dir -u http://lab.target -w /usr/share/wordlists/dirb/common.txt');
        return result;
      }
      let normalized = url;
      if (!/^https?:\/\//i.test(normalized)) normalized = 'http://' + normalized;
      let rest = normalized.replace(/^https?:\/\//i, '');
      const hostPart = (rest.split('/')[0] ?? '').split(':')[0].toLowerCase();
      const displayUrl = 'http://' + rest.replace(/\/+$/, '') + '/';
      if (!isTarget(hostPart)) {
        lines.push(line(`[ERROR] url ${url} is not in scope for this lab`, 'danger'));
        lines.push(line(`In scope: http://${TARGET_HOST}/`, 'dim'));
        return result;
      }
      const wl = pathInfo(wordlistRaw);
      if (wl.denied) {
        lines.push(line(`Error: wordlist not found: ${wordlistRaw}`, 'danger'));
        return result;
      }
      if (!wl.node || wl.node.type !== 'file') {
        usageError(lines, `Error: wordlist not found: ${wordlistRaw}`, 'Try: /usr/share/wordlists/dirb/common.txt');
        return result;
      }
      const words = wl.node.content.split('\n').map((w) => w.trim()).filter(Boolean);
      lines.push(line('===============================================================', 'accent', 180));
      lines.push(line('Gobuster v3.6', 'accent'));
      lines.push(line('by OJ Reeves (@TheColonial) & Christian Mehlmauer (@firefart)', 'dim'));
      lines.push(line('===============================================================', 'accent'));
      lines.push(line(`[+] Url:                     ${displayUrl}`, undefined, 90));
      lines.push(line('[+] Method:                  GET', undefined, 50));
      lines.push(line('[+] Threads:                 10', undefined, 50));
      lines.push(line(`[+] Wordlist:                ${wl.p}`, undefined, 50));
      lines.push(line('[+] User Agent:              gobuster/3.6', undefined, 50));
      lines.push(line('[+] Timeout:                 10s', undefined, 50));
      lines.push(line('===============================================================', 'accent'));
      lines.push(line('Starting gobuster in directory enumeration mode', undefined, 280));
      lines.push(line('===============================================================', 'accent'));
      const matches: Array<[string, string, number, string]> = [
        ['admin', '301', 178, 'http://lab.target/admin/'],
        ['backup', '301', 178, 'http://lab.target/backup/'],
        ['robots.txt', '200', 71, ''],
      ];
      const found = matches.filter(([word]) => words.includes(word));
      const total = words.length;
      const progress1 = Math.min(3, total);
      const progress2 = Math.min(9, total);
      lines.push(line(`Progress: ${progress1} / ${total} (${((progress1 / total) * 100).toFixed(2)}%)`, 'dim', 180));
      lines.push(line(`Progress: ${progress2} / ${total} (${((progress2 / total) * 100).toFixed(2)}%)`, 'dim', 150));
      for (const [word, status, size, redirect] of found) {
        const label = `/${word}`.padEnd(22);
        lines.push(
          line(
            `${label}(Status: ${status}) [Size: ${size}]${redirect ? ` [--> ${redirect}]` : ''}`,
            status === '200' ? 'success' : undefined,
            word === found[0]?.[0] ? 260 : 120,
          ),
        );
        network.push(
          { src: VM_IP, dst: TARGET_IP, protocol: 'HTTP', length: 70 + word.length, info: `GET /${word} HTTP/1.1  (Host: lab.target)` },
          {
            src: TARGET_IP,
            dst: VM_IP,
            protocol: 'HTTP',
            length: 200 + Number(size),
            info: status === '301' ? `HTTP/1.1 301 Moved Permanently → /${word}/` : `HTTP/1.1 200 OK  (${size} bytes)`,
          },
        );
      }
      lines.push(line('===============================================================', 'accent', 150));
      lines.push(line('Finished', undefined, 60));
      lines.push(line('===============================================================', 'accent'));
      if (found.length) {
        lines.push(line('', undefined, 80));
        lines.push(line(`Found ${found.length} paths. Try: curl http://lab.target/robots.txt`, 'dim'));
      }
      if (network.length) result.network = network;
      award('web');
      return result;
    }

    case 'john': {
      const now = new Date();
      const stamp = now.toISOString().slice(0, 19).replace('T', ' ');
      const etaLong = new Date(now.getTime() + 4 * 60000).toISOString().slice(11, 19);
      const etaShort = new Date(now.getTime() + 3 * 60000).toISOString().slice(11, 19);
      const flags = args.filter((a) => a.startsWith('-'));
      const files = args.filter((a) => !a.startsWith('-'));
      let wordlistArg = '';
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a.startsWith('--wordlist=')) wordlistArg = a.slice('--wordlist='.length);
        else if (a === '--wordlist' || a === '-w') wordlistArg = args[i + 1] ?? '';
      }
      const showOnly = flags.some((f) => f === '--show');
      if (showOnly) {
        const node = files[0] ? pathInfo(files[0]).node : null;
        if (files[0] && !node) {
          lines.push(line(`john: No such file or directory: ${files[0]}`, 'danger'));
          return result;
        }
        if (!files.length) {
          lines.push(line('Usage: john --show <hashfile>', 'dim'));
          return result;
        }
        if (!ctx.cracked) {
          lines.push(line('0 password hashes cracked, 1 left', 'warn'));
          return result;
        }
        lines.push(line('j.doe:kali2026:19876:0:99999:7:::', 'success', 250));
        lines.push(line('', undefined, 50));
        lines.push(line('1 password hash cracked, 0 left', undefined, 80));
        return result;
      }
      if (!files.length) {
        lines.push(line('Usage: john --wordlist=<wordlist> <hashfile>', 'dim'));
        lines.push(line('Example: john --wordlist=/usr/share/wordlists/rockyou.txt hashes.txt', 'dim'));
        return result;
      }
      const hashInfo = pathInfo(files[0]);
      if (hashInfo.denied) {
        lines.push(line(`john: ${files[0]}: Permission denied`, 'danger'));
        return result;
      }
      if (!hashInfo.node) {
        usageError(lines, `john: No such file or directory: ${files[0]}`, 'The lab hash file is ~/hashes.txt');
        return result;
      }
      if (hashInfo.node.type === 'dir') {
        lines.push(line(`john: ${files[0]}: Is a directory`, 'danger'));
        return result;
      }
      if (hashInfo.node.content.indexOf('$6$') === -1) {
        lines.push(line('No password hashes loaded (see FAQ)', 'danger', 250));
        lines.push(line('The lab hash lives in ~/hashes.txt', 'dim'));
        return result;
      }
      lines.push(line('Loaded 1 password hash (sha512crypt, crypt(3) $6$ [SHA512 64/64 OpenSSL])', undefined, 350));
      if (!wordlistArg) {
        lines.push(line('No wordlist given, so john would use incremental mode and take a very long time.', 'warn', 200));
        lines.push(line('Add: --wordlist=/usr/share/wordlists/rockyou.txt', 'dim'));
        return result;
      }
      const wl = pathInfo(wordlistArg);
      if (wl.denied || !wl.node || wl.node.type !== 'file') {
        usageError(lines, `john: wordlist not found: ${wordlistArg}`, 'Try: --wordlist=/usr/share/wordlists/rockyou.txt');
        return result;
      }
      if (pathBase(wl.p) !== 'rockyou.txt') {
        lines.push(line('Will run 2 OpenMP threads', 'dim', 150));
        lines.push(line('Press \'q\' or Ctrl-C to abort, almost any other key for status', 'dim', 150));
        lines.push(line('No password hashes cracked, 0 left', 'warn', 500));
        lines.push(line('This list did not contain the password. Try /usr/share/wordlists/rockyou.txt', 'dim'));
        return result;
      }
      if (ctx.cracked) {
        lines.push(line('Will run 2 OpenMP threads', 'dim', 120));
        lines.push(line(`0g 0:00:00:00 DONE (${stamp}) 0g/s 1420p/s 1420c/s 1420C/s`, 'dim', 250));
        lines.push(line('kali2026         (j.doe)', 'success', 300));
        lines.push(line('Use the "--show" option to display all of the cracked passwords reliably', 'dim', 120));
        return result;
      }
      lines.push(line('Will run 2 OpenMP threads', 'dim', 180));
      lines.push(line("Press 'q' or Ctrl-C to abort, almost any other key for status", 'dim', 150));
      lines.push(line(`0g 0:00:00:00 0.00% (ETA: ${etaLong}) 0g/s 21.20p/s 21.20c/s 21.20C/s`, 'dim', 280));
      lines.push(line(`0g 0:00:00:01 0.00% (ETA: ${etaShort}) 0g/s 412.5p/s 412.5c/s 412.5C/s`, 'dim', 350));
      lines.push(line('kali2026         (j.doe)', 'success', 450));
      lines.push(line(`1g 0:00:00:02 DONE (${stamp}) 0.4215g/s 1420p/s 1420c/s 1420C/s`, undefined, 220));
      lines.push(line('Use the "--show" option to display all of the cracked passwords reliably', 'dim', 120));
      lines.push(line('Session completed.', 'dim', 80));
      result.cracked = true;
      award('crack');
      return result;
    }

    case 'ssh': {
      if (ctx.remote) {
        lines.push(line('Already connected to lab.target.', 'warn'));
        return result;
      }
      const positional = args.filter((a) => !a.startsWith('-'));
      if (!positional.length) {
        lines.push(line('usage: ssh [-p port] [user@]hostname [command]', 'danger'));
        lines.push(line('Try: ssh j.doe@lab.target', 'dim'));
        return result;
      }
      const dest = positional[0];
      const at = dest.lastIndexOf('@');
      const user = at >= 0 ? dest.slice(0, at) : LOCAL_USER;
      const host = (at >= 0 ? dest.slice(at + 1) : dest).toLowerCase();
      if (isTarget(host)) {
        result.ssh = { user, host: TARGET_HOST };
        return result;
      }
      if (host === 'localhost' || host === '127.0.0.1' || looksLikeIp(host)) {
        lines.push(line(`ssh: connect to host ${host} port 22: Connection refused`, 'danger', 300));
      } else {
        lines.push(line(`ssh: Could not resolve hostname ${host}: Name or service not known`, 'danger', 300));
      }
      return result;
    }

    case 'exit':
    case 'logout': {
      if (ctx.remote) {
        lines.push(line('logout', undefined, 150));
        lines.push(line(`Connection to ${TARGET_HOST} closed.`, 'dim', 150));
        network.push(
          { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 66, info: '52990 → 22 [FIN, ACK] Seq=351 Ack=512 Win=64240 Len=0' },
          { src: TARGET_IP, dst: VM_IP, protocol: 'TCP', length: 66, info: '22 → 52990 [FIN, ACK] Seq=512 Ack=352 Win=65160 Len=0' },
        );
        result.exitSession = true;
        result.network = network;
      } else {
        lines.push(line('This terminal stays open in the lab. Use the window controls to close it.', 'dim'));
      }
      return result;
    }

    case 'apt': {
      const sub = args[0];
      if (!sub || sub === 'help') {
        lines.push(line('apt 2.9.12 (amd64) — simulated package manager', 'heading'));
        lines.push(line('Usage: apt update | apt upgrade | apt install <package>', 'dim'));
        return result;
      }
      if (sub === 'update') {
        lines.push(line('Hit:1 http://kali.download/kali kali-rolling InRelease', undefined, 300));
        lines.push(line('Get:2 http://kali.download/kali kali-rolling/main amd64 Packages [20.1 MB]', undefined, 250));
        lines.push(line('Fetched 20.1 MB in 1s (21.4 MB/s)', undefined, 250));
        lines.push(line('Reading package lists... Done', undefined, 200));
        lines.push(line('Building dependency tree... Done', undefined, 120));
        lines.push(line('All packages are up to date.', 'success', 100));
        return result;
      }
      if (sub === 'upgrade' || sub === 'full-upgrade' || sub === 'dist-upgrade') {
        lines.push(line('Reading package lists... Done', undefined, 250));
        lines.push(line('Building dependency tree... Done', undefined, 150));
        lines.push(line('Calculating upgrade... Done', undefined, 200));
        lines.push(line('0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.', 'success', 250));
        return result;
      }
      if (sub === 'install') {
        const pkgs = args.slice(1).filter((a) => !a.startsWith('-'));
        if (!pkgs.length) {
          lines.push(line('E: Invalid operation install', 'danger'));
          lines.push(line('Usage: apt install <package>', 'dim'));
          return result;
        }
        lines.push(line('Reading package lists... Done', undefined, 250));
        lines.push(line('Building dependency tree... Done', undefined, 150));
        lines.push(line('Reading state information... Done', undefined, 150));
        for (const pkg of pkgs) {
          if (PACKAGES.includes(pkg.toLowerCase())) {
            lines.push(line(`${pkg} is already the newest version (lab image).`, 'success', 220));
          } else {
            lines.push(line(`E: Unable to locate package ${pkg}`, 'danger', 220));
            lines.push(line('This lab image ships: nmap, gobuster, john, curl, openssh-client, wordlists.', 'dim'));
          }
        }
        lines.push(line('0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.', undefined, 120));
        return result;
      }
      lines.push(line(`E: Invalid operation ${sub}`, 'danger'));
      lines.push(line('Try: apt update | apt install <package>', 'dim'));
      return result;
    }

    case 'man': {
      if (!args[0]) {
        lines.push(line('What manual page do you want?', 'danger'));
        lines.push(line('For example: man nmap', 'dim'));
        return result;
      }
      const page = MAN_PAGES[args[0]];
      if (!page) {
        lines.push(line(`No manual entry for ${args[0]}`, 'danger'));
        return result;
      }
      page.forEach((l, i) => {
        if (i === 0) lines.push(line(l.toUpperCase(), 'heading'));
        else if (l.startsWith('Usage') || l.startsWith('Example')) lines.push(line(l, 'accent'));
        else lines.push(line(l));
      });
      return result;
    }

    default:
      lines.push(line(`zsh: command not found: ${cmd}`, 'danger'));
      lines.push(line("Type 'help' to see the commands supported in this lab.", 'dim'));
      return result;
  }
}
