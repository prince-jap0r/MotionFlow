import { app, BrowserWindow, ipcMain, dialog, protocol, shell, safeStorage, desktopCapturer } from 'electron';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import ffmpegStatic from 'ffmpeg-static';
import {
  buildAudioFilterGraph,
  buildFfmpegExportArgs,
  detectHardwareEncoders,
  parseFfmpegProgressBlock,
  selectEncoderChain,
  validateExportWithFfprobe
} from './exportEngine';
import type { ConcreteEncoderId, ExportStartRequest, ExportStartResponse } from '../src/types/export';
import type { ExportAudioItem } from '../src/types/global';

const DIST = path.join(__dirname, '../dist');
const unpacked = (p: string) => p.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
const FFMPEG = ffmpegStatic ? unpacked(ffmpegStatic) : 'ffmpeg';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4'
};
const MEDIA_EXT = ['.mp4', '.mov', '.webm', '.png', '.jpg', '.jpeg', '.webp', '.mp3', '.wav', '.m4a', '.ttf', '.otf', '.woff', '.woff2'];

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }
]);

/** Serves a local file with Range support so video/audio can seek. */
function serveFile(file: string, request: Request): Response {
  let size: number;
  try { size = fs.statSync(file).size; } catch { return new Response('Not found', { status: 404 }); }
  const headers: Record<string, string> = {
    'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*'
  };
  const range = request.headers.get('range')?.match(/bytes=(\d*)-(\d*)/);
  let start = 0;
  let end = size - 1;
  if (range && size > 0) {
    if (range[1]) start = Number(range[1]);
    if (range[2]) end = Math.min(Number(range[2]), size - 1);
    if (!range[1] && range[2]) { start = Math.max(0, size - Number(range[2])); end = size - 1; }
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = String(size === 0 ? 0 : end - start + 1);
  const body = size === 0 ? null : (Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream);
  return new Response(body, { status: range ? 206 : 200, headers });
}

function handleApp(request: Request): Response {
  const url = new URL(request.url);
  if (url.pathname === '/__media__') {
    const file = url.searchParams.get('p') ?? '';
    if (!MEDIA_EXT.includes(path.extname(file).toLowerCase())) return new Response('Forbidden', { status: 403 });
    return serveFile(file, request);
  }
  const file = path.join(DIST, decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST + path.sep)) return new Response('Forbidden', { status: 403 });
  return serveFile(file, request);
}

let win: BrowserWindow | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#09090b',
    title: 'MotionFlow Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // a file dropped outside the media bin must not navigate the window away
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win?.webContents.getURL()) e.preventDefault();
  });
  if (process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else win.loadURL('app://studio/index.html');
}

app.whenReady().then(() => {
  protocol.handle('app', handleApp);
  createWindow();
});
app.on('window-all-closed', () => {
  job?.proc.kill();
  if (process.platform !== 'darwin') app.quit();
});

// ───────────── files & dialogs ─────────────
ipcMain.handle('dialog:openMedia', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Media', extensions: [...MEDIA_EXT.map((e) => e.slice(1)), 'srt'] }]
  });
  if (result.canceled) return [];
  return result.filePaths.map((p) => ({ path: p, name: path.basename(p), ext: path.extname(p).toLowerCase() }));
});

ipcMain.handle('file:readText', (_e, file: string) => {
  if (path.extname(file).toLowerCase() !== '.srt') throw new Error('শুধু .srt পড়া যাবে');
  return fs.readFileSync(file, 'utf-8');
});

async function saveAs(content: string, defaultName: string, name: string, ext: string) {
  const result = await dialog.showSaveDialog({ defaultPath: defaultName, filters: [{ name, extensions: [ext] }] });
  if (result.canceled || !result.filePath) return { saved: false };
  fs.writeFileSync(result.filePath, content, 'utf-8');
  return { saved: true, filePath: result.filePath };
}
ipcMain.handle('project:save', (_e, json: string, name?: string) => saveAs(json, name || 'project.mfs.json', 'MotionFlow Project', 'json'));
ipcMain.handle('text:save', async (_e, content: string, name: string) => (await saveAs(content, name, 'Subtitles', 'srt')).saved);

ipcMain.handle('project:load', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'MotionFlow Project', extensions: ['json'] }] });
  if (result.canceled || result.filePaths.length === 0) return { loaded: false };
  return { loaded: true, filePath: result.filePaths[0], content: fs.readFileSync(result.filePaths[0], 'utf-8') };
});

ipcMain.handle('export:selectPath', async (_e, defaultName?: string) => {
  const result = await dialog.showSaveDialog({
    defaultPath: defaultName || 'motionflow-output.mp4',
    filters: [{ name: 'MP4 Video', extensions: ['mp4'] }]
  });
  return result.canceled || !result.filePath ? null : result.filePath;
});

ipcMain.handle('shell:showItem', (_e, file: string) => shell.showItemInFolder(file));

