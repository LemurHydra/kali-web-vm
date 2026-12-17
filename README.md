# Linux Web VM

A real Linux machine that runs in your browser tab. The Terminal boots a real Debian GNU/Linux 12 (bookworm) i386 userland on an emulated x86 Linux kernel using the [CheerpX](https://cheerpx.io/) engine. Bash, coreutils, Python 3, gcc, git, vim and curl are real binaries. Your files are saved in a disk overlay in this browser (IndexedDB), so they persist across reloads.

## Live demo

https://kali-web-vm.vercel.app

## What is inside

- Boot screen, desktop, dock, app menu, lock screen, restart and power off.
- Terminal running a real Debian bash login shell through xterm.js and CheerpX. The shell runs as root inside the browser sandbox (`/home/user` stays the home directory), because the image has no `sudo` and `apt` needs root.
- VM Guide with real commands to try: inspect the kernel, edit files, compile C, run Python, go online.
- Settings with three wallpaper themes, terminal text size, optional Tailscale network, and a disk reset ("Restore snapshot").
- Network is off by default. The VM always has a routing network: loopback for `127.0.0.0/8`, and an offline stub for every other address that refuses TCP connections and answers DNS queries with REFUSED. So `curl`, `git` and `apt` fail at once with an error instead of hanging while the network is off. The VM engine loads from `leaningtech.com` and the root disk streams from `webvm.io`, so the first boot needs internet access. No code leaves your tab.

## Network (optional, Tailscale)

The VM can join your [Tailscale](https://tailscale.com/) network through CheerpX's built-in userspace Tailscale stack. This is off by default.

1. Open **Settings → Network (Tailscale)** and turn the switch on (or click the Wi-Fi icon in the top bar).
2. The page reloads, creates the Tailscale network, adds it to the VM's router, and starts the interactive login. The Network panel opens when the login link is ready.
3. Click **Open Tailscale login**, sign in, and approve the new machine.
4. The panel changes to **Online** and shows the VM's tailnet IP.

Now `curl` can reach machines in your tailnet. To reach the public internet (including Debian package mirrors for `apt`), your tailnet needs an **exit node**:

```bash
# on a machine that is already in your tailnet
tailscale set --advertise-exit-node
# then approve it: login.tailscale.com -> Machines -> that machine -> Edit route settings
```

Then test from the VM Terminal:

```bash
curl -I https://example.com
apt update
```

Notes:

- Interactive login only. This app does not ship a Tailscale auth key in its public bundle, because anyone could use that key to join your tailnet.
- Tailscale node state is not saved by CheerpX, so each page reload asks you to sign in again. Each reload adds a new node named `js` to your tailnet; delete old ones in the Tailscale admin console.
- Turning the network on or off restarts the VM page. Files stay on the browser disk. While the network is off, or before Tailscale reports Running, outbound traffic goes to the offline stub and fails at once.
- Joining your tailnet alone does not give internet access. Without an exit node, only tailnet machines are reachable.
- Low-level checks such as `ping` (ICMP) are not available. Use `curl` or `wget` to test connectivity.

## What this is not

- It is not Kali Linux. It uses Debian, the distribution Kali is based on, and has no Kali tools.
- It is not a hardware virtual machine. CheerpX emulates an x86 Linux userland and kernel in WebAssembly, with no systemd, no graphical desktop and no kernel modules.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

The dev server and the Vercel deployment send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. These headers are required for `SharedArrayBuffer`, which CheerpX needs. On Vercel they come from `vercel.json`.

## Build

```bash
npm run build
npm run preview
```

## Tech

Vite, React 19, TypeScript, `@xterm/xterm`, `@xterm/addon-fit`, CheerpX 1.5.4, local fonts (Archivo Variable and IBM Plex Mono) and `lucide-react`.

## Notes

CheerpX is free for personal and non-commercial use. Debian is a trademark of Software in the Public Interest. This project is an independent demo and is not affiliated with Leaning Technologies, OffSec or the Debian Project.
