# Speakback

**Your coding agent, in your ears.** Speakback launches Codex or Claude Code in a real local terminal, streams the session to a responsive browser UI, and uses Speko to turn the latest output into an audio brief or a read-aloud.

The demo is built around an everyday pain: a developer kicks off a long coding-agent task and wants to step away, listen to the result, and dictate the next instruction without losing the thread.

## What works in this first cut

- Launch Codex CLI or Claude Code CLI in a local pseudo-terminal.
- See and control the same live terminal from the browser.
- Hear a concise AI-generated update or read the latest terminal output aloud with Speko.
- Dictate a follow-up using browser speech recognition; review the transcript and confirm before it reaches the agent.
- Keep the coding process and source code on the machine running Speakback.
- Pair each browser with a short code printed by the local server.

## Run locally

Requirements: Node.js 20+, Codex CLI and/or Claude Code CLI installed and authenticated.

```bash
npm install
cp .env.example .env
# Add SPEKO_API_KEY from platform.speko.ai to .env
npm start
```

Open `http://127.0.0.1:4173` and enter the pairing code printed by the server. Choose Codex or Claude Code to launch a session. The API key stays on the local server and is never sent to browser code.

Without a Speko API key, the terminal interface still works, but voice playback is disabled.

## Listen from another device

For a quick demo, bind to a trusted private network by setting `HOST=0.0.0.0`, then open `http://<your-computer-LAN-IP>:4173` on a device connected to that same network and enter the pairing code. Change the pairing code before sharing the network. The pairing code grants access to a live terminal running with your user permissions. Do not expose the port to the public internet; a future remote mode should use an authenticated tunnel and explicit session approvals.

## Architecture

```text
Browser (desktop or phone)
    │  WebSocket: terminal output, keystrokes, resize
    ▼
Speakback local bridge (Node.js + node-pty)
    │  launches Codex CLI or Claude Code as a normal local PTY process
    └── HTTPS ──► Speko /complete (brief) ──► Speko /synthesize (audio)
```

The terminal is a normal local CLI process, not a remote shell hosted by Speakback. The browser connects to the local bridge. In brief mode, recent output is summarized by Speko before speech synthesis. In read-aloud mode, terminal output goes directly to Speko synthesis. Dictated text is displayed for confirmation before it is typed into the CLI.

## Current limits

- This version starts sessions from Speakback. It does not attach to an already-running Warp tab; a PTY must be created by the bridge to safely stream and control it.
- Sessions live in memory and end when the local server stops.
- Phone dictation uses the browser's Web Speech API and depends on browser support. Text entry always works.
- For a public mobile demo, use a protected private tunnel; open LAN pairing is intended only for a trusted network.

## Product direction

1. Make hands-free listening excellent: concise briefs, read-aloud, pause/resume, and “what changed?” follow-ups.
2. Add robust remote pairing, persistent sessions, and explicit approval for destructive terminal actions.
3. Add attachable local sessions where terminal multiplexers (such as tmux) can provide a stable, permissioned session.
4. Measure whether voice actually helps: time to hear a completed run, follow-up latency, repeat listens, and user-reported usefulness.

## Design

See [DESIGN.md](DESIGN.md) for the product thesis, constraints, and demo story.