// ───────────── MP4 export ─────────────
function toLocalPath(src: string): string {
  if (!src.startsWith('file://')) return src;
  try {
    return fileURLToPath(src);
  } catch {
    const stripped = decodeURIComponent(src.replace(/^file:\/\//i, ''));
    return process.platform === 'win32' && /^\/[A-Za-z]:/.test(stripped) ? stripped.slice(1) : stripped;
  }
}

function resolveSource(src: string): string {
  if (src.startsWith('file://')) return toLocalPath(src);
  if (src.startsWith('./sounds/') && !src.includes('..')) {
    const root = process.env.VITE_DEV_SERVER_URL ? path.join(__dirname, '../public') : DIST;
    return unpacked(path.join(root, src));
  }
  throw new Error(`এই মিডিয়াটি এক্সপোর্ট করা যাবে না, আবার ইমপোর্ট করুন: ${src.slice(0, 60)}`);
}

const hasAudioStream = (file: string) =>
  new Promise<boolean>((resolve) => {
    let log = '';
    const p = spawn(FFMPEG, ['-hide_banner', '-i', file]);
    p.stderr.on('data', (d) => (log += d));
    p.on('error', () => resolve(false));
    p.on('close', () => resolve(/Stream #.*Audio:/.test(log)));
  });

interface Job {
  proc: ChildProcessWithoutNullStreams;
  log: string;
  done: Promise<number | null>;
  tmp: string;
  out: string;
  encoderUsed: ConcreteEncoderId;
  duration: number;
  width: number;
  height: number;
  fps: number;
  expectAudio: boolean;
  cancelled: boolean;
}
let job: Job | null = null;

ipcMain.handle('export:detectEncoders', async (_e, forceRefresh = false) => {
  return detectHardwareEncoders(FFMPEG, Boolean(forceRefresh));
});

ipcMain.handle('export:start', async (event, req: ExportStartRequest): Promise<ExportStartResponse> => {
  if (job) throw new Error('Another export is already running.');
  if (!req.outPath.toLowerCase().endsWith('.mp4')) {
    throw new Error('Only MP4 output format is supported.');
  }

  const resolvedAudio: { item: ExportAudioItem; file: string }[] = [];
  for (const a of req.audio) {
    const file = resolveSource(a.src);
    if (!fs.existsSync(file)) throw new Error(`Missing audio/media file: ${file}`);
    if (!(await hasAudioStream(file))) continue;
    resolvedAudio.push({ item: a, file });
  }

  const audioPlan = buildAudioFilterGraph(resolvedAudio, req.duration, req.audioSettings);
  const report = await detectHardwareEncoders(FFMPEG, false);
  const candidates = selectEncoderChain(req.encoder, report);
  const tmp = `${req.outPath}.part.${Date.now()}.mp4`;

  let lastErr = '';
  for (let idx = 0; idx < candidates.length; idx++) {
    const encoderUsed = candidates[idx];
    const args = buildFfmpegExportArgs(req, encoderUsed, audioPlan, tmp);
    const proc = spawn(FFMPEG, args);
    const j: Job = {
      proc,
      log: '',
      tmp,
      out: req.outPath,
      encoderUsed,
      duration: req.duration,
      width: req.width,
      height: req.height,
      fps: req.fps,
      expectAudio: audioPlan.streamCount > 0,
      cancelled: false,
      done: Promise.resolve(null)
    };
    let settled = false;
    j.done = new Promise((resolve) => {
      proc.on('error', (err) => {
        j.log += err.message;
        settled = true;
        resolve(-1);
      });
      proc.on('close', (code) => {
        settled = true;
        resolve(code);
      });
    });
    proc.stderr.on('data', (d) => {
      const text = String(d);
      const prog = parseFfmpegProgressBlock(text, req.duration);
      if (prog) {
        try { event.sender.send('export:progress', prog); } catch {}
      } else {
        j.log = (j.log + text).slice(-4000);
      }
    });
    proc.stdin.on('error', () => {});

    // Give encoder 150ms to catch immediate init/driver failures so fallback triggers cleanly
    await new Promise((r) => setTimeout(r, 150));
    if (settled) {
      lastErr = j.log || `${encoderUsed} exited immediately.`;
      fs.rmSync(tmp, { force: true });
      continue;
    }

    job = j;
    return {
      encoderUsed,
      fallbackUsed: idx > 0,
      fallbackReason: idx > 0 ? lastErr.slice(0, 200) : undefined,
      transferMode: req.transferMode,
      tmpPath: tmp
    };
  }
  throw new Error(`All encoders failed. Last error: ${lastErr || 'Unknown error'}`);
});

ipcMain.handle('export:frame', async (_e, data: ArrayBuffer) => {
  if (!job) throw new Error('No active export job.');
  if (job.cancelled) throw new Error('Export cancelled.');
  if (job.proc.exitCode !== null || job.proc.stdin.destroyed) {
    throw new Error(`FFmpeg closed unexpectedly: ${job.log}`);
  }
  const stdin = job.proc.stdin;
  const buf = Buffer.from(data);
  if (!stdin.write(buf)) {
    await Promise.race([new Promise((r) => stdin.once('drain', r)), job.done]);
  }
});

ipcMain.handle('export:finish', async () => {
  if (!job) throw new Error('No active export job.');
  const j = job;
  try {
    j.proc.stdin.end();
  } catch {}
  const code = await j.done;
  job = null;
  if (j.cancelled) {
    fs.rmSync(j.tmp, { force: true });
    throw new Error('Export cancelled.');
  }
  if (code !== 0) {
    fs.rmSync(j.tmp, { force: true });
    throw new Error(`FFmpeg failed (exit ${code}): ${j.log}`);
  }

  // Validate temporary output BEFORE overwriting any existing user file
  const validation = await validateExportWithFfprobe(FFMPEG, j.tmp, {
    width: j.width,
    height: j.height,
    fps: j.fps,
    durationSec: j.duration,
    expectAudio: j.expectAudio
  });
  if (!validation.valid) {
    fs.rmSync(j.tmp, { force: true });
    return { ok: false, validation: { ...validation, filePath: j.out } };
  }

  fs.renameSync(j.tmp, j.out);
  return { ok: true, validation: { ...validation, filePath: j.out } };
});

ipcMain.handle('export:validate', async (_e, req: { filePath: string; width: number; height: number; fps: number; durationSec: number; expectAudio: boolean }) => {
  return validateExportWithFfprobe(FFMPEG, req.filePath, req);
});

ipcMain.handle('export:cancel', async () => {
  if (!job) return;
  const j = job;
  j.cancelled = true;
  job = null;
  try { j.proc.stdin.destroy(); } catch {}
  try { j.proc.kill('SIGTERM'); } catch {}
  const killTimer = setTimeout(() => { try { j.proc.kill('SIGKILL'); } catch {} }, 1500);
  await j.done;
  clearTimeout(killTimer);
  fs.rmSync(j.tmp, { force: true });
});

// ───────────── Multi-Provider Voice Studio (BYOK: Cartesia / ElevenLabs / OpenAI) ─────────────
const cartesiaHeaders = (key: string) => ({ 'X-API-Key': key, 'Cartesia-Version': '2024-11-13' });

ipcMain.handle('tts:test', async (_e, apiKey: string, provider: string = 'cartesia') => {
  try {
    if (provider === 'elevenlabs') {
      const res = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': apiKey } });
      return res.ok ? { ok: true, message: 'ElevenLabs সংযোগ সফল!' } : { ok: false, message: `ElevenLabs Error ${res.status}` };
    }
    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${apiKey}` } });
      return res.ok ? { ok: true, message: 'OpenAI TTS সংযোগ সফল!' } : { ok: false, message: `OpenAI Error ${res.status}` };
    }
    const res = await fetch('https://api.cartesia.ai/voices', { headers: cartesiaHeaders(apiKey) });
    return res.ok ? { ok: true, message: 'Cartesia সংযোগ সফল!' } : { ok: false, message: `Error ${res.status}: Key যাচাই করা যায়নি` };
  } catch {
    return { ok: false, message: 'নেটওয়ার্ক এরর — ইন্টারনেট চেক করুন' };
  }
});

ipcMain.handle('tts:listVoices', async (_e, r: { provider: string; apiKey: string }) => {
  if (!r.apiKey?.trim()) return [];
  try {
    if (r.provider === 'elevenlabs') {
      const res = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': r.apiKey.trim() } });
      if (!res.ok) return [];
      const data = await res.json() as any;
      return (data.voices || []).map((v: any) => ({ id: v.voice_id, name: v.name, language: v.labels?.language || '' }));
    }
    if (r.provider === 'openai') {
      return ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'].map((id) => ({ id, name: `OpenAI ${id}`, language: 'multi' }));
    }
    const res = await fetch('https://api.cartesia.ai/voices', { headers: cartesiaHeaders(r.apiKey.trim()) });
    if (!res.ok) return [];
    const data = await res.json() as any;
    const list = Array.isArray(data) ? data : (data.data || []);
    return list.map((v: any) => ({ id: v.id, name: v.name, language: v.language || '' }));
  } catch {
    return [];
  }
});

ipcMain.handle('tts:generate', async (_e, r: {
  provider?: string;
  apiKey: string;
  voiceId: string;
  text: string;
  language: string;
  modelId?: string;
  baseUrl?: string;
}) => {
  const provider = r.provider || 'cartesia';
  const dir = path.join(app.getPath('userData'), 'voice');
  fs.mkdirSync(dir, { recursive: true });
  const ext = provider === 'cartesia' ? 'wav' : 'mp3';
  const key = `${provider}|${r.voiceId}|${r.language}|${r.modelId || ''}|${r.text}`;
  const file = path.join(dir, `${createHash('sha1').update(key).digest('hex')}.${ext}`);

  if (!fs.existsSync(file)) {
    let res: Response;
    if (provider === 'elevenlabs') {
      res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(r.voiceId)}`, {
        method: 'POST',
        headers: { 'xi-api-key': r.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: r.text,
          model_id: r.modelId || 'eleven_multilingual_v2',
          voice_settings: { stability: 0.45, similarity_boost: 0.75 }
        })
      });
    } else if (provider === 'openai') {
      const endpoint = (r.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '') + '/audio/speech';
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${r.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: r.modelId || 'tts-1',
          voice: r.voiceId || 'alloy',
          input: r.text
        })
      });
    } else {
      // Cartesia 48kHz unified sample rate matching export pipeline
      res = await fetch('https://api.cartesia.ai/tts/bytes', {
        method: 'POST',
        headers: { ...cartesiaHeaders(r.apiKey), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model_id: r.modelId || 'sonic-multilingual',
          transcript: r.text,
          voice: { mode: 'id', id: r.voiceId },
          language: r.language,
          output_format: { container: 'wav', encoding: 'pcm_s16le', sample_rate: 48000 }
        })
      });
    }
    if (!res.ok) throw new Error(`${provider} ${res.status}: ${(await res.text()).slice(0, 180)}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }

  let durationSec = 3.0;
  if (ext === 'wav') {
    durationSec = Math.max(0.2, (fs.statSync(file).size - 44) / (48000 * 2));
  } else {
    // Probe MP3 duration via FFmpeg stderr
    durationSec = await new Promise<number>((resolve) => {
      let log = '';
      const p = spawn(FFMPEG, ['-hide_banner', '-i', file]);
      p.stderr.on('data', (d) => (log += d));
      p.on('close', () => {
        const match = log.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (!match) return resolve(3.0);
        resolve(Math.max(0.2, Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])));
      });
      p.on('error', () => resolve(3.0));
    });
  }
  return { src: `file://${file}`, durationSec };
});

