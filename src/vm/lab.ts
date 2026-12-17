import type { MissionId } from './types';

export const TARGET_HOST = 'lab.target';
export const TARGET_IP = '10.10.14.23';
export const SERVICE_USER = 'j.doe';
export const SERVICE_PASSWORD = 'kali2026';
export const FLAG = 'flag{m4p_f1nd_cr4ck_3nt3r}';
export const LOCAL_USER = 'kali';
export const LOCAL_HOST = 'kali';
export const REMOTE_HOST = 'lab-target';
export const LOCAL_HOME = '/home/kali';
export const REMOTE_HOME = '/home/j.doe';
export const VM_IP = '10.0.2.15';
export const GW_IP = '10.0.2.1';

export interface MissionHint {
  text?: string;
  command?: string;
}

export interface Mission {
  id: MissionId;
  code: string;
  title: string;
  summary: string;
  detail: string;
  hints: MissionHint[];
}

export const MISSIONS: Mission[] = [
  {
    id: 'recon',
    code: '01',
    title: 'Map the target',
    summary: 'See which services lab.target exposes.',
    detail:
      'Your notes list a host called lab.target. Scan its ports and identify the service versions behind them.',
    hints: [{ command: 'nmap -sV lab.target' }],
  },
  {
    id: 'web',
    code: '02',
    title: 'Find the hidden door',
    summary: 'Enumerate web paths that nobody linked.',
    detail:
      'The gateway on port 80 keeps parts of the site out of its menu. Use gobuster with the common wordlist to surface them.',
    hints: [
      {
        command:
          'gobuster dir -u http://lab.target -w /usr/share/wordlists/dirb/common.txt',
      },
      {
        text: 'Optional: read what the admins left in plain sight.',
        command: 'curl http://lab.target/robots.txt',
      },
    ],
  },
  {
    id: 'crack',
    code: '03',
    title: 'Crack the hash',
    summary: 'Turn the service account hash into a password.',
    detail:
      '~/hashes.txt holds the shadow entry for j.doe. Let john try every word in rockyou.txt. In this lab it finishes in seconds.',
    hints: [
      {
        command: 'john --wordlist=/usr/share/wordlists/rockyou.txt hashes.txt',
      },
    ],
  },
  {
    id: 'vault',
    code: '04',
    title: 'Open the vault',
    summary: 'Log in as j.doe and capture the flag.',
    detail:
      'Use the cracked password to open an SSH session to lab.target. Once you are in, read flag.txt.',
    hints: [
      { command: 'ssh j.doe@lab.target' },
      {
        text: 'When SSH asks for a password, type the password john printed and press Enter.',
      },
      { text: 'You are now on the target. Read the flag.', command: 'cat flag.txt' },
    ],
  },
];

export const MISSION_IDS: MissionId[] = ['recon', 'web', 'crack', 'vault'];

export function missionById(id: MissionId): Mission {
  return MISSIONS.find((m) => m.id === id) as Mission;
}
