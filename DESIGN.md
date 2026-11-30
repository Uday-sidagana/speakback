# Design: Speakback

## Product thesis

Coding agents produce long stretches of output while developers context-switch, wait, or work away from the screen. Speakback makes the result listenable and the next turn reachable from a phone, without moving the coding agent or its files off the developer's machine.

## Target moment

“I asked Codex to investigate and fix the failing build. I need to step away. Tell me what it found, and let me give it the next instruction from my phone.”

## Core loop

1. Start Codex or Claude Code in a local PTY.
2. Work in the terminal or browser; output streams to all connected browser views.
3. Choose a short Speko-generated brief or listen to the recent output.
4. Dictate a follow-up, inspect the transcription, then explicitly send it.
5. Continue the same session from the connected device.

## Product principles

- **Local execution:** coding CLI, source, and tools remain on the user's machine.
- **Audible by choice:** nothing is read aloud without the user pressing Listen.
- **Confirm speech before action:** recognition errors must not silently become agent instructions.
- **Honest boundaries:** starting a session is supported now; arbitrary terminal attachment and public remote access are later work.
- **Useful listening:** a brief should state action, result, and blocker/next step, not narrate every token.

## Demo narrative

“I have a long-running agent, and I don't want to keep staring at the terminal. I start Codex here; this is still my actual local Codex process. When it finishes, I choose Quick brief. Speko turns the output into a short spoken update. I dictate a follow-up; Speakback shows me what it heard and waits for my confirmation before sending it. The phone view is the same session, not a recording or a fake chat.”

## Non-goals for the first demo

- Hosting arbitrary developer shells in a cloud sandbox.
- Remote internet access without a secure, explicit pairing mechanism.
- Controlling a terminal the bridge did not create.
- Claiming that a short summary replaces reviewing a diff or tool approval.

## Success signals to instrument next

- Time from agent completion to the user hearing its result.
- Brief playback completion and replay rate.
- Voice transcription correction rate.
- Follow-up completion rate after listening.
- User-rated usefulness compared with reading the same output.
