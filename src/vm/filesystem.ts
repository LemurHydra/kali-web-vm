import { FLAG, LOCAL_HOME, TARGET_HOST, TARGET_IP } from './lab';
import type { DirNode, FileMeta, FileNode, FsNode } from './types';

export function dir(children: Record<string, FsNode> = {}): DirNode {
  return { type: 'dir', children };
}

export function file(content: string, meta?: FileMeta): FileNode {
  return meta ? { type: 'file', content, meta } : { type: 'file', content };
}

export function cloneFs(node: FsNode): FsNode {
  if (node.type === 'file') {
    return {
      type: 'file',
      content: node.content,
      ...(node.meta ? { meta: { ...node.meta } } : {}),
    };
  }
  const children: Record<string, FsNode> = {};
  for (const [name, child] of Object.entries(node.children)) {
    children[name] = cloneFs(child);
  }
  return { type: 'dir', children };
}

/** Resolve a possibly relative path against a working directory and home directory. */
export function resolvePath(cwd: string, input: string, home = LOCAL_HOME): string {
  let p = (input ?? '').trim();
  if (!p) return cwd || '/';
  if (p === '~') return home;
  if (p.startsWith('~/')) p = home + p.slice(1);
  const base = p.startsWith('/') ? [] : cwd.split('/').filter(Boolean);
  for (const part of p.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') base.pop();
    else base.push(part);
  }
  return '/' + base.join('/');
}

export function getNode(root: FsNode, path: string): FsNode | null {
  if (path === '/' || path === '') return root;
  let cur: FsNode = root;
  for (const part of path.split('/').filter(Boolean)) {
    if (cur.type !== 'dir') return null;
    const next = cur.children[part];
    if (!next) return null;
    cur = next;
  }
  return cur;
}

export function getParent(
  root: FsNode,
  path: string,
): { parent: DirNode; name: string } | null {
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  const name = parts.pop() as string;
  const parentNode = getNode(root, '/' + parts.join('/'));
  if (!parentNode || parentNode.type !== 'dir') return null;
  return { parent: parentNode, name };
}

export function listDir(node: FsNode, showHidden = false): Array<[string, FsNode]> {
  if (node.type !== 'dir') return [];
  return Object.entries(node.children)
    .filter(([name]) => showHidden || !name.startsWith('.'))
    .sort(([a, na], [b, nb]) => {
      const aDir = na.type === 'dir' ? 0 : 1;
      const bDir = nb.type === 'dir' ? 0 : 1;
      if (aDir !== bDir) return aDir - bDir;
      return a.localeCompare(b);
    });
}

export function readFile(root: FsNode, path: string): string | null {
  const node = getNode(root, path);
  if (!node || node.type !== 'file') return null;
  return node.content;
}

/** Returns a new tree with the file at path written. Creates the file if needed. */
export function saveFile(root: FsNode, path: string, content: string): FsNode {
  const next = cloneFs(root);
  if (!putFile(next, path, content)) return root;
  return next;
}

/** Mutates a (cloned) tree. Returns false when the parent directory is missing. */
export function putFile(root: FsNode, path: string, content: string, append = false): boolean {
  const info = getParent(root, path);
  if (!info) return false;
  const existing = info.parent.children[info.name];
  if (existing && existing.type === 'dir') return false;
  const content_ = append && existing ? existing.content + content : content;
  info.parent.children[info.name] = file(content_);
  return true;
}

export function pathBase(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '/';
}

export function pathDir(path: string): string {
  const parts = path.split('/').filter(Boolean);
  parts.pop();
  return '/' + parts.join('/');
}

export function prettyPath(path: string, home: string): string {
  if (path === home) return '~';
  if (path.startsWith(home + '/')) return '~' + path.slice(home.length);
  return path;
}

export function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}

export function fileSize(node: FileNode): number {
  if (node.meta?.size != null) return node.meta.size;
  return new TextEncoder().encode(node.content).length;
}

export function fileTypeLabel(node: FsNode, name: string): string {
  if (node.type === 'dir') return 'Folder';
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  if (ext === 'md') return 'Markdown';
  if (ext === 'txt') return 'Plain text';
  if (ext === 'json') return 'JSON data';
  if (ext === 'sh') return 'Shell script';
  if (ext === 'log') return 'Log file';
  if (!ext) return 'File';
  return `${ext.toUpperCase()} file`;
}

const NOTAS = `# LAB-07 — engagement notes

Target   lab.target (10.10.14.23)
Scope    Simulated range. Nothing leaves this VM.

## Runbook
 1. Map the services ....... nmap -sV lab.target
 2. Find hidden paths ...... gobuster dir -u http://lab.target -w /usr/share/wordlists/dirb/common.txt
 3. Crack the hash ......... john --wordlist=/usr/share/wordlists/rockyou.txt hashes.txt
 4. Read the flag .......... ssh j.doe@lab.target
                             (then: cat flag.txt)

Stuck? Open Lab Guide from the dock. Type "help" to list every command.
`;

