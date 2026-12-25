export interface Cue { startSec: number; endSec: number; text: string }

function toSec(h: string, m: string, s: string, ms: string) {
  return Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, '0')) / 1000;
}

export function parseSrt(raw: string): Cue[] {
  const time = /(\d+):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/;
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split(/\n{2,}/)
    .flatMap((block) => {
      const lines = block.split('\n');
      const i = lines.findIndex((l) => time.test(l));
      if (i < 0) return [];
      const m = lines[i].match(time)!;
      const startSec = toSec(m[1], m[2], m[3], m[4]);
      const endSec = toSec(m[5], m[6], m[7], m[8]);
      const text = lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      return text && endSec > startSec ? [{ startSec, endSec, text }] : [];
    });
}