// ───────────── Auto Director: FFmpeg Silence Detection ─────────────
ipcMain.handle('audio:detectSilence', async (_e, r: { src: string; noiseDb?: number; minDuration?: number }) => {
  const file = resolveSource(r.src);
  if (!fs.existsSync(file)) throw new Error('অডিও/ভিডিও ফাইল পাওয়া যায়নি');
  const noiseDb = r.noiseDb ?? -32;
  const minDur = r.minDuration ?? 0.45;
  return new Promise((resolve) => {
    let log = '';
    const p = spawn(FFMPEG, [
      '-hide_banner', '-i', file,
      '-af', `silencedetect=noise=${noiseDb}dB:d=${minDur}`,
      '-f', 'null', '-'
    ]);
    p.stderr.on('data', (d) => (log += d));
    p.on('error', () => resolve([]));
    p.on('close', () => {
      const segments: { startSec: number; endSec: number; durationSec: number }[] = [];
      let curStart: number | null = null;
      for (const line of log.split('\n')) {
        const sm = line.match(/silence_start:\s*([\d.]+)/);
        const em = line.match(/silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/);
        if (sm) curStart = Number(sm[1]);
        if (em && curStart !== null) {
          segments.push({
            startSec: Number(curStart.toFixed(2)),
            endSec: Number(Number(em[1]).toFixed(2)),
            durationSec: Number(Number(em[2]).toFixed(2))
          });
          curStart = null;
        }
      }
      resolve(segments);
    });
  });
});