const SCOPE = `ENGAGEMENT LAB-07 · RULES OF ENGAGEMENT

1. Only lab.target (10.10.14.23) is in scope.
2. The host is a simulation inside this browser tab.
   No traffic leaves the VM and no real system is touched.
3. Do not use these notes outside the lab.

Objectives
  • enumerate exposed services
  • discover unlinked web content
  • recover the service account password
  • read the flag and report back

Have fun. Stay curious. Stay in scope.
`;

const BASH_RC = `# ~/.bashrc — executed by bash(1) for non-login shells
export PS1='\\[\\e[1;34m\\]┌──(\\u㉿\\h)-[\\w]\\n└─$ \\[\\e[0m\\]'
alias ll='ls -lah'
alias lab='cd /opt/lab && ls'
`;

const ROCKYOU_HEAD = `123456
12345
123456789
password
iloveyou
princess
1234567
rockyou
12345678
abc123
nicole
daniel
babygirl
monkey
lovely
jessica
654321
michael
ashley
qwerty
`;

const COMMON_WORDS = `admin
api
assets
backup
cgi-bin
config
css
dashboard
images
index.html
js
login
robots.txt
secret
server-status
uploads
`;

export function buildInitialFs(): FsNode {
  return dir({
    home: dir({
      kali: dir({
        Desktop: dir({}),
        Documents: dir({
          'engagement-scope.txt': file(SCOPE),
          'lab-brief.md': file(NOTAS),
        }),
        Downloads: dir({}),
        '.bashrc': file(BASH_RC),
        '.zshrc': file('# ~/.zshrc\nsetopt AUTO_CD\nalias ll="ls -lah"\n'),
        'hashes.txt': file(
          `# LAB-07 · shadow dump (service account)\nj.doe:$6$Lx9kQ2mW$f3c1a9e7b5d2c0f8a6b4d2e0c8f6a4b2d0e8c6f4a2b0d8e6f4c2a0b8d6e4f2a0:19876:0:99999:7:::\n`,
        ),
        'notes.md': file(NOTAS),
      }),
    }),
    etc: dir({
      hostname: file('kali\n'),
      hosts: file(`127.0.0.1\tlocalhost\n127.0.1.1\tkali\n${TARGET_IP}\tlab.target\n`),
      'os-release': file(
        `PRETTY_NAME="Kali GNU/Linux Rolling"\nNAME="Kali GNU/Linux"\nVERSION_ID="2026.4"\nVERSION="2026.4"\nID=kali\nID_LIKE=debian\nHOME_URL="https://www.kali.org/"\n`,
      ),
      passwd: file(
        `root:x:0:0:root:/root:/usr/bin/zsh\nkali:x:1000:1000:Kali,,,:/home/kali:/usr/bin/zsh\n`,
      ),
      'resolv.conf': file('nameserver 10.0.2.3\n'),
    }),
    usr: dir({
      share: dir({
        wordlists: dir({
          'rockyou.txt': file(ROCKYOU_HEAD, {
            lines: 14344391,
            size: 139921507,
            catNote: '[preview only — this wordlist has 14,344,391 lines]',
          }),
          dirb: dir({
            'common.txt': file(COMMON_WORDS, { lines: COMMON_WORDS.trim().split('\n').length }),
          }),
        }),
      }),
    }),
    opt: dir({
      lab: dir({
        'README.md': file(
          `LAB-07 range overview
=====================
Host      lab.target (${TARGET_IP})
Services  22/tcp ssh, 80/tcp http
Notes     The web root has unlinked content. The backup area was never retired.
          A shadow dump was left in /home/kali/hashes.txt for the exercise.
`,
        ),
        'lab-manifest.json': file(
          `{\n  "lab": "LAB-07",\n  "target": "${TARGET_HOST}",\n  "ip": "${TARGET_IP}",\n  "simulated": true\n}\n`,
        ),
      }),
    }),
    var: dir({
      log: dir({
        'auth.log': file(
          `Dec 17 09:41:07 kali sshd[812]: Server listening on 0.0.0.0 port 22.\nDec 17 09:41:08 kali systemd[1]: Reached target Multi-User System.\n`,
        ),
      }),
    }),
    tmp: dir({}),
  });
}

export function buildRemoteFs(): FsNode {
  return dir({
    home: dir({
      'j.doe': dir({
        'flag.txt': file(
          `LAB-07 capture-the-flag\n\nYou mapped the target, found the hidden door and cracked the hash.\n\n  ${FLAG}\n\n— j.doe\n`,
        ),
        'notes.txt': file(
          `Reminder: the admin panel still points at /backup.\nAsk ops to rotate the service password.\n`,
        ),
      }),
    }),
    etc: dir({
      hostname: file('lab-target\n'),
      'os-release': file('PRETTY_NAME="Ubuntu 22.04.4 LTS"\nID=ubuntu\n'),
    }),
  });
}

