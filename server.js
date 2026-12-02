import 'dotenv/config';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import pty from 'node-pty';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = app.listen(Number(process.env.PORT || 4173), process.env.HOST || '127.0.0.1');
const wss = new WebSocketServer({ noServer: true });
const pairCode = process.env.PAIR_CODE || String(crypto.randomInt(100000, 1000000));
const clients = new Set();
const sessions = new Map();
const attempts = new Map();
const apiKey = process.env.SPEKO_API_KEY;
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(here, 'public')));
app.get('/vendor/xterm.js', (_req, res) => res.sendFile(path.join(here, 'node_modules/@xterm/xterm/lib/xterm.js')));
app.get('/vendor/xterm.css', (_req, res) => res.sendFile(path.join(here, 'node_modules/@xterm/xterm/css/xterm.css')));
app.get('/vendor/xterm-fit.js', (_req, res) => res.sendFile(path.join(here, 'node_modules/@xterm/addon-fit/lib/addon-fit.js')));

function broadcast(data) {
  const payload = JSON.stringify(data);
  for (const ws of clients) if (ws.readyState === 1) ws.send(payload);
}

function authorized(req, res) {
  const supplied = req.get('x-pair-code') || '';
  if (supplied.length === pairCode.length && crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(pairCode))) return true;
  const ip = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter(t => now - t < 60000);
  recent.push(now); attempts.set(ip, recent);
  res.status(recent.length > 12 ? 429 : 401).json({ error: recent.length > 12 ? 'Too many pairing attempts. Wait a minute and try again.' : 'Pair this device before using Speko voice.' });
  return false;
}

app.get('/api/status', (_req, res) => res.json({ spekoReady: Boolean(apiKey), sessions: [...sessions.values()].map(({ id, label, cli, alive }) => ({ id, label, cli, alive })) }));
function readSSE(buffer) {
  let text = '';
  for (const line of buffer.toString().split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const raw = line.slice(5).trim();
    if (!raw || raw === '[DONE]') continue;
    try {
      const frame = JSON.parse(raw);
      text += frame.choices?.[0]?.delta?.content || frame.choices?.[0]?.message?.content || frame.delta?.text || frame.text || '';
    } catch {}
  }
  return text;
}

function pcm16MonoToWav(pcm, sampleRate) {
  const data = pcm.length % 2 === 0 ? pcm : pcm.subarray(0, pcm.length - 1);
  const wav = Buffer.allocUnsafe(44 + data.length);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + data.length, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(data.length, 40);
  data.copy(wav, 44);
  return wav;
}

app.post('/api/listen', async (req, res) => {
  if (!authorized(req, res)) return;
  if (!apiKey) return res.status(503).json({ error: 'Add SPEKO_API_KEY to .env to enable Speko voice.' });
  const { text, mode = 'summary' } = req.body || {};
  if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'There is no terminal output to read yet.' });
  let speech = text.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\r/g, '').slice(-4500).trim();
  if (mode === 'summary') {
    try {
      const response = await fetch('https://api.speko.dev/v1/complete', {
        method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent: { language: 'en-US', optimizeFor: 'latency' }, maxTokens: 180, temperature: 0.2,
          systemPrompt: 'Summarize the recent terminal output for a developer listening hands-free. Say what the coding agent did, the result, and any next action or blocker. Be accurate, concise (under 90 words), and do not invent details.',
          messages: [{ role: 'user', content: speech }] })
      });
      const stream = await response.arrayBuffer();
      if (response.ok) speech = readSSE(Buffer.from(stream)) || speech;
      else console.warn('Speko completion returned', response.status);
    } catch (err) { console.warn('Speko completion unavailable:', err.message); }
  }
  try {
    const response = await fetch('https://api.speko.dev/v1/synthesize', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: speech.slice(0, 4800), intent: { language: 'en-US', optimizeFor: 'latency' }, workload: 'narration' })
    });
    if (!response.ok) return res.status(response.status).json({ error: `Speko synthesis failed (${response.status}). Check your API key and credits.` });
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const spekoFormat = response.headers.get('x-speko-audio-format') || '';
    const audioFormat = `${spekoFormat} ${contentType}`.trim();
    let audioBytes = Buffer.from(await response.arrayBuffer());
    if (/pcm/i.test(audioFormat) && !/wav/i.test(audioFormat)) {
      const sampleRate = Number(audioFormat.match(/rate\s*=\s*(\d+)/i)?.[1]);
      if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 192000) {
        return res.status(502).json({ error: `Speko returned raw PCM without a usable sample rate (${audioFormat}).` });
      }
      audioBytes = pcm16MonoToWav(audioBytes, sampleRate);
      res.setHeader('Content-Type', 'audio/wav');
    } else {
      const hintedType = spekoFormat.toLowerCase().startsWith('audio/') ? spekoFormat : /wav/i.test(spekoFormat) ? 'audio/wav' : /mp3|mpeg/i.test(spekoFormat) ? 'audio/mpeg' : contentType;
      res.setHeader('Content-Type', hintedType);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Speakback-Text', encodeURIComponent(speech.slice(0, 500)));
    res.send(audioBytes);
  } catch (err) { res.status(502).json({ error: `Could not reach Speko: ${err.message}` }); }
});

