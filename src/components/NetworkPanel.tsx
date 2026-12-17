import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  RotateCcw,
  WifiOff,
} from 'lucide-react';
import type { NetworkPhase, NetworkState } from '../vm/realvm';

interface NetworkPanelProps {
  net: NetworkState;
  enabled: boolean;
  onChangeEnabled: (enabled: boolean) => void;
  onCopy: (text: string) => void;
}

const PHASE_LABEL: Record<NetworkPhase, string> = {
  off: 'Network off',
  starting: 'Starting Tailscale',
  authorize: 'Sign in to Tailscale',
  approving: 'Waiting for approval',
  online: 'Online',
  error: 'Connection problem',
};

function statusText(phase: NetworkPhase, net: NetworkState): string {
  switch (phase) {
    case 'off':
      return 'The VM is offline. curl, git and apt fail at once with connection refused or DNS errors.';
    case 'starting':
      return 'Starting the Tailscale stack in this tab. It can take a few seconds on the first try.';
    case 'authorize':
      return 'Open the Tailscale login link, sign in, and approve this new machine. The link works once.';
    case 'approving':
      return 'Sign-in done. Approve this machine in the Tailscale admin console under Machines, then return here.';
    case 'online':
      return net.ip
        ? `This VM is connected to your tailnet as ${net.ip}.`
        : 'This VM is connected to your tailnet.';
    case 'error':
      return net.detail || 'The Tailscale connection stopped.';
  }
}

function hintText(phase: NetworkPhase, net: NetworkState): string | null {
  if (phase === 'off') {
    return 'Turn the network on to use curl, git, apt and other tools that need the internet. While it is off, the VM stays offline and network commands end with an error instead of waiting.';
  }
  if (phase === 'authorize' || phase === 'approving') {
    return 'After you approve the machine, this panel changes to Online by itself.';
  }
  if (phase === 'online') {
    return net.exitNode
      ? 'An exit node is advertised in your tailnet. Try: curl -I https://example.com and apt update.'
      : 'No exit node is advertised in your tailnet. You can reach tailnet machines. Internet access for curl and apt needs an exit node.';
  }
  if (phase === 'error') {
    return 'Reload the page to start a new Tailscale login, or turn the network off.';
  }
  return null;
}

export function NetworkPanel({ net, enabled, onChangeEnabled, onCopy }: NetworkPanelProps) {
  const phase: NetworkPhase = enabled && net.phase === 'off' ? 'starting' : net.phase;
  const busy = phase === 'starting' || phase === 'approving';
  const tone =
    phase === 'online'
      ? 'online'
      : phase === 'error'
        ? 'error'
        : phase === 'authorize'
          ? 'action'
          : phase === 'off'
            ? 'off'
            : 'busy';
  const hint = hintText(phase, net);
  const loginUrl = net.loginUrl;

  return (
    <div className="net-panel">
      <div className="net-status-row">
        <span className={`net-badge net-badge--${tone}`}>
          {busy ? (
            <Loader2 className="net-spin" size={13} strokeWidth={2.2} />
          ) : phase === 'online' ? (
            <Check size={13} strokeWidth={2.8} />
          ) : phase === 'error' ? (
            <AlertTriangle size={13} strokeWidth={2.2} />
          ) : (
            <WifiOff size={13} strokeWidth={2.2} />
          )}
          {PHASE_LABEL[phase]}
        </span>
        <span className="net-enabled-note">{enabled ? 'Tailscale on' : 'Off by default'}</span>
      </div>

      <p className="net-text">{statusText(phase, net)}</p>

      {loginUrl && (phase === 'authorize' || phase === 'approving') ? (
        <div className="net-link-actions">
          <a
            className="btn btn--primary"
            href={loginUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={14} strokeWidth={2.2} />
            <span>Open Tailscale login</span>
          </a>
          <button type="button" className="btn btn--ghost" onClick={() => onCopy(loginUrl)}>
            <Copy size={14} strokeWidth={2} />
            <span>Copy link</span>
          </button>
        </div>
      ) : null}

      {phase === 'online' ? (
        <div className="net-ip-row">
          <span>Tailnet IP</span>
          <code>{net.ip ?? 'waiting for address'}</code>
        </div>
      ) : null}

      {hint ? <p className="net-hint">{hint}</p> : null}

      <div className="net-actions">
        {phase === 'error' ? (
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            <RotateCcw size={14} strokeWidth={2} />
            <span>Reload to retry</span>
          </button>
        ) : null}
        <button
          type="button"
          className={`btn ${enabled ? 'btn--ghost' : 'btn--primary'}`}
          onClick={() => onChangeEnabled(!enabled)}
        >
          {enabled ? 'Turn off network' : 'Turn on network'}
        </button>
      </div>

      <p className="net-restart-note">
        Turning the network on or off reloads this page and restarts the VM. Files stay in your
        browser disk. The shell already runs as root, so you do not need sudo.
      </p>
    </div>
  );
}