// ───────────── Auto Captions: Whisper/OpenAI-compatible Word Timestamps (BYOK) ─────────────
ipcMain.handle('captions:transcribe', async (_e, r: {
  src: string;
  apiKey: string;
  endpoint?: string;
  model?: string;
  language?: string;
}) => {
  const file = resolveSource(r.src);
  if (!fs.existsSync(file)) throw new Error('অডিও ফাইল পাওয়া যায়নি');
  const url = (r.endpoint || 'https://api.openai.com/v1/audio/transcriptions').trim();
  const buf = fs.readFileSync(file);
  const blob = new Blob([buf], { type: 'audio/wav' });
  const form = new FormData();
  form.append('file', blob, path.basename(file));
  form.append('model', r.model || 'whisper-1');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  if (r.language) form.append('language', r.language);

  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${r.apiKey}` },
    body: form
  });
  if (!res.ok) throw new Error(`Transcribe ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const data = await res.json() as any;
  const words = (data.words || []).map((w: any) => ({
    word: String(w.word || '').trim(),
    startSec: Number(w.start || 0),
    endSec: Number(w.end || 0)
  })).filter((w: any) => w.word);
  return { text: String(data.text || ''), words };
});

// ───────────── OpenRouter Script-to-Storyboard AI Planner (BYOK) ─────────────
ipcMain.handle('ai:planScenes', async (_e, r: { apiKey: string; model: string; script: string }) => {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${r.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: r.model || 'openai/gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'Convert the user script into JSON: {"scenes":[{"text":"...","durationSec":3.2,"layout":"hook_card|reveal|year_milestone|quote_card|stat_counter|poll_ab|cta_end","kicker":"...","sub":"...","tone":"grad|dark|red","transition":"fade|zoom|wipe|slide|up|flash","brollKeywords":["..."]}]}. Keep text in the exact script language (Bangla or English).'
        },
        { role: 'user', content: r.script }
      ]
    })
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const data = await res.json() as any;
  return String(data.choices?.[0]?.message?.content || '{}');
});

// ───────────── Custom Fonts Importer (copied to userData/fonts for offline persistence) ─────────────
ipcMain.handle('dialog:openFonts', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }]
  });
  if (result.canceled || result.filePaths.length === 0) return [];
  const fontsDir = path.join(app.getPath('userData'), 'fonts');
  fs.mkdirSync(fontsDir, { recursive: true });
  return result.filePaths.map((srcPath) => {
    const base = path.basename(srcPath);
    const dest = path.join(fontsDir, base);
    if (!fs.existsSync(dest)) fs.copyFileSync(srcPath, dest);
    const rawName = path.basename(srcPath, path.extname(srcPath));
    const safeFamily = `MF_${rawName.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    return { name: rawName, family: safeFamily, src: `file://${dest}` };
  });
});

// ───────────── Gemini API (BYOK — User supplies their own API Key) ─────────────
async function callGemini(apiKey: string, model: string, body: Record<string, any>) {
  const m = (model || 'gemini-2.5-flash').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json() as any;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return text;
}

ipcMain.handle('gemini:test', async (_e, r: { apiKey: string; model?: string }) => {
  if (!r.apiKey?.trim()) return { ok: false, message: 'Gemini API Key দিন' };
  try {
    await callGemini(r.apiKey, r.model || 'gemini-2.5-flash', {
      contents: [{ parts: [{ text: 'Reply with OK only.' }] }]
    });
    return { ok: true, message: 'Gemini সংযোগ সফল!' };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Gemini সংযোগ ব্যর্থ' };
  }
});

