import { Copy } from 'lucide-react';

interface LabGuideProps {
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

interface Topic {
  id: string;
  title: string;
  summary: string;
  detail: string;
  commands: Array<{ text?: string; command?: string }>;
}

const TOPICS: Topic[] = [
  {
    id: 'machine',
    title: 'Check the real machine',
    summary: 'Kernel, distribution, user and tool versions',
    detail:
      'The Terminal runs a real Debian GNU/Linux 12 userland on an emulated 32-bit x86 kernel. Run these commands to prove it. The shell runs as root inside this browser sandbox.',
    commands: [
      { command: 'uname -a' },
      { command: 'cat /etc/os-release' },
      { command: 'whoami && id' },
      { command: 'python3 --version && gcc --version | head -n 1' },
    ],
  },
  {
    id: 'files',
    title: 'Create and edit files',
    summary: 'Your home is /home/user and it survives reloads',
    detail:
      'The root disk is an ext2 image. Your changes are stored in a local overlay in this browser, so files stay after you reload the page. Use vim to edit; press i to type, Esc then :wq to save, or :q! to quit.',
    commands: [
      { command: 'pwd && ls -la ~' },
      { command: 'cat ~/README.txt' },
      { command: 'echo "hello from my VM" > ~/hello.txt && cat ~/hello.txt' },
      { command: 'vim ~/hello.txt' },
    ],
  },
  {
    id: 'code',
    title: 'Compile and run code',
    summary: 'gcc and Python 3 are real binaries',
    detail:
      'The image ships gcc, make, Python 3 with numpy and pandas, git, vim, nano, curl and ssh. Write a C file, compile it with gcc and run the output.',
    commands: [
      {
        command:
          "printf '#include <stdio.h>\\nint main(){puts(\"hello from C\");return 0;}\\n' > hello.c && gcc hello.c -o hello && ./hello",
      },
      { command: 'python3 -c "import sys; print(sys.version)"' },
      { command: 'python3 -c "print(2 ** 100)"' },
    ],
  },
  {
    id: 'network',
    title: 'Go online with Tailscale',
    summary: 'Optional network, off by default',
    detail:
      'With networking off, curl, git and apt end at once with a connection refused or DNS error. Open Settings and turn on Network (Tailscale). The page reloads, starts the Tailscale login, and the Network panel gives you a sign-in link. Sign in and approve the new machine; the VM joins your tailnet and the router sends its traffic to Tailscale. For curl and apt to reach the internet, your tailnet needs an exit node. The shell runs as root, so apt works without sudo.',
    commands: [
      { command: 'curl -I https://example.com' },
      { command: 'apt update' },
      { command: 'curl -sS http://1.1.1.1/ -o /dev/null; echo $?' },
    ],
  },
  {
    id: 'shell',
    title: 'Pipes, jobs and history',
    summary: 'A full bash login shell, not a mock',
    detail:
      'Bash runs as root (uid 0) inside the sandbox. Pipes, redirection, tab completion, history, Ctrl+C and Ctrl+D all work as on a normal Debian machine. Run exit to close the shell; the VM opens a new login shell.',
    commands: [
      { command: 'ls /usr/bin | wc -l' },
      { command: 'history | tail -n 5' },
      { command: 'df -h / && free -m' },
      { command: 'exit' },
    ],
  },
];

const LIMITS = [
  'Network is off by default. While it is off, curl, git and apt fail at once with connection refused or DNS errors; they do not hang. Turn on Tailscale in Settings to use them. Joining your tailnet alone reaches tailnet machines; internet access needs an exit node in your tailnet.',
  'The Tailscale sign-in runs in your browser and is needed again after each page reload. Each reload adds a new machine named "js" in your tailnet; remove old ones in the Tailscale admin console.',
  'This is Debian 12, the distribution Kali is based on. It is not Kali and has no Kali tools.',
  'Only 32-bit x86 (i386) binaries run. The emulated kernel is 4.15.0-54-cheerpx.',
  'There is no systemd, no graphical desktop and no kernel modules. It is a userland VM inside one tab.',
  'The VM engine (CheerpX) loads from leaningtech.com and the root disk streams from webvm.io, so the first boot needs internet access. No code leaves your tab.',
];

export function LabGuide({ onCopy }: LabGuideProps) {
  return (
    <div className="guide">
      <header className="guide-head">
        <div className="guide-head-text">
          <p className="guide-tag">Debian GNU/Linux 12 (bookworm) · i386 · CheerpX</p>
          <h2>A real Linux machine, in one tab.</h2>
          <p className="guide-intro">
            This is not a simulation. The Terminal runs real Debian binaries on a real
            emulated Linux kernel. Copy a command, paste it into the Terminal and press
            Enter.
          </p>
        </div>
      </header>

      <div className="guide-topics">
        {TOPICS.map((topic, index) => (
          <section className="guide-topic" key={topic.id}>
            <div className="guide-topic-head">
              <span className="guide-topic-num">{String(index + 1).padStart(2, '0')}</span>
              <div>
                <h3>{topic.title}</h3>
                <p className="guide-topic-summary">{topic.summary}</p>
              </div>
            </div>
            <p className="guide-topic-detail">{topic.detail}</p>
            <div className="hint-list">
              {topic.commands.map((item, i) => (
                <div className="hint" key={i}>
                  {item.text ? <p className="hint-text">{item.text}</p> : null}
                  {item.command ? <CommandChip command={item.command} onCopy={onCopy} /> : null}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="guide-limits">
        <h3>Good to know</h3>
        <ul>
          {LIMITS.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="guide-limits-note">
          Settings → Restore snapshot erases the VM disk and settings stored in this browser
          and reloads a clean Debian guest.
        </p>
      </section>

      <footer className="guide-foot">
        <span>
          Real Debian binaries · emulated kernel · optional Tailscale network · disk saved in
          browser
        </span>
      </footer>
    </div>
  );
}
