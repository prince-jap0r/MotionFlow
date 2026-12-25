import { Cue, parseSrt } from '../../services/srt';

function parseVttTime(raw: string): number | null {
  const m = raw.trim().match(/(?:(\d+):)?(\d{2}):(\d{2})\.(\d{1,3})/);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const ms = Number(m[4].padEnd(3, '0'));
  return h * 3600 + min * 60 + s + ms / 1000;
}

export function parseVtt(raw: string): Cue[] {
  const cleaned = raw.replace(/^\uFEFF/, '').replace(/\r/g, '');
  const blocks = cleaned.split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length || lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;
    const tIdx = lines.findIndex((l) => l.includes('-->'));
    if (tIdx < 0) continue;
    const [left, right] = lines[tIdx].split('-->');
    const startSec = parseVttTime(left);
    const endSec = parseVttTime(right.split(' ')[0]);
    if (startSec === null || endSec === null || endSec <= startSec) continue;
    const text = lines
      .slice(tIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (text) cues.push({ startSec, endSec, text });
  }
  return cues;
}

function parseAssTime(raw: string): number | null {
  const m = raw.trim().match(/(\d+):(\d{2}):(\d{2})\.(\d{1,2})/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(2, '0')) / 100;
}

export function parseAss(raw: string): Cue[] {
  const lines = raw.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n');
  const cues: Cue[] = [];
  for (const line of lines) {
    if (!line.startsWith('Dialogue:')) continue;
    const payload = line.slice('Dialogue:'.length).trim();
    const parts = payload.split(',');
    if (parts.length < 10) continue;
    const startSec = parseAssTime(parts[1]);
    const endSec = parseAssTime(parts[2]);
    if (startSec === null || endSec === null || endSec <= startSec) continue;
    const text = parts
      .slice(9)
      .join(',')
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\N/gi, ' ')
      .trim();
    if (text) cues.push({ startSec, endSec, text });
  }
  return cues;
}

export function parseSubtitle(raw: string, ext?: string): { format: 'srt' | 'vtt' | 'ass'; cues: Cue[] } {
  const lowerExt = (ext || '').toLowerCase();
  if (lowerExt === '.vtt' || raw.trimStart().startsWith('WEBVTT')) {
    return { format: 'vtt', cues: parseVtt(raw) };
  }
  if (lowerExt === '.ass' || lowerExt === '.ssa' || raw.includes('[Events]') || raw.includes('Dialogue:')) {
    return { format: 'ass', cues: parseAss(raw) };
  }
  return { format: 'srt', cues: parseSrt(raw) };
}
