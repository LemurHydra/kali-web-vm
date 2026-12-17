# Kali Web VM

A safe, simulated Kali Linux desktop that runs in the browser. It is a web app, not a real virtual machine: there is no Kali kernel and no real network traffic leaves the tab.

## Live demo

_Deployment link will be added after the first deploy._

## What is inside

- Boot screen, Kali-style desktop, dock, app menu, lock screen, restart and power off.
- Terminal with a virtual disk and working commands such as `ls`, `cd`, `cat`, `grep`, `find`, `curl`, `ping`, `nmap`, `gobuster`, `john` and `ssh`.
- A four-step Lab Guide: scan `lab.target`, find hidden web paths, crack the hash, then log in and read the flag.
- Files, text editor with save, live packet monitor, and settings with three themes, terminal text size and snapshot restore.
- Progress and files are saved in the browser with `localStorage`.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Build

```bash
npm run build
npm run preview
```

## Lab walkthrough

1. `nmap -sV lab.target`
2. `gobuster dir -u http://lab.target -w /usr/share/wordlists/dirb/common.txt`
3. `john --wordlist=/usr/share/wordlists/rockyou.txt hashes.txt`
4. `ssh j.doe@lab.target` (password: `kali2026`), then `cat flag.txt`

## Tech

Vite, React 19, TypeScript, local fonts (Space Grotesk and IBM Plex Mono) and `lucide-react`.

## Note

Kali Linux is a trademark of OffSec. This project is an independent, educational simulation and is not affiliated with OffSec.