ipcMain.handle('gemini:planScenes', async (_e, r: { apiKey: string; model?: string; script: string }) => {
  const prompt = `Convert the following Bengali/English script (or topic idea) into a cinematic video storyboard JSON ONLY (no markdown fences):
{"scenes":[{"text":"short 1-line scene text","durationSec":3.2,"layout":"hook_card|reveal|year_milestone|quote_card|stat_counter|poll_ab|cta_end","kicker":"short label","sub":"optional sub","tone":"grad|dark|red","transition":"fade|zoom|wipe|slide|up|flash","brollKeywords":["kw1","kw2"]}]}
Keep the text in the same language as the input. Rules: first scene hook_card, each scene 2-6 seconds, include CTA at the end.

Script/Idea:
${r.script}`;
  return callGemini(r.apiKey, r.model || 'gemini-2.5-flash', {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json' }
  });
});

ipcMain.handle('gemini:transcribe', async (_e, r: { apiKey: string; model?: string; src: string; language?: string }) => {
  const file = resolveSource(r.src);
  if (!fs.existsSync(file)) throw new Error('অডিও ফাইল পাওয়া যায়নি');
  const buf = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.mp3' ? 'audio/mp3' : ext === '.m4a' ? 'audio/mp4' : ext === '.webm' ? 'audio/webm' : 'audio/wav';
  const prompt = `Transcribe this audio accurately in ${r.language === 'en' ? 'English' : 'Bangla (বাংলা)'}. Return JSON ONLY:
{"text":"full transcript","segments":[{"startSec":0,"endSec":3.2,"text":"short phrase"}]}`;
  const raw = await callGemini(r.apiKey, r.model || 'gemini-2.5-flash', {
    contents: [{
      parts: [
        { text: prompt },
        { inlineData: { mimeType: mime, data: buf.toString('base64') } }
      ]
    }],
    generationConfig: { responseMimeType: 'application/json' }
  });
  const parsed = JSON.parse(raw);
  return {
    text: String(parsed.text || ''),
    segments: Array.isArray(parsed.segments) ? parsed.segments : []
  };
});

ipcMain.handle('gemini:rewrite', async (_e, r: { apiKey: string; model?: string; text: string; mode: string }) => {
  const modeMap: Record<string, string> = {
    punchy: 'Rewrite this video script to be punchier, hook-driven, short lines (1 line per scene), keeping the original language.',
    translate_en: 'Translate this script cleanly into natural English, keeping 1 line per scene.',
    translate_bn: 'Translate this script cleanly into natural Bangla (বাংলা), keeping 1 line per scene.',
    expand: 'Expand this idea into a 6-line engaging short-video script in Bangla (1 line per scene).'
  };
  const instruction = modeMap[r.mode] || modeMap.punchy;
  return callGemini(r.apiKey, r.model || 'gemini-2.5-flash', {
    contents: [{ parts: [{ text: `${instruction}\n\n${r.text}` }] }]
  });
});

ipcMain.handle('gemini:seo', async (_e, r: { apiKey: string; model?: string; script: string }) => {
  const prompt = `From this video script, generate in the same language (Bangla/English):
1. 3 high-CTR Titles
2. 2 opening 3-second Hooks
3. Short YouTube/Facebook Description
4. 10 relevant Hashtags/Keywords

Script:
${r.script}`;
  return callGemini(r.apiKey, r.model || 'gemini-2.5-flash', {
    contents: [{ parts: [{ text: prompt }] }]
  });
});

// ───────────── Coding Agents Bridge (Claude Code / Codex / OpenCode) ─────────────
const BRIDGE_PORT = 4789;
let bridgeServer: http.Server | null = null;

function startAgentBridge() {
  if (bridgeServer) return;
  bridgeServer = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1');
    if (req.method === 'GET' && req.url === '/status') {
      res.end(JSON.stringify({ ok: true, app: 'MotionFlow Studio', port: BRIDGE_PORT }));
      return;
    }
    if (req.method === 'POST' && (req.url === '/scenes' || req.url === '/srt' || req.url === '/caption-style')) {
      let body = '';
      req.on('data', (chunk) => { body += String(chunk); if (body.length > 2_000_000) req.destroy(); });
      req.on('end', () => {
        try {
          const payload = JSON.parse(body || '{}');
          win?.webContents.send('agent:command', { type: req.url!.slice(1), payload });
          res.end(JSON.stringify({ ok: true, received: req.url }));
        } catch (err: any) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Invalid JSON' }));
        }
      });
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, error: 'Use GET /status or POST /scenes | /srt | /caption-style' }));
  });
  bridgeServer.on('error', () => {});
  bridgeServer.listen(BRIDGE_PORT, '127.0.0.1');
}

app.whenReady().then(() => {
  startAgentBridge();
});

const AGENT_BINS = {
  claude: { name: 'Claude Code', bin: 'claude' },
  codex: { name: 'OpenAI Codex CLI', bin: 'codex' },
  opencode: { name: 'OpenCode CLI', bin: 'opencode' }
} as const;

function checkBin(bin: string): Promise<boolean> {
  return new Promise((resolve) => {
    const p = spawn(bin, ['--version'], { shell: false });
    const timer = setTimeout(() => { p.kill(); resolve(false); }, 3000);
    p.on('error', () => { clearTimeout(timer); resolve(false); });
    p.on('close', (code) => { clearTimeout(timer); resolve(code === 0); });
  });
}

ipcMain.handle('agent:detect', async () => {
  const entries = Object.entries(AGENT_BINS) as [keyof typeof AGENT_BINS, { name: string; bin: string }][];
  return Promise.all(entries.map(async ([id, meta]) => ({
    id,
    name: meta.name,
    available: await checkBin(meta.bin)
  })));
});