app.post('/api/transcribe', express.raw({ type: ['audio/wav', 'audio/mpeg', 'application/octet-stream'], limit: '12mb' }), async (req, res) => {
  if (!authorized(req, res)) return;
  if (!apiKey) return res.status(503).json({ error: 'Add SPEKO_API_KEY to .env to enable Speko speech recognition.' });
  if (!req.body?.length) return res.status(400).json({ error: 'No voice recording was received.' });
  try {
    const response = await fetch('https://api.speko.dev/v1/transcribe', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': req.get('content-type') || 'audio/wav', 'X-Speko-Intent': JSON.stringify({ language: 'en-US', optimizeFor: 'latency' }), 'X-Speko-Stt-Options': JSON.stringify({ workload: 'conversation' }) },
      body: req.body
    });
    const stream = await response.text();
    if (!response.ok) return res.status(response.status).json({ error: `Speko transcription failed (${response.status}). Check your API key and credits.` });
    let transcript = '', finalText = '';
    for (const event of stream.split(/\r?\n\r?\n/)) {
      const eventName = event.match(/^event:\s*(.+)$/m)?.[1]?.trim();
      const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
      if (!data || data === '[DONE]') continue;
      try { const frame = JSON.parse(data); if (eventName === 'transcript') transcript += frame.text || ''; if (eventName === 'done') finalText = frame.text || ''; if (eventName === 'error') throw new Error(frame.error || 'Transcription failed.'); } catch (err) { if (err instanceof SyntaxError) continue; throw err; }
    }
    const text = (finalText || transcript).trim();
    if (!text) return res.status(422).json({ error: 'Speko did not detect any speech. Try again closer to your microphone.' });
    res.json({ text });
  } catch (err) { res.status(502).json({ error: `Could not transcribe with Speko: ${err.message}` }); }
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const ip = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 12) return socket.destroy();
  recent.push(now); attempts.set(ip, recent);
  const supplied = url.searchParams.get('code') || '';
  const matches = supplied.length === pairCode.length && crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(pairCode));
  if (url.pathname !== '/ws' || !matches) return socket.destroy();
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws));
});

wss.on('connection', ws => {
  clients.add(ws);
  ws.send(JSON.stringify({ type: 'sessions', sessions: [...sessions.values()].map(({ id, label, cli, alive }) => ({ id, label, cli, alive })) }));
  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (msg.type === 'start') {
      const isSharedScreen = msg.cli === 'screen';
      const cli = isSharedScreen ? 'screen' : msg.cli === 'claude' ? 'claude' : 'codex';
      const screenName = String(msg.screenName || 'speakback');
      if (isSharedScreen && !/^[A-Za-z0-9_-]{1,64}$/.test(screenName)) {
        ws.send(JSON.stringify({ type: 'error', message: 'Use a screen session name with letters, numbers, underscores, or hyphens.' }));
        return;
      }
      if (isSharedScreen) {
        const found = spawnSync('screen', ['-ls'], { encoding: 'utf8' });
        if (found.error) {
          ws.send(JSON.stringify({ type: 'error', message: 'Could not start the screen terminal multiplexer. Check that `screen` is installed.' }));
          return;
        }
        const entries = `${found.stdout || ''}\n${found.stderr || ''}`.split(/\r?\n/);
        const names = entries.map(line => line.match(/\d+\.([A-Za-z0-9_-]+)(?:\s|$)/)?.[1]).filter(Boolean);
        const sessionExists = names.includes(screenName);
        if (!sessionExists) {
          const hint = names.length ? ` Available session name${names.length > 1 ? 's' : ''}: ${names.join(', ')}.` : ` In Warp, run: screen -S ${screenName} — then start Codex or Claude Code inside it.`;
          ws.send(JSON.stringify({ type: 'error', message: `No screen session named “${screenName}”.${hint}` }));
          return;
        }
      }
      const id = crypto.randomUUID();
      try {
        const args = isSharedScreen ? ['-x', screenName] : [];
        const label = isSharedScreen ? `Warp session · ${screenName}` : `${cli === 'codex' ? 'Codex' : 'Claude Code'} · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        const { TMUX: _tmux, STY: _screen, ...baseEnv } = process.env;
        const proc = pty.spawn(cli, args, { name: 'xterm-256color', cols: 100, rows: 28, cwd: os.homedir(), env: { ...baseEnv, TERM: 'xterm-256color' } });
        const session = { id, label, cli, proc, alive: true, buffer: '' };
        sessions.set(id, session);
        proc.onData(data => { session.buffer = (session.buffer + data).slice(-200000); broadcast({ type: 'output', id, data }); });
        proc.onExit(({ exitCode }) => { session.alive = false; broadcast({ type: 'exit', id, exitCode }); });
        broadcast({ type: 'started', session: { id, label: session.label, cli, alive: true } });
      } catch (err) { ws.send(JSON.stringify({ type: 'error', message: `Could not start ${cli}. Is its CLI installed and logged in? (${err.message})` })); }
    }
    if (msg.type === 'input') sessions.get(msg.id)?.proc.write(String(msg.data || ''));
    if (msg.type === 'select') { const session = sessions.get(msg.id); if (session) ws.send(JSON.stringify({ type: 'snapshot', id: session.id, data: session.buffer, label: session.label, cli: session.cli })); }
    if (msg.type === 'resize') sessions.get(msg.id)?.proc.resize(Math.max(40, Math.min(240, msg.cols | 0)), Math.max(10, Math.min(80, msg.rows | 0)));
    if (msg.type === 'stop') { const session = sessions.get(msg.id); if (session?.alive) session.proc.kill(); }
  });
  ws.on('close', () => clients.delete(ws));
});

server.on('listening', () => {
  const address = process.env.HOST || '127.0.0.1';
  console.log(`\n  Speakback is listening at http://${address}:${server.address().port}`);
  console.log(`  Pairing code: ${pairCode}`);
  console.log(`  Speko voice: ${apiKey ? 'enabled' : 'disabled (set SPEKO_API_KEY in .env)'}`);
  console.log('  Keep this server on a trusted device/network: terminal sessions have the permissions of your user account.\n');
});

function shutdown() {
  for (const session of sessions.values()) if (session.alive) session.proc.kill();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
