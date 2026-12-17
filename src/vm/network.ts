import { TARGET_IP, VM_IP } from './lab';
import type { Packet, PacketSeed } from './types';

export const BACKGROUND_SEEDS: PacketSeed[] = [
  { src: '10.0.2.15', dst: '10.0.2.3', protocol: 'DNS', length: 74, info: 'Standard query 0x7c21 A lab.target' },
  { src: '10.0.2.3', dst: '10.0.2.15', protocol: 'DNS', length: 90, info: 'Standard query response 0x7c21 A 10.10.14.23' },
  { src: '10.0.2.15', dst: '10.0.2.1', protocol: 'ARP', length: 42, info: 'Who has 10.0.2.1? Tell 10.0.2.15' },
  { src: '10.0.2.1', dst: '10.0.2.15', protocol: 'ARP', length: 42, info: '10.0.2.1 is at 52:54:00:12:35:02' },
  { src: '10.0.2.15', dst: '10.0.2.2', protocol: 'TCP', length: 66, info: '43610 → 443 [ACK] Seq=1 Ack=1 Win=501 Len=0' },
  { src: '10.0.2.2', dst: '10.0.2.15', protocol: 'TCP', length: 66, info: '443 → 43610 [ACK] Seq=1 Ack=1 Win=509 Len=0' },
  { src: '10.0.2.15', dst: '10.0.2.3', protocol: 'UDP', length: 76, info: 'NTP client → server: Version 4, mode 3' },
  { src: '10.0.2.3', dst: '10.0.2.15', protocol: 'UDP', length: 76, info: 'NTP server → client: Version 4, mode 4, stratum 2' },
  { src: '10.0.2.15', dst: '224.0.0.251', protocol: 'UDP', length: 82, info: 'MDNS standard query PTR _services._dns-sd._udp.local' },
  { src: '10.0.2.15', dst: '10.0.2.5', protocol: 'DNS', length: 72, info: 'Standard query 0x0f31 AAAA www.kali.org' },
  { src: '10.0.2.5', dst: '10.0.2.15', protocol: 'DNS', length: 118, info: 'Standard query response 0x0f31 AAAA 2606:4700::6810:85e5' },
  { src: '10.0.2.15', dst: '10.0.2.255', protocol: 'UDP', length: 229, info: 'DHCP renew request' },
];

const SEED_TIMES = [0.118, 0.204, 0.331, 0.479, 0.622, 0.771, 0.913, 1.064, 1.198, 1.342, 1.506, 1.671];

export function initialPackets(): Packet[] {
  return BACKGROUND_SEEDS.map((seed, index) => ({
    ...seed,
    no: index + 1,
    time: SEED_TIMES[index] ?? 0.2 * index,
  }));
}

export function sshSeeds(): PacketSeed[] {
  return [
    { src: VM_IP, dst: TARGET_IP, protocol: 'ARP', length: 42, info: 'Who has 10.10.14.23? Tell 10.0.2.15' },
    { src: TARGET_IP, dst: VM_IP, protocol: 'ARP', length: 42, info: '10.10.14.23 is at 08:00:27:4e:66:a1' },
    { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 74, info: '52990 → 22 [SYN] Seq=0 Win=64240 Len=0 MSS=1460' },
    { src: TARGET_IP, dst: VM_IP, protocol: 'TCP', length: 74, info: '22 → 52990 [SYN, ACK] Seq=0 Ack=1 Win=65160 Len=0 MSS=1460' },
    { src: VM_IP, dst: TARGET_IP, protocol: 'TCP', length: 66, info: '52990 → 22 [ACK] Seq=1 Ack=1 Win=64240 Len=0' },
    { src: VM_IP, dst: TARGET_IP, protocol: 'SSH', length: 89, info: 'Client: SSH-2.0-OpenSSH_9.9' },
    { src: TARGET_IP, dst: VM_IP, protocol: 'SSH', length: 107, info: 'Server: SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.10' },
    { src: VM_IP, dst: TARGET_IP, protocol: 'SSH', length: 150, info: 'Key Exchange Init (curve25519-sha256)' },
    { src: TARGET_IP, dst: VM_IP, protocol: 'SSH', length: 150, info: 'Key Exchange Init (curve25519-sha256)' },
    { src: TARGET_IP, dst: VM_IP, protocol: 'SSH', length: 122, info: 'New Keys: Encrypted server → client' },
    { src: VM_IP, dst: TARGET_IP, protocol: 'SSH', length: 122, info: 'New Keys: Encrypted client → server' },
    { src: VM_IP, dst: TARGET_IP, protocol: 'SSH', length: 136, info: 'Encrypted packet (len=68) · userauth request j.doe' },
    { src: TARGET_IP, dst: VM_IP, protocol: 'SSH', length: 108, info: 'Encrypted packet (len=36) · userauth success' },
    { src: VM_IP, dst: TARGET_IP, protocol: 'SSH', length: 124, info: 'Encrypted packet (len=52) · channel open session' },
  ];
}
