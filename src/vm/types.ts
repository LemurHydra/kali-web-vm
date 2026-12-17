export type ThemeId = 'cobalt' | 'ember' | 'tidal';

export type TerminalSize = 'sm' | 'md' | 'lg';

export interface Settings {
  theme: ThemeId;
  terminalSize: TerminalSize;
}