ipcMain.handle('agent:run', async (_e, r: { agent: 'claude' | 'codex' | 'opencode'; prompt: string }) => {
  const meta = AGENT_BINS[r.agent];
  if (!meta) return { ok: false, output: 'Unknown agent' };
  const systemInstruction = `Output ONLY valid JSON matching {"scenes":[{"text":"short line","durationSec":3.2,"layout":"hook_card|reveal|year_milestone|quote_card|stat_counter|poll_ab|cta_end","kicker":"optional","sub":"optional","tone":"grad|dark|red","transition":"fade|zoom|wipe|slide|up|flash"}]} without markdown fences. Keep original language (Bangla/English). Request: ${r.prompt}`;
  const args =
    r.agent === 'claude' ? ['-p', systemInstruction]
      : r.agent === 'codex' ? ['exec', systemInstruction]
        : ['run', systemInstruction];

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    const p = spawn(meta.bin, args, { shell: false });
    const timer = setTimeout(() => { p.kill(); resolve({ ok: false, output: 'Timeout (90s)' }); }, 90000);
    p.stdout.on('data', (d) => (stdout += String(d)));
    p.stderr.on('data', (d) => (stderr += String(d)));
    p.on('error', (err) => { clearTimeout(timer); resolve({ ok: false, output: err.message }); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout.trim()) resolve({ ok: true, output: stdout.trim() });
      else resolve({ ok: false, output: (stderr || stdout || `Exit code ${code}`).slice(0, 400) });
    });
  });
});

// ───────────── One-Click Asset ZIP Extractor (Zero extra npm deps: PowerShell on Win / unzip elsewhere) ─────────────
function walkFiles(dir: string, out: { name: string; path: string; ext: string; sizeBytes?: number }[] = [], depth = 0, maxDepth = 6, maxFiles = 500) {
  if (depth > maxDepth || out.length >= maxFiles) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (out.length >= maxFiles) break;
    if (entry.name === '__MACOSX' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    const resolved = path.resolve(full);
    if (!resolved.startsWith(path.resolve(dir))) continue;
    if (entry.isDirectory()) walkFiles(full, out, depth + 1, maxDepth, maxFiles);
    else {
      let sizeBytes: number | undefined;
      try { sizeBytes = fs.statSync(full).size; } catch {}
      out.push({ name: entry.name, path: full, ext: path.extname(entry.name).toLowerCase(), sizeBytes });
    }
  }
  return out;
}

ipcMain.handle('zip:extractBundle', async () => {
  const picked = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'Asset Bundle ZIP', extensions: ['zip'] }]
  });
  if (picked.canceled || picked.filePaths.length === 0) return { ok: false, files: [] };
  const zipPath = picked.filePaths[0];
  const zipName = path.basename(zipPath);
  const destDir = path.join(app.getPath('userData'), 'bundles', `${Date.now()}_${zipName.replace(/[^a-zA-Z0-9_-]/g, '_')}`);
  fs.mkdirSync(destDir, { recursive: true });

  await new Promise<void>((resolve, reject) => {
    const cmd = process.platform === 'win32' ? 'powershell.exe' : 'unzip';
    const args =
      process.platform === 'win32'
        ? ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`]
        : ['-o', zipPath, '-d', destDir];
    const p = spawn(cmd, args);
    let err = '';
    p.stderr.on('data', (d) => (err += String(d)));
    p.on('error', (e) => reject(e));
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err || `Unzip failed (${code})`))));
  });

  const files = walkFiles(destDir, [], 0, 6, 500);
  const safeBase = path.resolve(destDir);
  const safeFiles = files.filter((f) => path.resolve(f.path).startsWith(safeBase + path.sep));
  return { ok: true, zipName, dir: destDir, files: safeFiles };
});

// ───────────── Encrypted BYOK Key Storage (OS safeStorage) ─────────────
const keysDir = () => {
  const d = path.join(app.getPath('userData'), 'secure-keys');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

ipcMain.handle('keys:save', async (_e, r: { name: string; value: string }) => {
  const safeName = r.name.replace(/[^a-zA-Z0-9_-]/g, '_');
  const file = path.join(keysDir(), `${safeName}.bin`);
  if (!r.value) { fs.rmSync(file, { force: true }); return true; }
  if (safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(file, safeStorage.encryptString(r.value));
  } else {
    fs.writeFileSync(file, Buffer.from(r.value, 'utf-8').toString('base64'), 'utf-8');
  }
  return true;
});

ipcMain.handle('keys:load', async (_e, name: string) => {
  const safeName = name.replace(/[^a-zA-Z0-9_-]/g, '_');
  const file = path.join(keysDir(), `${safeName}.bin`);
  if (!fs.existsSync(file)) return '';
  const raw = fs.readFileSync(file);
  if (safeStorage.isEncryptionAvailable()) {
    try { return safeStorage.decryptString(raw); } catch { return ''; }
  }
  return Buffer.from(raw.toString('utf-8'), 'base64').toString('utf-8');
});

// ───────────── Missing Media Checker (Relink Support) ─────────────
ipcMain.handle('media:checkMissing', async (_e, paths: string[]) => {
  const missing: string[] = [];
  for (const src of paths) {
    if (!src.startsWith('file://')) continue;
    const file = toLocalPath(src);
    if (!fs.existsSync(file)) missing.push(src);
  }
  return missing;
});

// ───────────── Screen Recorder + clicks.json Telemetry ─────────────
ipcMain.handle('recorder:getSources', async () => {
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
  return sources.map((s) => ({ id: s.id, name: s.name }));
});

ipcMain.handle('recorder:save', async (_e, r: { buffer: ArrayBuffer; clicksJson: string }) => {
  const recDir = path.join(app.getPath('userData'), 'recordings');
  fs.mkdirSync(recDir, { recursive: true });
  const stamp = Date.now();
  const videoPath = path.join(recDir, `rec_${stamp}.webm`);
  const clicksPath = path.join(recDir, `rec_${stamp}.clicks.json`);
  fs.writeFileSync(videoPath, Buffer.from(r.buffer));
  fs.writeFileSync(clicksPath, r.clicksJson || '[]', 'utf-8');
  return { videoPath: `file://${videoPath}`, clicksPath };
});

