# Speakback

**Your coding agent, in your ears.** Speakback lets you hear what Codex or Claude Code just did, then continue the same session by typing or dictating a follow-up.

> **Demo video:** Coming soon. The video brief and script are in [DEMO_VIDEO_SCRIPT.md](DEMO_VIDEO_SCRIPT.md).

## The idea

Coding agents can return long answers while you're away from the screen or focused on something else. Speakback keeps the coding agent running on your own computer and adds a browser interface for listening and continuing the conversation.

## What you can do

- Launch Codex CLI or Claude Code CLI in a real local terminal session.
- Watch and type into the same live terminal from a browser.
- Ask Speko for a short spoken brief of recent output, or listen to the output read aloud.
- Dictate a follow-up; Speko transcribes it, and you review and confirm it before it is sent to the agent.
- Connect another browser on the same trusted Wi-Fi network and continue the live session there.

The command-line agent, tools, and files run on the computer hosting Speakback. Speko handles the voice transcription, brief generation, and speech synthesis.

## Run it locally

You need Node.js 20 or newer, at least one of Codex CLI or Claude Code CLI installed and signed in, and a Speko API key from [platform.speko.ai](https://platform.speko.ai). Voice features use Speko credits.

```bash
git clone https://github.com/Uday-sidagana/speakback.git
cd speakback
npm install
cp .env.example .env
```

Open `.env` in a text editor and set `SPEKO_API_KEY`:

```env
SPEKO_API_KEY=your_speko_api_key
HOST=127.0.0.1
PORT=4173
```

Start Speakback:

```bash
npm start
```

Open **http://127.0.0.1:4173** and enter the pairing code printed in the terminal. Choose Codex or Claude Code to launch it. The CLI starts in your home directory; tell it which project folder to work in.

## Using Speakback

1. Start a session and give your coding agent a task in the terminal pane.
2. Use the terminal or the follow-up input to continue typing.
3. Choose **Quick brief** to hear a short summary, or **Read it all** to hear recent output.
4. Select **Voice input**, speak, and stop the recording when you're done.
5. Review the transcription. Choose **Send to agent** to submit it, or cancel and try again.
6. Use **Stop** to end the active CLI process.

## Try a quick demo

Ask the agent:

> Inspect this project and explain its main purpose, how to run it, and one improvement you'd make first. Don't edit any files.

When it responds, select **Quick brief** and listen. Then dictate: “Give me the improvement as a three-step plan, but don't make the changes yet.” Review the transcript and confirm it. This shows the listen-and-continue loop without asking the agent to modify your project.

## Use a phone on the same Wi-Fi

By default, Speakback listens only on your computer. To connect a phone or another device on the **same trusted private network**, change the host in `.env`:

```env
HOST=0.0.0.0
```

Restart Speakback, open `http://<computer-LAN-IP>:4173` on the other device, and enter the pairing code printed by the server. All paired browsers share the active session. Anyone who can pair can control the terminal with your user permissions, so use this only on a network you trust. **Do not expose port 4173 directly to the public internet.** Access from outside your local network is not implemented yet.

## How it works

```text
Browser on this computer or trusted LAN
  ├─ WebSocket: terminal output, keystrokes, and resize
  ▼
Speakback local bridge (Node.js + node-pty)
  ├─ launches Codex or Claude Code as a local PTY process
  └─ sends voice requests to Speko over HTTPS
       ├─ Quick brief: /complete → /synthesize
       ├─ Read it all: /synthesize
       └─ Voice input: /transcribe
```

The Speko key is read by the local server and never sent to browser code. When you ask Speakback to listen, recent terminal output is sent to Speko for summarization or speech synthesis. Voice recordings are sent to Speko for transcription. The transcript is shown in the browser before it is sent to the coding CLI.

## Current boundaries

- Speakback starts sessions it owns; it does not attach to an existing Warp tab or terminal process.
- A session exists in memory and ends when Speakback stops.
- Browser-based phone access works on the same trusted Wi-Fi. Secure access over the public internet is not implemented.
- The voice flow depends on a working Speko API key, available credits, browser microphone permission, and browser audio support.

## Project notes

- [Design notes](DESIGN.md)
