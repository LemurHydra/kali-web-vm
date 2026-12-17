# Linux Web VM

A real Linux machine that runs in your browser tab. The Terminal boots a real Debian GNU/Linux 12 (bookworm) i386 userland on an emulated x86 Linux kernel using the [CheerpX](https://cheerpx.io/) engine. Bash, coreutils, Python 3, gcc, git, vim and curl are real binaries. Your files are saved in a disk overlay in this browser (IndexedDB), so they persist across reloads.

## Live demo

https://kali-web-vm.vercel.app

## What is inside

- Boot screen, desktop, dock, app menu, lock screen, restart and power off.
- Terminal running a real Debian bash login shell through xterm.js and CheerpX.
- VM Guide with real commands to try: inspect the kernel, edit files, compile C, run Python.
- Settings with three wallpaper themes, terminal text size, and a disk reset ("Restore snapshot").
- No network card is attached: internet installs and scans of other hosts do not work. The VM engine loads from `leaningtech.com` and the root disk streams from `webvm.io`, so the first boot needs internet access. No code leaves your tab.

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

Vite, React 19, TypeScript, `@xterm/xterm`, `@xterm/addon-fit`, CheerpX 1.5.4, local fonts (Space Grotesk and IBM Plex Mono) and `lucide-react`.

## Notes

CheerpX is free for personal and non-commercial use. Debian is a trademark of Software in the Public Interest. This project is an independent demo and is not affiliated with Leaning Technologies, OffSec or the Debian Project.