// ───────────── Interactive Relink Missing Media Picker ─────────────
ipcMain.handle('media:relink', async (_e, oldSrc: string) => {
  const picked = await dialog.showOpenDialog({
    title: `Relink: ${path.basename(oldSrc.replace(/^file:\/\//, ''))}`,
    properties: ['openFile'],
    filters: [
      { name: 'Media Files', extensions: ['mp4', 'mov', 'webm', 'mkv', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'mp3', 'wav', 'm4a', 'ogg'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (picked.canceled || picked.filePaths.length === 0) return { ok: false };
  const filePath = picked.filePaths[0];
  return { ok: true, oldSrc, newSrc: `file://${filePath}`, name: path.basename(filePath) };
});

// ───────────── Global OS-Level Mouse Click Hook (Windows PowerShell / user32.dll) ─────────────
let clickHookProc: ReturnType<typeof spawn> | null = null;
let clickHookStartMs = 0;

function stopClickHookProcess() {
  if (clickHookProc) {
    try { clickHookProc.kill(); } catch {}
    clickHookProc = null;
  }
}

ipcMain.handle('recorder:startClicks', async (event) => {
  stopClickHookProcess();
  clickHookStartMs = Date.now();
  if (process.platform !== 'win32') {
    return { ok: true, mode: 'window' };
  }
  const psScript = `
$code = @"
using System;
using System.Runtime.InteropServices;
public class MFMouse {
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  public struct POINT { public int X; public int Y; }
}
"@
Add-Type -TypeDefinition $code -ErrorAction Stop
$sw = [Math]::Max(1, [MFMouse]::GetSystemMetrics(0))
$sh = [Math]::Max(1, [MFMouse]::GetSystemMetrics(1))
$prevL = $false; $prevR = $false; $prevM = $false
while ($true) {
  $l = ([MFMouse]::GetAsyncKeyState(0x01) -band 0x8000) -ne 0
  $r = ([MFMouse]::GetAsyncKeyState(0x02) -band 0x8000) -ne 0
  $m = ([MFMouse]::GetAsyncKeyState(0x04) -band 0x8000) -ne 0
  $pt = New-Object MFMouse+POINT
  [void][MFMouse]::GetCursorPos([ref]$pt)
  $nx = [Math]::Round([Math]::Max(0, [Math]::Min(1, $pt.X / $sw)), 3)
  $ny = [Math]::Round([Math]::Max(0, [Math]::Min(1, $pt.Y / $sh)), 3)
  if ($l -and -not $prevL) { Write-Output ("{\"button\":\"left\",\"x\":" + $nx + ",\"y\":" + $ny + "}") }
  if ($r -and -not $prevR) { Write-Output ("{\"button\":\"right\",\"x\":" + $nx + ",\"y\":" + $ny + "}") }
  if ($m -and -not $prevM) { Write-Output ("{\"button\":\"middle\",\"x\":" + $nx + ",\"y\":" + $ny + "}") }
  $prevL = $l; $prevR = $r; $prevM = $m
  Start-Sleep -Milliseconds 25
}
`;
  try {
    const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
      stdio: ['ignore', 'pipe', 'ignore']
    });
    clickHookProc = proc;
    let buf = '';
    proc.stdout?.on('data', (chunk) => {
      buf += String(chunk);
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        try {
          const parsed = JSON.parse(trimmed);
          event.sender.send('recorder:click', {
            timestampMs: Math.round(Date.now() - clickHookStartMs),
            x: Number(parsed.x) || 0.5,
            y: Number(parsed.y) || 0.5,
            button: parsed.button === 'right' ? 'right' : parsed.button === 'middle' ? 'middle' : 'left',
            enabled: true,
            zoomScale: 1.45
          });
        } catch {}
      }
    });
    proc.on('error', () => { if (clickHookProc === proc) clickHookProc = null; });
    proc.on('exit', () => { if (clickHookProc === proc) clickHookProc = null; });
    return { ok: true, mode: 'global' };
  } catch {
    return { ok: true, mode: 'window' };
  }
});

ipcMain.handle('recorder:stopClicks', async () => {
  stopClickHookProcess();
  return { ok: true };
});

// ───────────── Universal Input & Ingestion Engine IPC ─────────────
const MAX_DOWNLOAD_BYTES = 250 * 1024 * 1024; // 250 MB safety cap
let activeDownloadAbort: AbortController | null = null;

function isSafeLocalPath(p: string): boolean {
  if (!p || p.includes('\0')) return false;
  const norm = p.replace(/\\/g, '/');
  return !/(^|\/)\.\.(\/|$)/.test(norm);
}

ipcMain.handle('input:openFolder', async () => {
  const picked = await dialog.showOpenDialog({ properties: ['openDirectory'] });
  if (picked.canceled || picked.filePaths.length === 0) return { ok: false, files: [] };
  const dir = picked.filePaths[0];
  if (!isSafeLocalPath(dir) || !fs.existsSync(dir)) return { ok: false, files: [], error: 'Invalid or inaccessible folder.' };
  const files = walkFiles(dir, [], 0, 6, 500);
  return { ok: true, dir, files };
});

ipcMain.handle('input:inspectFiles', async (_e, paths: string[]) => {
  const results: { path: string; name: string; exists: boolean; sizeBytes: number; magicBytes: number[]; error?: string }[] = [];
  for (const raw of (paths || []).slice(0, 500)) {
    const clean = raw.startsWith('file://') ? toLocalPath(raw) : raw;
    if (!isSafeLocalPath(clean)) {
      results.push({ path: clean, name: path.basename(clean), exists: false, sizeBytes: 0, magicBytes: [], error: 'Unsafe path rejected.' });
      continue;
    }
    try {
      const stat = fs.statSync(clean);
      if (!stat.isFile()) {
        results.push({ path: clean, name: path.basename(clean), exists: false, sizeBytes: 0, magicBytes: [], error: 'Not a regular file.' });
        continue;
      }
      // Read ONLY first 32 bytes for magic-byte inspection (never loads large media into RAM)
      const fd = fs.openSync(clean, 'r');
      const buf = Buffer.alloc(Math.min(32, stat.size));
      const read = fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      results.push({
        path: clean,
        name: path.basename(clean),
        exists: true,
        sizeBytes: stat.size,
        magicBytes: Array.from(buf.subarray(0, read))
      });
    } catch (err: any) {
      results.push({ path: clean, name: path.basename(clean), exists: false, sizeBytes: 0, magicBytes: [], error: String(err?.message || 'Inaccessible file') });
    }
  }
  return results;
});

ipcMain.handle('input:checkUrl', async (_e, rawUrl: string) => {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: `Blocked protocol (${parsed.protocol}). Only http/https allowed.` };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    let res: Response;
    try {
      res = await fetch(parsed.toString(), { method: 'HEAD', redirect: 'follow', signal: ctrl.signal });
      if (res.status === 405 || res.status === 403) {
        res = await fetch(parsed.toString(), { method: 'GET', headers: { Range: 'bytes=0-0' }, redirect: 'follow', signal: ctrl.signal });
      }
    } finally {
      clearTimeout(timer);
    }
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url,
      contentType: res.headers.get('content-type') || '',
      contentLength: Number(res.headers.get('content-length') || 0) || undefined
    };
  } catch (err: any) {
    return { ok: false, error: err?.name === 'AbortError' ? 'URL request timed out.' : String(err?.message || err) };
  }
});

