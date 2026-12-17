export type Tone =
  | 'default'
  | 'dim'
  | 'accent'
  | 'success'
  | 'warn'
  | 'danger'
  | 'heading'
  | 'flag';

export type MissionId = 'recon' | 'web' | 'crack' | 'vault';

export type ThemeId = 'cobalt' | 'ember' | 'tidal';

export type TerminalSize = 'sm' | 'md' | 'lg';

export interface Settings {
  theme: ThemeId;
  terminalSize: TerminalSize;
}

export interface FileMeta {
  lines?: number;
  size?: number;
  catNote?: string;
  mode?: string;
}

export interface FileNode {
  type: 'file';
  content: string;
  meta?: FileMeta;
}

export interface DirNode {
  type: 'dir';
  children: Record<string, FsNode>;
}

export type FsNode = FileNode | DirNode;

export interface PacketSeed {
  src: string;
  dst: string;
  protocol: 'TCP' | 'UDP' | 'HTTP' | 'SSH' | 'DNS' | 'ARP' | 'ICMP';
  length: number;
  info: string;
}

export interface Packet extends PacketSeed {
  no: number;
  time: number;
}

export interface PrintedLine {
  text: string;
  tone?: Tone;
  delay?: number;
}
