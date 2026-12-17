export type ThemeId = 'cobalt' | 'ember' | 'tidal';

export type TerminalSize = 'sm' | 'md' | 'lg';

export const SETTINGS_STORAGE_KEY = 'linux-web-vm-settings-v1';

export interface Settings {
  theme: ThemeId;
  terminalSize: TerminalSize;
  /** Optional Tailscale network. Off by default. */
  networkEnabled: boolean;
}