ipcMain.handle('input:downloadUrl', async (event, rawUrl: string) => {
  const parsed = new URL(String(rawUrl || '').trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Blocked protocol (${parsed.protocol}). Only http/https allowed.`);
  }
  if (activeDownloadAbort) activeDownloadAbort.abort();
  const ctrl = new AbortController();
  activeDownloadAbort = ctrl;

  const dlDir = path.join(app.getPath('userData'), 'downloads');
  fs.mkdirSync(dlDir, { recursive: true });
  const rawName = decodeURIComponent(parsed.pathname.split('/').pop() || 'resource');
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'resource';
  const outFile = path.join(dlDir, `${Date.now()}_${safeName}`);
  const tmpFile = `${outFile}.part`;

  try {
    const res = await fetch(parsed.toString(), { redirect: 'follow', signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const totalBytes = Number(res.headers.get('content-length') || 0);
    if (totalBytes > MAX_DOWNLOAD_BYTES) throw new Error('Remote file exceeds 250 MB safety limit.');
    if (!res.body) throw new Error('Empty response body.');

    const ws = fs.createWriteStream(tmpFile);
    const reader = res.body.getReader();
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_DOWNLOAD_BYTES) {
        reader.cancel();
        throw new Error('Download exceeded 250 MB safety limit.');
      }
      if (!ws.write(Buffer.from(value))) {
        await new Promise((r) => ws.once('drain', r));
      }
      try {
        event.sender.send('input:downloadProgress', { url: rawUrl, received, totalBytes });
      } catch {}
    }
    await new Promise<void>((resolve, reject) => {
      ws.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });
    fs.renameSync(tmpFile, outFile);
    return {
      ok: true,
      name: safeName,
      path: outFile,
      src: `file://${outFile}`,
      sizeBytes: received,
      contentType: res.headers.get('content-type') || ''
    };
  } catch (err: any) {
    fs.rmSync(tmpFile, { force: true });
    throw err;
  } finally {
    if (activeDownloadAbort === ctrl) activeDownloadAbort = null;
  }
});

ipcMain.handle('input:cancelDownload', async () => {
  if (activeDownloadAbort) {
    activeDownloadAbort.abort();
    activeDownloadAbort = null;
  }
  return { ok: true };
});

// ───────────── Safe Process & Temp Cleanup on App Quit ─────────────
app.on('before-quit', () => {
  try { stopClickHookProcess(); } catch {}
  try {
    if (activeDownloadAbort) {
      activeDownloadAbort.abort();
      activeDownloadAbort = null;
    }
  } catch {}
  try {
    if (job) {
      const j = job;
      j.cancelled = true;
      job = null;
      try { j.proc.stdin.destroy(); } catch {}
      try { j.proc.kill('SIGKILL'); } catch {}
      try { fs.rmSync(j.tmp, { force: true }); } catch {}
    }
  } catch {}
});
